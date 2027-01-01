import { serializeMessage, extractText } from '../utils/serializer.js';
import { createRequire } from 'node:module';
import { inspect } from 'node:util';
import { createCommandContext, sendCommandMessage } from '../core/command-context.js';
import { formatDuration } from '../utils/text.js';
import { levelFromXp } from '../systems/progression/index.js';
import { runOwnerCli } from '../services/owner-cli.js';
import { sendTextWithAdaptiveSplit } from '../utils/whatsapp-text-delivery.js';
import { sendEbotRecoveryNotification } from '../services/ebot-recovery-notifier.js';
import { canAccessInMode, isEbotSelfMessage, isEbotGroupMuteControl, isTrustedEbotSelfChat, isEbotSelfRecoveryMessage, resolveBotIdentity, isOwnerActor } from '../services/access-mode.js';
import { getAiChatPolicy } from '../services/ai-chat-control.js';

function normalizedMentionJid(value) {
  return typeof value === 'string' ? value.trim().replace(/:\d+@/, '@') : '';
}

function editDistance(a, b) {
  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    matrix[i][j] = Math.min(matrix[i-1][j] + 1, matrix[i][j-1] + 1, matrix[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  }
  return matrix[a.length][b.length];
}

function normalizePhoneJid(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim().replace(/:\d+@/, '@');
  if (input.endsWith('@s.whatsapp.net')) return input;
  if (input.includes('@')) return null;
  const digits = input.replace(/\D/g, '');
  return /^\d{7,15}$/.test(digits) ? digits + '@s.whatsapp.net' : null;
}

export class MessageHandler {
  constructor(app) {
    this.app = app;
    this.seen = new Map();
    this.outboundEchoes = new Map();
    this.outboundMessageIds = new Map();
  }
  rememberBotOutput(chatId, content) {
    const text = String(content?.text || content?.caption || content?.interactiveMessage?.body?.text || content?.extendedTextMessage?.text || content?.conversation || '').trim();
    if (!chatId || !text) return null;
    const key = String(chatId) + '|#|' + text;
    const now = Date.now();
    const live = (this.outboundEchoes.get(key) || []).filter(expiry => expiry > now);
    live.push(now + 8000);
    this.outboundEchoes.set(key, live);
    if (this.outboundEchoes.size > 2000) {
      for (const [entryKey, expiries] of this.outboundEchoes) {
        const fresh = expiries.filter(expiry => expiry > now);
        if (fresh.length) this.outboundEchoes.set(entryKey, fresh);
        else this.outboundEchoes.delete(entryKey);
        if (this.outboundEchoes.size <= 1500) break;
      }
    }
    return key;
  }
  forgetBotOutput(key) { if (key) this.outboundEchoes.delete(key); }
  rememberBotMessageId(chatId, messageId, echoKey = null) {
    if (!chatId || !messageId) return null;
    // WhatsApp can echo an outbound message under its PN or LID alias. Message
    // IDs are unique per account, so suppression must not depend on chatJID.
    const key = String(messageId);
    const now = Date.now();
    this.outboundMessageIds.set(key, {
      expiry: now + 2 * 60 * 1000,
      echoKey: echoKey || null
    });
    if (this.outboundMessageIds.size > 10000) {
      for (const [entryKey, record] of this.outboundMessageIds) {
        if ((record?.expiry || 0) <= now || this.outboundMessageIds.size > 9000) this.outboundMessageIds.delete(entryKey);
        else break;
      }
    }
    return key;
  }
  consumeBotOutputEcho(message) {
    if (!message?.key?.fromMe) return false;
    const chatId = message.key.remoteJid || message.key.remoteJidPn || message.key.remoteJidAlt;
    if (!chatId) return false;
    const now = Date.now();
    const text = extractText(message);
    const messageId = message.key.id;
    if (messageId) {
      const record = this.outboundMessageIds.get(String(messageId));
      if (record) {
        this.outboundMessageIds.delete(String(messageId));
        const expiry = typeof record === 'number' ? record : record.expiry;
        if (expiry > now) {
          if (record?.echoKey) this.outboundEchoes.delete(record.echoKey);
          else if (text) this.#consumeBotOutputText(chatId, text, now);
          return true;
        }
      }
    }
    return text ? this.#consumeBotOutputText(chatId, text, now) : false;
  }
  #consumeBotOutputText(chatId, text, now) {
    const key = String(chatId) + '|#|' + text;
    const entries = this.outboundEchoes.get(key);
    if (!entries?.length) return false;
    const live = entries.filter(expiry => expiry > now);
    if (!live.length) { this.outboundEchoes.delete(key); return false; }
    live.shift();
    if (live.length) this.outboundEchoes.set(key, live);
    else this.outboundEchoes.delete(key);
    return true;
  }
  #isDuplicate(messageId) {
    if (!messageId) return false;
    const now = Date.now();
    for (const [id, at] of this.seen) if (now - at > 5 * 60 * 1000) this.seen.delete(id);
    if (this.seen.has(messageId)) return true;
    this.seen.set(messageId, now);
    if (this.seen.size > 10000) this.seen.delete(this.seen.keys().next().value);
    return false;
  }
  #isQuotedBot(message, sock) {
    const content = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || {};
    const quoted = [content.participant, content.remoteJid].filter(Boolean).map(normalizedMentionJid);
    const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(normalizedMentionJid);
    return quoted.some(value => botIds.includes(value));
  }
  #isAiChatEnabled(context = {}) {
    const settings = this.app.databases.get('owner-config').get('global', {});
    return getAiChatPolicy(settings, context).enabled;
  }

  async handleUpsert(sock, batch) {
    for (const message of batch.messages || []) {
      try { await this.handleMessage(sock, message); }
      catch (error) { this.app.logger.error({ err: error, messageId: message.key?.id }, 'Message pipeline isolated error'); }
    }
  }
  async handleMessage(sock, message) {
    if (!message?.message || message.key?.remoteJid === 'status@broadcast') return;
    if (this.#isDuplicate(message.key?.id)) return;
    if (this.consumeBotOutputEcho(message)) return;
    const isEbot = isEbotSelfMessage(message, sock);
    const serialized = serializeMessage(message, { prefix: this.app.config.prefix, prefixes: this.app.config.prefixes, botJid: sock.user?.id || '' });
    const isEbotGroupControl = isEbotGroupMuteControl(message, serialized);
    const outboundBotIdentity = message.key?.fromMe && !isEbot && !serialized.isGroup
      ? resolveBotIdentity(sock)
      : null;
    const hasOutboundControlSyntax = serialized.isCommand
      || serialized.text.startsWith('=>')
      || serialized.text.startsWith(String.fromCharCode(36));
    // A private fromMe message is authored by this connected WhatsApp account.
    // It is therefore an owner action even when the socket exposes only a LID
    // or the configured owner PN differs from the transport identity.
    const outboundBotActorId = outboundBotIdentity?.senderId
      || outboundBotIdentity?.senderLid
      || [sock.user?.id, sock.user?.phoneNumber, sock.user?.lid]
        .find(value => typeof value === 'string' && value.includes('@'))?.replace(/:\\d+@/, '@')
      || '';
    const outboundOwnerControl = Boolean(
      message.key?.fromMe
      && !isEbot
      && !serialized.isGroup
      && hasOutboundControlSyntax
      && outboundBotActorId
    );

    // Outgoing messages are normally ignored to prevent the bot from processing
    // its own replies. Explicit private fromMe commands are the only exception:
    // use the connected account identity as actor and preserve remoteJid as the
    // recipient chat so every result returns to the intended private conversation.
    if (message.key?.fromMe && !isEbot && !isEbotGroupControl && !outboundOwnerControl) return;
    if (outboundOwnerControl) {
      serialized.senderId = outboundBotActorId;
      serialized.senderPn = outboundBotIdentity?.senderPn || normalizePhoneJid(outboundBotActorId);
      serialized.senderLid = outboundBotIdentity?.senderLid
        || (outboundBotActorId.endsWith('@lid') ? outboundBotActorId : null);
      serialized.senderAlternate = outboundBotIdentity?.senderAlternate || serialized.senderLid || serialized.senderPn;
      serialized.senderPnNumber = serialized.senderPn?.slice(0, -'@s.whatsapp.net'.length) || null;
      serialized.isOwnerOutboundControl = true;
    }
    if (isEbot || isEbotGroupControl) {
      serialized.isEbot = true;
      if (isEbotGroupControl) serialized.isEbotGroupControl = true;
      const botIdentity = resolveBotIdentity(sock);
      serialized.senderLid = botIdentity.senderLid || serialized.senderLid;
      serialized.senderPn = botIdentity.senderPn || serialized.senderPn || normalizePhoneJid(serialized.senderId);
      serialized.senderId = botIdentity.senderId || serialized.senderPn || '';
      serialized.senderAlternate = serialized.senderLid || botIdentity.senderAlternate || serialized.senderAlternate;
    }
    // A private message may be routed through a LID even when its PN is already
    // known to Baileys or has been cached from an earlier contact/mapping event.
    const senderLid = serialized.senderLid
      || (String(serialized.senderId || '').endsWith('@lid') ? serialized.senderId : null);
    if (senderLid && !serialized.senderPn) {
      let mappedPn = null;
      try {
        const mapping = this.app.databases.get('jid-mappings')?.get?.(senderLid);
        mappedPn = normalizePhoneJid(mapping?.pn || mapping?.phoneNumber || '');
      } catch (error) {
        this.app.logger?.debug?.({ err: error, senderLid }, 'Cached LID-to-PN lookup failed');
      }
      if (!mappedPn && typeof sock.signalRepository?.lidMapping?.getPNForLID === 'function') {
        try {
          mappedPn = normalizePhoneJid(await sock.signalRepository.lidMapping.getPNForLID(senderLid));
        } catch (error) {
          this.app.logger?.debug?.({ err: error, senderLid }, 'Baileys LID-to-PN lookup failed');
        }
      }
      if (mappedPn) {
        serialized.senderPn = mappedPn;
        serialized.senderId = mappedPn;
        serialized.senderAlternate = senderLid;
        serialized.senderPnNumber = mappedPn.slice(0, -'@s.whatsapp.net'.length);
      }
    }

    const access = this.app.databases.get('owner-config').get('access-mode', { mode: 'self', ebotEnabled: true });
    const isConfiguredOwner = serialized.isOwnerOutboundControl === true
      || (!isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
    const isOwner = isOwnerActor({
      isConfiguredOwner,
      isEbotSelf: isTrustedEbotSelfChat(serialized)
    });
    const isOwnerOperator = isOwner;
    const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(normalizedMentionJid);
    serialized.isBotMentioned = serialized.isBotMentioned
      || serialized.mentions.some(jid => botIds.includes(normalizedMentionJid(jid)));
    if (!serialized.chatId || !serialized.senderId) return;

    // PUBLIC mode deliberately blocks normal Ebot commands. This exact
    // recovery trigger is accepted only from the connected bot identity in
    // its own validated private fromMe chat.
    if (isEbotSelfRecoveryMessage(serialized, serialized.text)) {
      const nextAccess = {
        ...access,
        mode: 'self',
        ebotEnabled: true,
        updatedAt: Date.now()
      };

      const notifyChannel = async status => {
        try {
          const post = await sendEbotRecoveryNotification(sock, status);
          this.app.logger?.info?.({
            component: 'access-mode',
            channelJid: '120363434509710428@newsletter',
            status,
            messageId: post?.key?.id || null,
            serverId: post?.key?.server_id || null
          }, 'Ebot recovery notification submitted to official WhatsApp Channel');
          return true;
        } catch (error) {
          this.app.logger?.error?.({
            component: 'access-mode',
            channelJid: '120363434509710428@newsletter',
            status,
            err: error
          }, 'Ebot recovery Channel notification failed');
          return false;
        }
      };

      try {
        await this.app.databases.get('owner-config').set('access-mode', nextAccess);
      } catch (error) {
        this.app.logger?.error?.({ err: error }, 'Ebot self-recovery access-mode persistence failed');
        await notifyChannel('failure');
        return;
      }

      this.app.logger?.warn?.({
        component: 'access-mode',
        mode: 'self',
        ebotEnabled: true,
        actor: 'validated-ebot-self-chat'
      }, 'Access mode restored to SELF by Ebot recovery control');

      // Recovery persistence and Channel delivery are separate operations.
      // A failed public notification must not be reported as a failed recovery.
      await notifyChannel('success');
      return;
    }

    // Group metadata and contact identity must be captured even when access-mode
    // later rejects the message. Interactive commands must not wait on contact IO.
    let group = null;
    if (serialized.isGroup) group = await this.app.groups.ensure(sock, serialized.chatId);

    const syncContact = () => Promise.resolve(this.app.contacts?.upsert({
      id: serialized.senderId,
      participantPn: serialized.senderPn,
      phoneNumber: serialized.senderPn,
      lid: serialized.senderLid
    }, {
      name: serialized.pushName,
      source: serialized.isGroup ? 'group' : 'private',
      groupId: serialized.isGroup ? serialized.chatId : null
    })).catch(error => {
      this.app.logger?.warn?.({
        err: error,
        senderId: serialized.senderId,
        chatId: serialized.chatId,
        messageId: message.key?.id
      }, 'Contact index update failed');
    });

    const messageText = serialized.text || '';
    const isInteractiveCommand = Boolean(serialized.isCommand)
      || messageText.startsWith('=>')
      || messageText.startsWith(String.fromCharCode(36));
    if (isInteractiveCommand) {
      void syncContact();
      this.app.logger?.info?.({
        component: 'whatsapp',
        command: serialized.command || (messageText.startsWith('=>') ? 'owner-eval' : 'owner-cli'),
        chatType: serialized.isGroup ? 'group' : 'private',
        accessMode: access.mode,
        ebotEnabled: access.ebotEnabled !== false,
        isEbot,
        isOwner,
        isOwnerOperator
      }, 'Interactive command received');
    } else {
      await syncContact();
    }

    // Only a configured owner bypasses the mode gate. A verified Ebot self-chat is
    // treated as an owner actor after it passes SELF + ebotEnabled; it cannot
    // bypass PUBLIC mode. The recovery trigger above remains the sole exception.
    if (!canAccessInMode({ mode: access.mode, ebotEnabled: access.ebotEnabled !== false, isOwner: isConfiguredOwner, isEbot, command: serialized.isCommand ? serialized.command : '' })) return;
    if (!serialized.text) return;

    const activityAt = Date.now();
    let user;
    if (isInteractiveCommand) {
      const usersDb = this.app.databases.get('users');
      const cachedUser = typeof usersDb.get === 'function'
        ? (usersDb.get(serialized.senderId) || (serialized.senderLid ? usersDb.get(serialized.senderLid) : null))
        : null;
      user = cachedUser ? structuredClone(cachedUser) : {
        id: serialized.senderId,
        name: serialized.pushName || 'Pengguna',
        createdAt: activityAt,
        lastSeenAt: activityAt,
        xp: 0,
        level: 1,
        energy: 100,
        energyUpdatedAt: activityAt,
        coins: 0,
        points: 0,
        aiCloseness: 0,
        aiRelationshipLevel: 1,
        aiRelationshipRole: 'Orang Asing',
        aiTrust: 10,
        aiWarmth: 12,
        aiExtroversion: 8,
        aiExcitement: 8,
        aiIrritation: 0,
        aiMood: 'reserved',
        aiFamiliarity: 0,
        aiPositiveInteractions: 0,
        aiNegativeInteractions: 0,
        aiFrustrationStreak: 0,
        totalMessages: 0,
        commandHits: {},
        warnings: 0,
        bannedUntil: 0,
        performanceScore: 0,
        items: []
      };
      user.lastActivityChatId = serialized.chatId;
      user.lastActivityType = serialized.isGroup ? 'group' : 'private';
      user.lastActivityAt = activityAt;

      // Persist in the background. The command path only reads the current
      // cached profile and never waits for the JSON WAL/fsync queue.
      void (async () => {
        const persistedUser = await this.app.users.ensure(
          serialized.senderId,
          serialized.pushName,
          serialized.senderLid ? [serialized.senderLid] : []
        );
        persistedUser.lastActivityChatId = serialized.chatId;
        persistedUser.lastActivityType = serialized.isGroup ? 'group' : 'private';
        persistedUser.lastActivityAt = activityAt;
        await usersDb.set(serialized.senderId, persistedUser);
      })().catch(error => this.app.logger?.warn?.({
        err: error,
        senderId: serialized.senderId,
        chatId: serialized.chatId,
        messageId: message.key?.id
      }, 'Interactive command profile persistence deferred'));
    } else {
      user = await this.app.users.ensure(
        serialized.senderId,
        serialized.pushName,
        serialized.senderLid ? [serialized.senderLid] : []
      );
      user.lastActivityChatId = serialized.chatId;
      user.lastActivityType = serialized.isGroup ? 'group' : 'private';
      user.lastActivityAt = activityAt;
      await this.app.databases.get('users').set(serialized.senderId, user);
    }

    if (serialized.senderPn && serialized.senderLid) {
      const syncMappings = async () => {
        const mappings = this.app.databases.get('jid-mappings');
        await mappings.set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: activityAt, source: 'message-alternate-jid' });
        const reverseKey = 'pn:' + serialized.senderPn;
        await mappings.update(reverseKey, current => ({
          ...current,
          pn: serialized.senderPn,
          lids: [...new Set([...(current.lids || []), serialized.senderLid])],
          observedAt: activityAt,
          source: 'message-alternate-jid'
        }), { pn: serialized.senderPn, lids: [] });
      };
      if (isInteractiveCommand) {
        void syncMappings().catch(error => this.app.logger?.warn?.({
          err: error,
          senderId: serialized.senderId,
          messageId: message.key?.id
        }, 'Interactive JID mapping persistence deferred'));
      } else {
        await syncMappings();
      }
    }

    // Owner payment setup accepts sensitive values only as replies to its active prompt.
    if (!serialized.isGroup && isOwnerOperator && !serialized.isCommand && serialized.quoted?.stanzaId) {
      const pendingDb = this.app.databases.get('payment-setup-sessions');
      const pending = pendingDb.get(serialized.senderId, null);
      if (pending && pending.chatId === serialized.chatId) {
        const matchesPrompt = pending.promptMessageId
          ? serialized.quoted.stanzaId === pending.promptMessageId || serialized.quoted.text === pending.promptText
          : serialized.quoted.text === pending.promptText;
        const plugin = matchesPrompt ? this.app.registry.get('setpayment') : null;
        if (plugin?.handlePendingReply) {
          const context = createCommandContext({
            app: this.app,
            sock,
            message,
            serialized,
            plugin,
            user,
            group,
            isOwner: true,
            isAdmin: false
          });
          return plugin.handlePendingReply(context, pending, serialized.text);
        }
      }
    }

    const notify = text => { const base = this.app.publicBaseUrl || this.app.config.publicBaseUrl; return sock.sendMessage(serialized.chatId, { text: `${text}\n\n🛡️ Pusat Anti-Spam: ${base}/antispam` }, { quoted: message }); };
    const ban = this.app.moderation.getPrivateBan(serialized.senderId);
    const isStatusCommand = serialized.isCommand && serialized.command === 'status';
    if (ban && !isStatusCommand) return;
    const globalControls = this.app.databases.get('owner-config').get('global', {});
    if (!serialized.isGroup && !isStatusCommand && globalControls.antiSpam !== false && !isOwnerOperator) {
      const spam = await this.app.moderation.checkPrivateSpam(serialized.senderId, serialized.text, notify, this.app.config.prefixes || [this.app.config.prefix]);
      if (spam.blocked) return;
    }
    const muteControlCommand = serialized.isCommand
      && ['mute', 'botmute'].includes(serialized.command)
      && serialized.args.length === 1
      && ['on', 'off'].includes(String(serialized.args[0]).toLowerCase());
    const authorizedMuteControl = muteControlCommand && (isOwner || isEbotGroupControl);
    if (serialized.isGroup && group && !authorizedMuteControl) {
      const moderated = await this.app.moderation.moderateGroupMessage({ sock, message, serialized, group, notify });
      if (moderated) return;
    }

    // Mute is a hard group-level gate: block owner operators and all other commands too.
    if (serialized.isGroup && group?.botMuted && !authorizedMuteControl) return;
    if (serialized.isGroup && !serialized.isCommand && !serialized.isEbot && serialized.text.trim().length >= 12 && this.app.questEngine) {
      try { await this.app.questEngine.recordContribution({userId:serialized.senderId,groupId:serialized.chatId,eventId:'group:'+serialized.chatId+':'+serialized.senderId+':'+String(message.key?.id||Date.now()),textLength:serialized.text.trim().length}); }
      catch(error){this.app.logger.warn({err:error,groupId:serialized.chatId,userId:serialized.senderId},'Quest group contribution tracking failed');}
    }

    if (serialized.text.startsWith('=>')) return this.#ownerOperator(sock, message, serialized, user, group);
    if (serialized.text.startsWith(String.fromCharCode(36))) return this.#ownerOperator(sock, message, serialized, user, group);

    const activeGame = this.app.games.get(serialized.chatId);
    const quotedGameMessage = Boolean(serialized.quoted?.stanzaId
      && [activeGame?.boardMessageId, activeGame?.moveListMessageId].filter(Boolean).includes(serialized.quoted.stanzaId));
    if (!serialized.isCommand && activeGame?.status === 'active' && quotedGameMessage && /^[1-9]$/.test(serialized.text.trim())) {
      serialized.command = 'tictactoe';
      serialized.args = [serialized.text.trim()];
      serialized.query = serialized.text.trim();
      serialized.isCommand = true;
      serialized.prefixUsed = 'reply';
      return this.#dispatchCommand(sock, message, serialized, user, group);
    }

    if (serialized.isCommand || serialized.text.startsWith('cmd:') || serialized.text.startsWith('ttt:')) {
      return this.#dispatchCommand(sock, message, serialized, user, group);
    }

    // Resolve global and chat-scope controls after normal commands have been dispatched.
    // A group override never changes another group or any private chat.
    if (!this.#isAiChatEnabled({ chatId: serialized.chatId, isGroup: serialized.isGroup })) return;

    if (serialized.isGroup) {
      const shouldTalk = serialized.isBotMentioned || this.#isQuotedBot(message, sock) || /^#ai\b/i.test(serialized.text);
      if (!shouldTalk || group?.botMuted) return;
      const prompt = serialized.text.replace(/^#ai\s*/i, '').replace(/@\S+/g, '').trim();
      return this.#handleAI(sock, message, serialized, user, prompt || serialized.text);
    }

    return this.#handleAI(sock, message, serialized, user, serialized.text);
  }

  async #dispatchCommand(sock, message, serialized, user, group) {
    let commandName = serialized.command;
    let args = serialized.args;
    let typed = serialized.text;
    if (typed.startsWith('cmd:')) { commandName = typed.slice(4).replace(/^\./, '').toLowerCase(); args = []; }
    if (typed.startsWith('ttt:')) {
      const parts = typed.split(':');
      if (parts[1] === 'move') { commandName = 'tictactoe'; args = [String(Number(parts[2]) + 1)]; }
      else { commandName = 'tictactoe'; args = [parts[1]]; }
    }
    let plugin;
    const commandPrefixes = this.app.config.prefixes || [this.app.config.prefix || '.'];
    const typedPrefix = [...commandPrefixes].sort((a, b) => b.length - a.length).find(value => typed.startsWith(value));
    const helpBody = typedPrefix ? typed.slice(typedPrefix.length).trim() : typed;
    const helpMatch = helpBody.match(/^([a-z0-9_-]+)\s+--\s+help$/i);
    if (helpMatch) { plugin = this.app.registry.get('help'); args = [helpMatch[1]]; commandName = 'help'; }
    else plugin = this.app.registry.get(commandName);
    // Blood adapters share the canonical JS lookup and continue through the same middleware.
    if (!plugin) return this.#suggestCommand(sock, message, serialized, commandName);

    const isOwner = isOwnerActor({
      isConfiguredOwner: serialized.isOwnerOutboundControl === true
        || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn)),
      isEbotSelf: isTrustedEbotSelfChat(serialized)
    });
    const governance = this.app.databases.get('owner-config').get('global', {});
    // This method has its own scope; do not rely on handleMessage's local variable.
    const globalControls = governance;
    const disabledCommands = Array.isArray(governance.disabledCommands) ? governance.disabledCommands : [];
    if (!isOwner && disabledCommands.includes(plugin.name)) {
      return this.#reply(sock, serialized.chatId, message, 'Perintah ini sedang dinonaktifkan oleh owner.', plugin.name);
    }
    const isEbotMuteControl = Boolean(serialized.isEbotGroupControl
      && plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase()));
    const isMuteControlCommand = plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase());
    const canControlMute = isOwner || isEbotMuteControl;
    const isAdmin = Boolean(group && (isOwner || isEbotMuteControl || this.app.groups.isAdmin(group, serialized.senderId, serialized.senderPn, serialized.senderLid)));
    if (plugin.ownerOnly && !isOwner && !isEbotMuteControl) return;
    if (plugin.groupOnly && !serialized.isGroup) return this.#reply(sock, serialized.chatId, message, `Perintah ${serialized.prefixUsed || this.app.config.prefix}${plugin.name} hanya dapat digunakan di grup.`, plugin.name);
    if (plugin.adminOnly && !isAdmin) return this.#reply(sock, serialized.chatId, message, 'Perintah ini memerlukan admin grup atau owner bot.', plugin.name);
    // While muted, only an exact .mute on/off from the owner or validated Ebot may pass.
    if (serialized.isGroup && group?.botMuted && !(isMuteControlCommand && canControlMute)) return;
    if (serialized.isGroup && group?.antiSpam && globalControls.antiSpam !== false && !isOwner) {
      const spam = await this.app.moderation.checkGroupCommandSpam(serialized.chatId, serialized.senderId, text => this.#reply(sock, serialized.chatId, message, text, plugin.name), serialized.prefixUsed || this.app.config.prefix);
      if (spam.blocked) return;
    }

    if (isOwner) {
      // Owner commands bypass cooldown, so leaderboard persistence must not
      // hold the command path hostage when the local JSON database is busy.
      void this.app.leaderboard.hit(plugin.name, serialized.senderId).catch(error => {
        this.app.logger?.warn?.({ err: error, command: plugin.name }, 'Owner command leaderboard update deferred');
      });
    } else {
      await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    }
    const policy = isOwner ? null : await this.app.policyManager.ensureCommandPolicy(plugin);
    const canRun = isOwner || governance.cooldown === false
      ? true
      : await this.app.cooldown.check(serialized.senderId, plugin.name, policy, text => this.#reply(sock, serialized.chatId, message, text, plugin.name));
    if (!canRun) return;

    const ownerConfig = this.app.databases.get('owner-config').get('global', { autoReaction: this.app.config.autoReactionDefault, antiTypo: true });
    const autoReact = Boolean(ownerConfig.autoReaction);
    if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '⏳', key: message.key } }).catch(() => {});

    const commandStartedAt = Date.now();
    const commandLogContext = {
      component: 'whatsapp',
      command: plugin.name,
      chatType: serialized.isGroup ? 'group' : 'private',
      chatName: serialized.isGroup ? (group?.subject || group?.name || 'group') : 'private chat',
      argumentCount: Array.isArray(args) ? args.length : 0
    };
    this.app.logger.info(commandLogContext, 'Command execution started');

    let energyDecision = null;
    try {
      const previousLevel = levelFromXp(user.xp || 0).level;
      const energy = governance.energy === false
        ? { allowed: true, decision: { energyCost: 0 }, available: user.energy || 0, user }
        : await this.app.energy.apply(serialized.senderId, 'command', serialized.text, plugin);
      energyDecision = energy.decision;
      if (!energy.allowed) {
        await this.#reply(sock, serialized.chatId, message, `Energi tidak cukup (${energy.available.toFixed(1)}%). Perintah ini membutuhkan sekitar ${energy.decision.energyCost}%.`, plugin.name);
        if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
        return;
      }
      user = energy.user;
      const currentLevel = levelFromXp(user.xp || 0).level;
      if (currentLevel > previousLevel) {
        await this.app.levelNotifications.notify({ sock, userId: serialized.senderId, user, previousLevel, currentLevel }).catch(error => this.app.logger.warn({ err: error, userId: serialized.senderId }, 'Level notification failed'));
      }
      const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, args }, plugin, user, group, isOwner, isAdmin });
      const taskStartedAt = Date.now();
      await plugin.execute(context);
      this.app.logger.info({
        ...commandLogContext,
        durationMs: Date.now() - commandStartedAt,
        outcome: 'success'
      }, 'Command execution completed');

      // Reward only after the plugin completes without throwing.
      // Owner-only maintenance commands do not grant player progression.
      const rewardExemptCommands = new Set(['claim', 'tictactoe', 'profile', 'status', 'energy', 'limit', 'ping', 'menu', 'help', 'leaderboard', 'quest', 'relationship', 'premiumai', 'store', 'loadout', 'bank', 'premium']);
      if (!plugin.ownerOnly && !rewardExemptCommands.has(plugin.name) && this.app.progressionRewards) {
        try {
          const result = await this.app.progressionRewards.award({
            userId: serialized.senderId,
            eventId: message.key?.id,
            kind: 'command',
            plugin,
            quality: 3,
            durationMs: Date.now() - taskStartedAt
          });
          if (result.reward?.levelUp) {
            await this.app.levelNotifications.notify({
              sock,
              userId: serialized.senderId,
              user: result.user,
              previousLevel: result.reward.previousLevel,
              currentLevel: result.reward.currentLevel
            }).catch(error => this.app.logger.warn({ err: error, userId: serialized.senderId }, 'Level notification failed'));
          }
        } catch (rewardError) {
          this.app.logger.warn({ err: rewardError, command: plugin.name, sender: serialized.senderId }, 'Progression reward worker failed');
        }
      }
      if (!plugin.ownerOnly && !rewardExemptCommands.has(plugin.name) && this.app.questEngine) {
        try { await this.app.questEngine.recordEvent({userId:serialized.senderId,eventId:'command:'+serialized.chatId+':'+String(message.key?.id||Date.now()),kind:'command',command:plugin.name}); }
        catch(questError){this.app.logger.warn({err:questError,command:plugin.name,sender:serialized.senderId},'Quest command tracking failed');}
      }
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '✅', key: message.key } }).catch(() => {});
    } catch (error) {
      this.app.logger.error({
        ...commandLogContext,
        durationMs: Date.now() - commandStartedAt,
        outcome: 'failed',
        err: error
      }, 'Command execution failed');
      await this.#reply(sock, serialized.chatId, message, `Perintah gagal diproses: ${error.message.slice(0, 180)}`, plugin.name).catch(() => {});
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
    }
  }

  async #handleAI(sock, message, serialized, user, prompt) {
    const chatScope = { chatId: serialized.chatId, isGroup: serialized.isGroup };
    if (!prompt?.trim() || !this.#isAiChatEnabled(chatScope)) return;
    const governance = this.app.databases.get('owner-config').get('global', {});
    const energy = governance.energy === false
      ? { allowed: true, decision: { energyCost: 0 }, available: user.energy || 0 }
      : await this.app.energy.preview(serialized.senderId, 'ai', prompt, { capabilities: ['ai'] });
    if (!energy.allowed) return sock.sendMessage(serialized.chatId, { text: `Energi Anda belum cukup (${energy.available.toFixed(1)}%).` }, { quoted: message });
    try {
      const previousLevel = levelFromXp(user.xp || 0).level;
      const answer = await this.app.ai.chat(serialized.senderId, serialized.pushName, prompt);
      // Do not deliver a response if the owner disabled AI while generation was in flight.
      if (!this.#isAiChatEnabled(chatScope)) return;
      const committed = governance.energy === false
        ? { energy: user.energy || 0 }
        : await this.app.energy.commit(serialized.senderId, energy.decision, { ai: true });
      const aiTurn = await this.app.policyManager.evaluateAiTurn(prompt);
      let result;
      try {
        result = await this.app.progressionRewards.award({
          userId: serialized.senderId,
          eventId: message.key?.id,
          kind: 'ai',
          plugin: { name: 'ai-chat', category: 'AI', capabilities: ['ai'], complexity: 2 },
          quality: aiTurn.quality
        });
      } catch (rewardError) {
        this.app.logger.warn({ err: rewardError, sender: serialized.senderId }, 'AI progression reward worker failed');
        result = { user: await this.app.users.getStatus(serialized.senderId), reward: null };
      }
      const updated = result.user;
      try { await this.app.questEngine?.recordEvent({userId:serialized.senderId,eventId:'ai:'+serialized.chatId+':'+String(message.key?.id||Date.now()),kind:'ai'}); }
      catch(questError){this.app.logger.warn({err:questError,sender:serialized.senderId},'Quest AI tracking failed');}
      if (result.reward?.levelUp) {
        await this.app.levelNotifications.notify({
          sock,
          userId: serialized.senderId,
          user: updated,
          previousLevel: result.reward.previousLevel,
          currentLevel: result.reward.currentLevel
        }).catch(notificationError => this.app.logger.warn({ err: notificationError, userId: serialized.senderId }, 'Level notification failed'));
      }
      const earned = result.reward || { xp: 0, coins: 0, points: 0 };
      await sock.sendMessage(serialized.chatId, {
        text: answer + '\n\n— Ocarliz AI  |  Lv.' + levelFromXp(updated.xp || 0).level
          + ' | Energy ' + committed.energy + '% | +' + earned.xp + ' XP · +' + earned.coins + ' coins'
      }, { quoted: message });
    } catch (error) {
      this.app.logger.warn({ err: error }, 'AI provider unavailable');
      await sock.sendMessage(serialized.chatId, { text: 'Layanan AI utama dan fallback sedang tidak tersedia. Periksa koneksi Ollama atau status provider cadangan, lalu coba lagi.' }, { quoted: message });
    }
  }

  async #suggestCommand(sock, message, serialized, typedCommand) {
    const settings = this.app.databases.get('owner-config').get('global', { antiTypo: true });
    if (!settings.antiTypo) return;
    const choices = this.app.registry.list({ includeOwner: false }).map(plugin => {
      const distance = editDistance(typedCommand.toLowerCase(), plugin.name);
      const max = Math.max(typedCommand.length, plugin.name.length, 1);
      return { plugin, percent: Math.max(0, Math.round((1 - distance / max) * 100)), distance };
    }).filter(item => item.distance <= Math.max(2, Math.floor(typedCommand.length * 0.45))).sort((a,b) => a.distance - b.distance).slice(0, 3);
    if (!choices.length) return;
    const displayPrefix = serialized.prefixUsed || this.app.config.prefixes?.[0] || this.app.config.prefix || '.';
    const quickReplies = choices.slice(0, 2).map(item => ({ id: 'cmd:' + item.plugin.name, text: displayPrefix + item.plugin.name }));
    const text = [
      'Command ' + displayPrefix + typedCommand + ' tidak ditemukan.',
      'Mungkin maksud Anda:',
      ...choices.map(item => '• ' + displayPrefix + item.plugin.name + ' — kemiripan ' + item.percent + '%'),
      'Pilih quick reply untuk menjalankan perintah.'
    ].join('\n');
    const baseUrl = this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl);
    await sendCommandMessage({
      app: this.app,
      sock,
      chatId: serialized.chatId,
      message,
      commandUrl: baseUrl + '/commands/menu',
      text,
      options: {
        urlButton: { text: 'Buka Menu', url: baseUrl + '/commands/menu' },
        quickReplies
      }
    });
  }

  async #reply(sock, chatId, message, text, commandName = 'menu') {
    const baseUrl = this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl);
    const plugin = this.app.registry.get(commandName);
    const pageName = !plugin || plugin.hidden || plugin.ownerOnly ? 'menu' : plugin.name;
    const commandUrl = baseUrl ? baseUrl + '/commands/' + encodeURIComponent(pageName) : undefined;
    return sendCommandMessage({ app: this.app, sock, chatId, message, commandUrl, text });
  }

  async #ownerOperator(sock, message, serialized, user, group) {
    const isOwner = isOwnerActor({
      isConfiguredOwner: serialized.isOwnerOutboundControl === true
        || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn)),
      isEbotSelf: isTrustedEbotSelfChat(serialized)
    });
    if (!isOwner) return;
    const text = serialized.text.trim();

    // Both owner operators are available in groups after this owner identity check.
    // Group mute and outgoing fromMe protections are enforced earlier in handleMessage.

    if (text.startsWith('=>')) {
      const source = text.slice(2).trim();
      const safeActions = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);
      const action = source.toLowerCase();
      if (!source || safeActions.has(action)) {
        const plugin = this.app.registry.get('console');
        if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
        const context = createCommandContext({
          app: this.app,
          sock,
          message,
          serialized: { ...serialized, command: 'console', args: [action || 'help'], query: action || 'help' },
          plugin,
          user,
          group,
          isOwner: true,
          isAdmin: true
        });
        return plugin.execute(context);
      }
      return this._runOwnerEval(sock, message, serialized, user, group, source);
    }

    const source = text.slice(1).trim();
    const diagnosticActions = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);
    if (!source || diagnosticActions.has(source.toLowerCase())) {
      const plugin = this.app.registry.get('console');
      if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
      const context = createCommandContext({
        app: this.app,
        sock,
        message,
        serialized: {
          ...serialized,
          command: 'console',
          args: [source.toLowerCase() || 'help'],
          query: source.toLowerCase() || 'help'
        },
        plugin,
        user,
        group,
        isOwner: true,
        isAdmin: true
      });
      return plugin.execute(context);
    }

    this.app.logger.info({
      component: 'owner-cli',
      sourceLength: source.length,
      chatType: serialized.isGroup ? 'group' : 'private',
      actor: 'owner'
    }, 'Owner CLI request received from WhatsApp');
    const result = await runOwnerCli(this.app, source, {
      onProgress: async event => {
        let progressText = '';
        if (event.phase === 'accepted') {
          progressText = [
            'OCARLIZ CLI EXEC · BATCH DITERIMA',
            'Jumlah langkah: ' + event.stepCount,
            'Perintah dijalankan berurutan. Output lengkap dikirim setelah batch selesai.'
          ].join(String.fromCharCode(10));
        } else if (event.phase === 'step-completed') {
          progressText = '[ ' + event.step + '/' + event.total + ' ] OK · '
            + event.label + ' · ' + event.durationMs + ' ms';
        } else if (event.phase === 'step-failed') {
          progressText = '[ ' + event.step + '/' + event.total + ' ] FAILED · '
            + event.label + ' · '
            + (event.timedOut ? 'TIMEOUT' : 'Exit code ' + (event.exitCode ?? 'unknown'))
            + ' · langkah berikutnya dihentikan.';
        } else if (event.phase === 'restart-requested') {
          progressText = '[ ' + event.step + '/' + event.total + ' ] RESTART · '
            + event.label + ' · restart terkoordinasi dijadwalkan.';
        }
        if (!progressText) return;
        await sock.sendMessage(serialized.chatId, { text: progressText });
      }
    });
    try {
      const delivery = await sendTextWithAdaptiveSplit({
        sock,
        chatId: serialized.chatId,
        text: result.text || 'Owner CLI selesai.',
        message
      });
      this.app.logger.info({
        component: 'owner-cli',
        outputLength: String(result.text || '').length,
        deliveredMessages: delivery.sentMessages,
        split: delivery.split
      }, 'Owner CLI result delivered');
    } catch (error) {
      this.app.logger.error({
        component: 'owner-cli',
        chatId: serialized.chatId,
        outputLength: String(result.text || '').length,
        err: error
      }, 'Owner CLI result delivery failed');
      await sock.sendMessage(serialized.chatId, {
        text: 'Output Owner CLI gagal dikirim. Periksa log runtime untuk detail pengiriman.'
      }).catch(notificationError => {
        this.app.logger.error({ err: notificationError }, 'Owner CLI delivery failure notification could not be sent');
      });
    }

    if (result.restartRequested) {
      if (typeof this.app.requestRestart !== 'function') {
        return sock.sendMessage(serialized.chatId, {
          text: 'Restart otomatis belum tersedia pada runtime ini. Jalankan npm start dari terminal.'
        });
      }
      const timer = setTimeout(async () => {
        try {
          await this.app.requestRestart();
        } catch (error) {
          this.app.logger.error({ err: error }, 'Owner-requested restart failed');
          await sock.sendMessage(serialized.chatId, {
            text: 'Restart gagal dijalankan. Bot tetap aktif. Detail: ' + String(error.message || error).slice(0, 240)
          }).catch(() => {});
        }
      }, 1200);
      timer.unref?.();
    }
    return result;
  }

  async _runOwnerEval(sock, message, serialized, user, group, source) {
    if (source.length > 24000) {
      return sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: 'Eval ditolak: batas kode 24.000 karakter.'
      });
    }

    const rawContext = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || message.message?.documentMessage?.contextInfo
      || {};
    const rawQuotedParticipant = rawContext.participantPn
      || rawContext.participantAlt
      || rawContext.participant
      || null;
    const quotedIdentityCandidates = [
      rawContext.participantPn,
      rawContext.participantAlt,
      rawContext.participant,
      rawContext.remoteJidPn,
      rawContext.remoteJidAlt,
      rawContext.remoteJid
    ].filter(Boolean);
    let quotedSender = quotedIdentityCandidates.map(normalizePhoneJid).find(Boolean)
      || (!serialized.isGroup
        ? normalizePhoneJid(serialized.isOwnerOutboundControl ? serialized.chatId : (serialized.senderPn || serialized.senderId))
        : null);
    let quotedParticipant = normalizePhoneJid(rawQuotedParticipant);

    // A quoted participant may contain only a LID even though a PN mapping
    // exists. Resolve it before exposing m.quoted.sender/key.participant to
    // owner commands; keep the LID only when WhatsApp exposes no PN mapping.
    const quotedSenderLid = rawQuotedParticipant?.endsWith('@lid')
      ? rawQuotedParticipant
      : quotedIdentityCandidates.find(value => String(value).endsWith('@lid')) || null;
    if (quotedSenderLid) {
      let mappedQuotedPn = null;
      try {
        const mapping = this.app.databases.get('jid-mappings')?.get?.(quotedSenderLid);
        mappedQuotedPn = normalizePhoneJid(mapping?.pn || mapping?.phoneNumber || '');
      } catch (error) {
        this.app.logger?.debug?.({ err: error, quotedLid: quotedSenderLid }, 'Cached quoted LID-to-PN lookup failed');
      }
      if (!mappedQuotedPn && typeof sock.signalRepository?.lidMapping?.getPNForLID === 'function') {
        try {
          mappedQuotedPn = normalizePhoneJid(
            await sock.signalRepository.lidMapping.getPNForLID(quotedSenderLid)
          );
        } catch (error) {
          this.app.logger?.debug?.({ err: error, quotedLid: quotedSenderLid }, 'Baileys quoted LID-to-PN lookup failed');
        }
      }
      if (mappedQuotedPn) {
        if (!quotedSender) quotedSender = mappedQuotedPn;
        if (rawQuotedParticipant === quotedSenderLid) quotedParticipant = mappedQuotedPn;
      }
    }

    const quotedRaw = rawContext.quotedMessage
      ? {
          key: {
            remoteJid: serialized.chatId,
            id: rawContext.stanzaId,
            ...(quotedParticipant ? { participant: quotedParticipant } : {})
          },
          message: rawContext.quotedMessage
        }
      : null;
    const m = {
      ...message,
      chat: serialized.chatId,
      sender: serialized.senderPn || serialized.senderId,
      pushName: serialized.pushName,
      text: serialized.text,
      quoted: quotedRaw ? {
        ...quotedRaw,
        id: rawContext.stanzaId,
        sender: quotedSender,
        fakeObj: quotedRaw
      } : null,
      reply: text => sock.sendMessage(serialized.chatId, { text: String(text ?? '') }, { quoted: message })
    };

    const require = createRequire(import.meta.url);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const startedAt = Date.now();
    let output;
    try {
      const execute = new AsyncFunction(
        'sock', 'conn', 'client', 'm', 'message', 'msg', 'app', 'global',
        'Buffer', 'process', 'require', 'fetch', 'console', 'serialized',
        'user', 'group', 'isOwner',
        'source',
        'return await eval(source);'
      );
      const result = await execute.call(sock,
        sock, sock, sock, m, message, message, this.app, globalThis,
        Buffer, process, require, globalThis.fetch, console, serialized,
        user, group, true, source
      );

      if (result === undefined) output = 'Eval selesai. (undefined)';
      else if (typeof result === 'string') output = result;
      else if (Buffer.isBuffer(result)) output = `Buffer(${result.length} bytes)`;
      else {
        try { output = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() + 'n' : value, 2); }
        catch { output = inspect(result, { depth: 4, colors: false, maxArrayLength: 100 }); }
      }
      if (!output) output = inspect(result, { depth: 4, colors: false });
      output = String(output);
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      this.app.logger.error({ sender: serialized.senderPn || serialized.senderId, durationMs: elapsed, err: error }, 'Owner JavaScript eval failed');
      const details = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
      const errorText = '< EVAL ERROR · ' + elapsed + 'ms >\n' + details + '\n\n'
        + String(error?.stack || '').split('\n').slice(0, 5).join('\n');
      try {
        await sock.sendMessage(serialized.chatId, { text: errorText }, { quoted: message });
      } catch (sendError) {
        this.app.logger.error({ err: sendError, chatId: serialized.chatId }, 'Owner JavaScript eval error notification failed');
      }
      return;
    }

    const elapsed = Date.now() - startedAt;
    const evalText = '< EVAL OK · ' + elapsed + 'ms >\n' + output + '\n\n< /EVAL >';
    this.app.logger.warn({
      sender: serialized.senderPn || serialized.senderId,
      durationMs: elapsed,
      sourceLength: source.length,
      outputLength: output.length,
      deliveryCount: 1
    }, 'Owner JavaScript eval executed');

    // Exactly one plain-text result message. No chunking or retry that can
    // resend a result after an ambiguous WhatsApp transport failure.
    try {
      await sock.sendMessage(serialized.chatId, { text: evalText }, { quoted: message });
    } catch (sendError) {
      this.app.logger.error({ err: sendError, chatId: serialized.chatId, outputLength: output.length }, 'Owner JavaScript eval result delivery failed');
    }
  }
}
