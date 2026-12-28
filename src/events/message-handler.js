import { serializeMessage, extractText } from '../utils/serializer.js';
import { createRequire } from 'node:module';
import { inspect } from 'node:util';
import { createCommandContext, sendCommandMessage } from '../core/command-context.js';
import { formatDuration } from '../utils/text.js';
import { levelFromXp } from '../systems/progression/index.js';
import { runOwnerCli } from '../services/owner-cli.js';
import { canAccessInMode, isEbotSelfMessage, isEbotGroupMuteControl, isTrustedEbotSelfChat, resolveBotIdentity } from '../services/access-mode.js';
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
  rememberBotMessageId(chatId, messageId) {
    if (!chatId || !messageId) return null;
    const key = String(chatId) + '|#|' + String(messageId);
    const now = Date.now();
    this.outboundMessageIds.set(key, now + 2 * 60 * 1000);
    if (this.outboundMessageIds.size > 10000) {
      for (const [entryKey, expiry] of this.outboundMessageIds) {
        if (expiry <= now || this.outboundMessageIds.size > 9000) this.outboundMessageIds.delete(entryKey);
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
      const idKey = String(chatId) + '|#|' + String(messageId);
      const expiry = this.outboundMessageIds.get(idKey);
      if (expiry) {
        this.outboundMessageIds.delete(idKey);
        if (expiry > now) {
          // Also consume the pre-send text reservation so a later user message
          // with identical text is not mistaken for the same outbound echo.
          if (text) this.#consumeBotOutputText(chatId, text, now);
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
    // Outgoing group messages are ignored unless they are the bot's own explicit mute control.
    if (message.key?.fromMe && !isEbot && !isEbotGroupControl) return;
    if (isEbot || isEbotGroupControl) {
      serialized.isEbot = true;
      if (isEbotGroupControl) serialized.isEbotGroupControl = true;
      const botIdentity = resolveBotIdentity(sock);
      serialized.senderId = botIdentity.senderId || serialized.senderId;
      serialized.senderPn = botIdentity.senderPn || serialized.senderPn;
      serialized.senderLid = botIdentity.senderLid || serialized.senderLid;
      serialized.senderAlternate = botIdentity.senderAlternate || serialized.senderAlternate;
    }
    const access = this.app.databases.get('owner-config').get('access-mode', { mode: 'self', ebotEnabled: true });
    const isOwner = !isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    const isOwnerOperator = isOwner || isTrustedEbotSelfChat(serialized);
    const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(normalizedMentionJid);
    serialized.isBotMentioned = serialized.isBotMentioned
      || serialized.mentions.some(jid => botIds.includes(normalizedMentionJid(jid)));
    if (!serialized.chatId || !serialized.senderId) return;

    // Group membership snapshot and the global contact index are maintained
    // even when a sender is not allowed to run commands in the active access mode.
    let group = null;
    if (serialized.isGroup) group = await this.app.groups.ensure(sock, serialized.chatId);

    // Contact indexing is secondary bookkeeping. Never let its serialized
    // persistence queue block interactive commands (especially Owner CLI,
    // .menu, and moderation controls) after a git pull or storage stall.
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
      this.app.logger.warn({
        err: error,
        senderId: serialized.senderId,
        chatId: serialized.chatId,
        messageId: message.key?.id
      }, 'Non-blocking contact index update failed');
    });

    const isInteractiveCommand = serialized.isCommand
      || serialized.text.startsWith('

    const user = await this.app.users.ensure(serialized.senderId, serialized.pushName);
    user.lastActivityChatId = serialized.chatId;
    user.lastActivityType = serialized.isGroup ? 'group' : 'private';
    user.lastActivityAt = Date.now();
    await this.app.databases.get('users').set(serialized.senderId, user);
    if (serialized.senderPn && serialized.senderLid) {
      const mappings = this.app.databases.get('jid-mappings');
      await mappings.set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: Date.now(), source: 'message-alternate-jid' });
      const reverseKey = 'pn:' + serialized.senderPn;
      await mappings.update(reverseKey, current => ({
        ...current,
        pn: serialized.senderPn,
        lids: [...new Set([...(current.lids || []), serialized.senderLid])],
        observedAt: Date.now(),
        source: 'message-alternate-jid'
      }), { pn: serialized.senderPn, lids: [] });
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
    if (!plugin) return this.#suggestCommand(sock, message, serialized, commandName);

    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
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

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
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
    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (serialized.isGroup) {
      return sock.sendMessage(serialized.chatId, {
        text: 'Owner CLI hanya boleh digunakan melalui chat pribadi dengan bot.'
      }, { quoted: message });
    }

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
      chatType: 'private',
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
    const chunks = result.text.match(/[\s\S]{1,3400}/g) || ['Owner CLI selesai.'];
    for (let index = 0; index < chunks.length; index++) {
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message: index === 0 ? message : null,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: chunks[index],
        options: { cta: false }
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
      return sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: 'Eval ditolak: batas kode 24.000 karakter.' });
    }

    const rawContext = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || {};
    const quotedRaw = rawContext.quotedMessage
      ? {
          key: { remoteJid: serialized.chatId, id: rawContext.stanzaId, participant: rawContext.participant },
          message: rawContext.quotedMessage
        }
      : null;
    const m = {
      ...message,
      chat: serialized.chatId,
      sender: serialized.senderId,
      pushName: serialized.pushName,
      text: serialized.text,
      quoted: quotedRaw ? {
        ...quotedRaw,
        id: rawContext.stanzaId,
        sender: rawContext.participant,
        fakeObj: quotedRaw
      } : null,
      reply: text => sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: String(text ?? '') })
    };

    const require = createRequire(import.meta.url);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const startedAt = Date.now();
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

      let output;
      if (result === undefined) output = 'Eval selesai. (undefined)';
      else if (typeof result === 'string') output = result;
      else if (Buffer.isBuffer(result)) output = `Buffer(${result.length} bytes)`;
      else {
        try { output = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() + 'n' : value, 2); }
        catch { output = inspect(result, { depth: 4, colors: false, maxArrayLength: 100 }); }
      }
      if (!output) output = inspect(result, { depth: 4, colors: false });
      output = String(output);
      const elapsed = Date.now() - startedAt;
      const chunks = output.match(/[\s\S]{1,3500}/g) || ['Eval selesai.'];
      for (let index = 0; index < chunks.length; index++) {
        const evalText = (index === 0 ? '< EVAL OK · ' + elapsed + 'ms >\n' : '')
          + chunks[index]
          + (index === chunks.length - 1 ? '\n\n< /EVAL >' : '');
        await sendCommandMessage({
          app: this.app,
          sock,
          chatId: serialized.chatId,
          message: index === 0 ? message : null,
          commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
          text: evalText,
          options: { cta: index === 0 }
        });
      }
      this.app.logger.warn({ sender: serialized.senderId, durationMs: elapsed, sourceLength: source.length }, 'Owner JavaScript eval executed');
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      this.app.logger.error({ sender: serialized.senderId, durationMs: elapsed, err: error }, 'Owner JavaScript eval failed');
      const details = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
      const errorText = '< EVAL ERROR · ' + elapsed + 'ms >\n' + details + '\n\n'
        + String(error?.stack || '').split('\n').slice(0, 5).join('\n');
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: errorText
      });
    }
  }
}
)
      || serialized.text.startsWith('=>');
    if (isInteractiveCommand) void syncContact();
    else await syncContact();

    if (!canAccessInMode({ mode: access.mode, ebotEnabled: access.ebotEnabled !== false, isOwner, isEbot })) return;
    if (!serialized.text) return;

    if (serialized.isCommand || serialized.text.startsWith('

    const user = await this.app.users.ensure(serialized.senderId, serialized.pushName);
    user.lastActivityChatId = serialized.chatId;
    user.lastActivityType = serialized.isGroup ? 'group' : 'private';
    user.lastActivityAt = Date.now();
    await this.app.databases.get('users').set(serialized.senderId, user);
    if (serialized.senderPn && serialized.senderLid) {
      const mappings = this.app.databases.get('jid-mappings');
      await mappings.set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: Date.now(), source: 'message-alternate-jid' });
      const reverseKey = 'pn:' + serialized.senderPn;
      await mappings.update(reverseKey, current => ({
        ...current,
        pn: serialized.senderPn,
        lids: [...new Set([...(current.lids || []), serialized.senderLid])],
        observedAt: Date.now(),
        source: 'message-alternate-jid'
      }), { pn: serialized.senderPn, lids: [] });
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
    if (!plugin) return this.#suggestCommand(sock, message, serialized, commandName);

    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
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

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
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
    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (serialized.isGroup) {
      return sock.sendMessage(serialized.chatId, {
        text: 'Owner CLI hanya boleh digunakan melalui chat pribadi dengan bot.'
      }, { quoted: message });
    }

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
      chatType: 'private',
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
    const chunks = result.text.match(/[\s\S]{1,3400}/g) || ['Owner CLI selesai.'];
    for (let index = 0; index < chunks.length; index++) {
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message: index === 0 ? message : null,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: chunks[index],
        options: { cta: false }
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
      return sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: 'Eval ditolak: batas kode 24.000 karakter.' });
    }

    const rawContext = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || {};
    const quotedRaw = rawContext.quotedMessage
      ? {
          key: { remoteJid: serialized.chatId, id: rawContext.stanzaId, participant: rawContext.participant },
          message: rawContext.quotedMessage
        }
      : null;
    const m = {
      ...message,
      chat: serialized.chatId,
      sender: serialized.senderId,
      pushName: serialized.pushName,
      text: serialized.text,
      quoted: quotedRaw ? {
        ...quotedRaw,
        id: rawContext.stanzaId,
        sender: rawContext.participant,
        fakeObj: quotedRaw
      } : null,
      reply: text => sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: String(text ?? '') })
    };

    const require = createRequire(import.meta.url);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const startedAt = Date.now();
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

      let output;
      if (result === undefined) output = 'Eval selesai. (undefined)';
      else if (typeof result === 'string') output = result;
      else if (Buffer.isBuffer(result)) output = `Buffer(${result.length} bytes)`;
      else {
        try { output = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() + 'n' : value, 2); }
        catch { output = inspect(result, { depth: 4, colors: false, maxArrayLength: 100 }); }
      }
      if (!output) output = inspect(result, { depth: 4, colors: false });
      output = String(output);
      const elapsed = Date.now() - startedAt;
      const chunks = output.match(/[\s\S]{1,3500}/g) || ['Eval selesai.'];
      for (let index = 0; index < chunks.length; index++) {
        const evalText = (index === 0 ? '< EVAL OK · ' + elapsed + 'ms >\n' : '')
          + chunks[index]
          + (index === chunks.length - 1 ? '\n\n< /EVAL >' : '');
        await sendCommandMessage({
          app: this.app,
          sock,
          chatId: serialized.chatId,
          message: index === 0 ? message : null,
          commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
          text: evalText,
          options: { cta: index === 0 }
        });
      }
      this.app.logger.warn({ sender: serialized.senderId, durationMs: elapsed, sourceLength: source.length }, 'Owner JavaScript eval executed');
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      this.app.logger.error({ sender: serialized.senderId, durationMs: elapsed, err: error }, 'Owner JavaScript eval failed');
      const details = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
      const errorText = '< EVAL ERROR · ' + elapsed + 'ms >\n' + details + '\n\n'
        + String(error?.stack || '').split('\n').slice(0, 5).join('\n');
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: errorText
      });
    }
  }
}
) || serialized.text.startsWith('=>')) {
      this.app.logger.info({
        messageId: message.key?.id,
        command: serialized.isCommand ? serialized.command : (serialized.text.startsWith('

    const user = await this.app.users.ensure(serialized.senderId, serialized.pushName);
    user.lastActivityChatId = serialized.chatId;
    user.lastActivityType = serialized.isGroup ? 'group' : 'private';
    user.lastActivityAt = Date.now();
    await this.app.databases.get('users').set(serialized.senderId, user);
    if (serialized.senderPn && serialized.senderLid) {
      const mappings = this.app.databases.get('jid-mappings');
      await mappings.set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: Date.now(), source: 'message-alternate-jid' });
      const reverseKey = 'pn:' + serialized.senderPn;
      await mappings.update(reverseKey, current => ({
        ...current,
        pn: serialized.senderPn,
        lids: [...new Set([...(current.lids || []), serialized.senderLid])],
        observedAt: Date.now(),
        source: 'message-alternate-jid'
      }), { pn: serialized.senderPn, lids: [] });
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
    if (!plugin) return this.#suggestCommand(sock, message, serialized, commandName);

    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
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

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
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
    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (serialized.isGroup) {
      return sock.sendMessage(serialized.chatId, {
        text: 'Owner CLI hanya boleh digunakan melalui chat pribadi dengan bot.'
      }, { quoted: message });
    }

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
      chatType: 'private',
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
    const chunks = result.text.match(/[\s\S]{1,3400}/g) || ['Owner CLI selesai.'];
    for (let index = 0; index < chunks.length; index++) {
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message: index === 0 ? message : null,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: chunks[index],
        options: { cta: false }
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
      return sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: 'Eval ditolak: batas kode 24.000 karakter.' });
    }

    const rawContext = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || {};
    const quotedRaw = rawContext.quotedMessage
      ? {
          key: { remoteJid: serialized.chatId, id: rawContext.stanzaId, participant: rawContext.participant },
          message: rawContext.quotedMessage
        }
      : null;
    const m = {
      ...message,
      chat: serialized.chatId,
      sender: serialized.senderId,
      pushName: serialized.pushName,
      text: serialized.text,
      quoted: quotedRaw ? {
        ...quotedRaw,
        id: rawContext.stanzaId,
        sender: rawContext.participant,
        fakeObj: quotedRaw
      } : null,
      reply: text => sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: String(text ?? '') })
    };

    const require = createRequire(import.meta.url);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const startedAt = Date.now();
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

      let output;
      if (result === undefined) output = 'Eval selesai. (undefined)';
      else if (typeof result === 'string') output = result;
      else if (Buffer.isBuffer(result)) output = `Buffer(${result.length} bytes)`;
      else {
        try { output = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() + 'n' : value, 2); }
        catch { output = inspect(result, { depth: 4, colors: false, maxArrayLength: 100 }); }
      }
      if (!output) output = inspect(result, { depth: 4, colors: false });
      output = String(output);
      const elapsed = Date.now() - startedAt;
      const chunks = output.match(/[\s\S]{1,3500}/g) || ['Eval selesai.'];
      for (let index = 0; index < chunks.length; index++) {
        const evalText = (index === 0 ? '< EVAL OK · ' + elapsed + 'ms >\n' : '')
          + chunks[index]
          + (index === chunks.length - 1 ? '\n\n< /EVAL >' : '');
        await sendCommandMessage({
          app: this.app,
          sock,
          chatId: serialized.chatId,
          message: index === 0 ? message : null,
          commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
          text: evalText,
          options: { cta: index === 0 }
        });
      }
      this.app.logger.warn({ sender: serialized.senderId, durationMs: elapsed, sourceLength: source.length }, 'Owner JavaScript eval executed');
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      this.app.logger.error({ sender: serialized.senderId, durationMs: elapsed, err: error }, 'Owner JavaScript eval failed');
      const details = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
      const errorText = '< EVAL ERROR · ' + elapsed + 'ms >\n' + details + '\n\n'
        + String(error?.stack || '').split('\n').slice(0, 5).join('\n');
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: errorText
      });
    }
  }
}
) ? 'owner-cli' : 'owner-eval'),
        chatType: serialized.isGroup ? 'group' : 'private',
        isEbot,
        isOwner,
        isOwnerOperator
      }, 'Interactive command received');
    }

    const user = await this.app.users.ensure(serialized.senderId, serialized.pushName);
    user.lastActivityChatId = serialized.chatId;
    user.lastActivityType = serialized.isGroup ? 'group' : 'private';
    user.lastActivityAt = Date.now();
    await this.app.databases.get('users').set(serialized.senderId, user);
    if (serialized.senderPn && serialized.senderLid) {
      const mappings = this.app.databases.get('jid-mappings');
      await mappings.set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: Date.now(), source: 'message-alternate-jid' });
      const reverseKey = 'pn:' + serialized.senderPn;
      await mappings.update(reverseKey, current => ({
        ...current,
        pn: serialized.senderPn,
        lids: [...new Set([...(current.lids || []), serialized.senderLid])],
        observedAt: Date.now(),
        source: 'message-alternate-jid'
      }), { pn: serialized.senderPn, lids: [] });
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
    if (!plugin) return this.#suggestCommand(sock, message, serialized, commandName);

    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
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

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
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
    const isOwner = isTrustedEbotSelfChat(serialized)
      || (!serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn));
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (serialized.isGroup) {
      return sock.sendMessage(serialized.chatId, {
        text: 'Owner CLI hanya boleh digunakan melalui chat pribadi dengan bot.'
      }, { quoted: message });
    }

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
      chatType: 'private',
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
    const chunks = result.text.match(/[\s\S]{1,3400}/g) || ['Owner CLI selesai.'];
    for (let index = 0; index < chunks.length; index++) {
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message: index === 0 ? message : null,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: chunks[index],
        options: { cta: false }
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
      return sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: 'Eval ditolak: batas kode 24.000 karakter.' });
    }

    const rawContext = message.message?.extendedTextMessage?.contextInfo
      || message.message?.imageMessage?.contextInfo
      || message.message?.videoMessage?.contextInfo
      || {};
    const quotedRaw = rawContext.quotedMessage
      ? {
          key: { remoteJid: serialized.chatId, id: rawContext.stanzaId, participant: rawContext.participant },
          message: rawContext.quotedMessage
        }
      : null;
    const m = {
      ...message,
      chat: serialized.chatId,
      sender: serialized.senderId,
      pushName: serialized.pushName,
      text: serialized.text,
      quoted: quotedRaw ? {
        ...quotedRaw,
        id: rawContext.stanzaId,
        sender: rawContext.participant,
        fakeObj: quotedRaw
      } : null,
      reply: text => sendCommandMessage({ app: this.app, sock, chatId: serialized.chatId, message, commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu', text: String(text ?? '') })
    };

    const require = createRequire(import.meta.url);
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const startedAt = Date.now();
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

      let output;
      if (result === undefined) output = 'Eval selesai. (undefined)';
      else if (typeof result === 'string') output = result;
      else if (Buffer.isBuffer(result)) output = `Buffer(${result.length} bytes)`;
      else {
        try { output = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() + 'n' : value, 2); }
        catch { output = inspect(result, { depth: 4, colors: false, maxArrayLength: 100 }); }
      }
      if (!output) output = inspect(result, { depth: 4, colors: false });
      output = String(output);
      const elapsed = Date.now() - startedAt;
      const chunks = output.match(/[\s\S]{1,3500}/g) || ['Eval selesai.'];
      for (let index = 0; index < chunks.length; index++) {
        const evalText = (index === 0 ? '< EVAL OK · ' + elapsed + 'ms >\n' : '')
          + chunks[index]
          + (index === chunks.length - 1 ? '\n\n< /EVAL >' : '');
        await sendCommandMessage({
          app: this.app,
          sock,
          chatId: serialized.chatId,
          message: index === 0 ? message : null,
          commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
          text: evalText,
          options: { cta: index === 0 }
        });
      }
      this.app.logger.warn({ sender: serialized.senderId, durationMs: elapsed, sourceLength: source.length }, 'Owner JavaScript eval executed');
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      this.app.logger.error({ sender: serialized.senderId, durationMs: elapsed, err: error }, 'Owner JavaScript eval failed');
      const details = `${error?.name || 'Error'}: ${error?.message || String(error)}`;
      const errorText = '< EVAL ERROR · ' + elapsed + 'ms >\n' + details + '\n\n'
        + String(error?.stack || '').split('\n').slice(0, 5).join('\n');
      await sendCommandMessage({
        app: this.app,
        sock,
        chatId: serialized.chatId,
        message,
        commandUrl: (this.app.publicBaseUrl || (this.app.cloudflareTunnel?.enabled ? '' : this.app.config.publicBaseUrl)) + '/commands/menu',
        text: errorText
      });
    }
  }
}
