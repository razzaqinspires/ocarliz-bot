import { serializeMessage } from '../utils/serializer.js';
import { createRequire } from 'node:module';
import { inspect } from 'node:util';
import { createCommandContext, sendCommandMessage } from '../core/command-context.js';
import { formatDuration } from '../utils/text.js';
import { levelFromXp } from '../services/user-service.js';
import { canAccessInMode, isEbotSelfMessage, isEbotGroupMuteControl } from '../services/access-mode.js';

function editDistance(a, b) {
  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    matrix[i][j] = Math.min(matrix[i-1][j] + 1, matrix[i][j-1] + 1, matrix[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  }
  return matrix[a.length][b.length];
}

export class MessageHandler {
  constructor(app) { this.app = app; this.seen = new Map(); }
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
    const quoted = [content.participant, content.remoteJid].filter(Boolean);
    const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean);
    return quoted.some(value => botIds.some(bot => value === bot || value.split('@')[0] === String(bot).split('@')[0]));
  }
  async handleUpsert(sock, batch) {
    for (const message of batch.messages || []) {
      try { await this.handleMessage(sock, message); }
      catch (error) { this.app.logger.error({ err: error, messageId: message.key?.id }, 'Message pipeline isolated error'); }
    }
  }
  async handleMessage(sock, message) {
    if (!message?.message || message.key?.remoteJid === 'status@broadcast') return;
    const isEbot = isEbotSelfMessage(message, sock);
    if (this.#isDuplicate(message.key?.id)) return;
    const serialized = serializeMessage(message, { prefix: this.app.config.prefix, prefixes: this.app.config.prefixes, botJid: sock.user?.id || '' });
    const isEbotGroupControl = isEbotGroupMuteControl(message, serialized);
    // Outgoing group messages are ignored unless they are the bot's own explicit mute control.
    if (message.key?.fromMe && !isEbot && !isEbotGroupControl) return;
    if (isEbot || isEbotGroupControl) {
      serialized.isEbot = true;
      if (isEbotGroupControl) serialized.isEbotGroupControl = true;
      serialized.senderId = sock.user?.lid || sock.user?.id || sock.user?.phoneNumber || serialized.senderId;
      serialized.senderPn = sock.user?.phoneNumber || sock.user?.id || serialized.senderPn;
    }
    const access = this.app.databases.get('owner-config').get('access-mode', { mode: 'self', ebotEnabled: true });
    const isOwner = !isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    if (!canAccessInMode({ mode: access.mode, ebotEnabled: access.ebotEnabled !== false, isOwner, isEbot })) return;
    const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean);
    serialized.isBotMentioned = serialized.isBotMentioned || serialized.mentions.some(jid => botIds.includes(jid));
    if (!serialized.chatId || !serialized.senderId || !serialized.text) return;
    const user = await this.app.users.ensure(serialized.senderId, serialized.pushName);
    if (serialized.senderPn && serialized.senderLid) {
      await this.app.databases.get('jid-mappings').set(serialized.senderLid, { lid: serialized.senderLid, pn: serialized.senderPn, observedAt: Date.now(), source: 'message-alternate-jid' });
    }
    let group = null;
    if (serialized.isGroup) group = await this.app.groups.ensure(sock, serialized.chatId);

    const notify = text => { const base = this.app.publicBaseUrl || this.app.config.publicBaseUrl; return sock.sendMessage(serialized.chatId, { text: `${text}\n\n🛡️ Pusat Anti-Spam: ${base}/antispam` }, { quoted: message }); };
    const ban = this.app.moderation.getPrivateBan(serialized.senderId);
    const isStatusCommand = serialized.isCommand && serialized.command === 'status';
    if (ban && !isStatusCommand) return;
    if (!serialized.isGroup && !isStatusCommand) {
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

    if (serialized.text.startsWith('=>')) return this.#ownerOperator(sock, message, serialized, user, group);
    if (serialized.text.startsWith(String.fromCharCode(36))) return this.#ownerOperator(sock, message, serialized, user, group);

    if (serialized.isCommand || serialized.text.startsWith('cmd:') || serialized.text.startsWith('ttt:')) {
      return this.#dispatchCommand(sock, message, serialized, user, group);
    }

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

    const isOwner = !serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    const isEbotMuteControl = Boolean(serialized.isEbotGroupControl
      && plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase()));
    const isMuteControlCommand = plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase());
    const canControlMute = isOwner || isEbotMuteControl;
    const isAdmin = Boolean(group && (isOwner || isEbotMuteControl || this.app.groups.isAdmin(group, serialized.senderId)));
    if (plugin.ownerOnly && !isOwner && !isEbotMuteControl) return;
    if (plugin.groupOnly && !serialized.isGroup) return this.#reply(sock, serialized.chatId, message, `Perintah ${serialized.prefixUsed || this.app.config.prefix}${plugin.name} hanya dapat digunakan di grup.`, plugin.name);
    if (plugin.adminOnly && !isAdmin) return this.#reply(sock, serialized.chatId, message, 'Perintah ini memerlukan admin grup atau owner bot.', plugin.name);
    // While muted, only an exact .mute on/off from the owner or validated Ebot may pass.
    if (serialized.isGroup && group?.botMuted && !(isMuteControlCommand && canControlMute)) return;
    if (serialized.isGroup && group?.antiSpam && !isOwner) {
      const spam = await this.app.moderation.checkGroupCommandSpam(serialized.chatId, serialized.senderId, text => this.#reply(sock, serialized.chatId, message, text, plugin.name), serialized.prefixUsed || this.app.config.prefix);
      if (spam.blocked) return;
    }

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
    const canRun = await this.app.cooldown.check(serialized.senderId, plugin.name, policy, text => this.#reply(sock, serialized.chatId, message, text, plugin.name));
    if (!canRun) return;

    const ownerConfig = this.app.databases.get('owner-config').get('global', { autoReaction: this.app.config.autoReactionDefault, antiTypo: true });
    const autoReact = Boolean(ownerConfig.autoReaction);
    if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '⏳', key: message.key } }).catch(() => {});

    let energyDecision = null;
    try {
      const energy = await this.app.energy.apply(serialized.senderId, 'command', serialized.text, plugin);
      energyDecision = energy.decision;
      if (!energy.allowed) {
        await this.#reply(sock, serialized.chatId, message, `Energi tidak cukup (${energy.available.toFixed(1)}%). Perintah ini membutuhkan sekitar ${energy.decision.energyCost}%.`, plugin.name);
        if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
        return;
      }
      user = energy.user;
      const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, args }, plugin, user, group, isOwner, isAdmin });
      await plugin.execute(context);
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '✅', key: message.key } }).catch(() => {});
    } catch (error) {
      this.app.logger.error({ command: plugin.name, sender: serialized.senderId, err: error }, 'Command execution failed');
      await this.#reply(sock, serialized.chatId, message, `Perintah gagal diproses: ${error.message.slice(0, 180)}`, plugin.name).catch(() => {});
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
    }
  }

  async #handleAI(sock, message, serialized, user, prompt) {
    if (!prompt?.trim()) return;
    const energy = await this.app.energy.preview(serialized.senderId, 'ai', prompt, { capabilities: ['ai'] });
    if (!energy.allowed) return sock.sendMessage(serialized.chatId, { text: `Energi Anda belum cukup (${energy.available.toFixed(1)}%).` }, { quoted: message });
    try {
      const answer = await this.app.ai.chat(serialized.senderId, serialized.pushName, prompt);
      const committed = await this.app.energy.commit(serialized.senderId, energy.decision, { ai: true });
      const aiTurn = await this.app.policyManager.evaluateAiTurn(prompt);
      const updated = await this.app.users.addXp(serialized.senderId, aiTurn.xpBonus, 'ai-quality');
      updated.aiMood = aiTurn.mood;
      await this.app.databases.get('users').set(serialized.senderId, updated);
      await sock.sendMessage(serialized.chatId, { text: `${answer}\n\n— Ocarliz AI  |  Lv.${levelFromXp(updated.xp || 0).level} | Energy ${committed.energy}%` }, { quoted: message });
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
    const isOwner = !serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (text.startsWith('=>')) {
      const source = text.slice(2).trim();
      const safeActions = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);
      const action = source.toLowerCase();
      if (!source || safeActions.has(action)) {
        const plugin = this.app.registry.get('console');
        if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
        const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, command: 'console', args: [action || 'help'], query: action || 'help' }, plugin, user, group, isOwner: true, isAdmin: true });
        return plugin.execute(context);
      }
      return this._runOwnerEval(sock, message, serialized, user, group, source);
    }

    const command = text.slice(1).trim().toLowerCase();
    const plugin = this.app.registry.get('console');
    if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
    const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, command: 'console', args: command.split(/\s+/).filter(Boolean), query: command }, plugin, user, group, isOwner: true, isAdmin: true });
    try { await plugin.execute(context); } catch (error) { await context.reply(`Diagnostik gagal: ${error.message}`); }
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
)) return this.#ownerOperator(sock, message, serialized, user, group);

    if (serialized.isCommand || serialized.text.startsWith('cmd:') || serialized.text.startsWith('ttt:')) {
      return this.#dispatchCommand(sock, message, serialized, user, group);
    }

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

    const isOwner = !serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    const isEbotMuteControl = Boolean(serialized.isEbotGroupControl
      && plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase()));
    const isMuteControlCommand = plugin.name === 'mute'
      && args.length === 1
      && ['on', 'off'].includes(String(args[0]).toLowerCase());
    const canControlMute = isOwner || isEbotMuteControl;
    const isAdmin = Boolean(group && (isOwner || isEbotMuteControl || this.app.groups.isAdmin(group, serialized.senderId)));
    if (plugin.ownerOnly && !isOwner && !isEbotMuteControl) return;
    if (plugin.groupOnly && !serialized.isGroup) return this.#reply(sock, serialized.chatId, message, `Perintah ${serialized.prefixUsed || this.app.config.prefix}${plugin.name} hanya dapat digunakan di grup.`, plugin.name);
    if (plugin.adminOnly && !isAdmin) return this.#reply(sock, serialized.chatId, message, 'Perintah ini memerlukan admin grup atau owner bot.', plugin.name);
    // While muted, only an exact .mute on/off from the owner or validated Ebot may pass.
    if (serialized.isGroup && group?.botMuted && !(isMuteControlCommand && canControlMute)) return;
    if (serialized.isGroup && group?.antiSpam && !isOwner) {
      const spam = await this.app.moderation.checkGroupCommandSpam(serialized.chatId, serialized.senderId, text => this.#reply(sock, serialized.chatId, message, text, plugin.name), serialized.prefixUsed || this.app.config.prefix);
      if (spam.blocked) return;
    }

    await this.app.leaderboard.hit(plugin.name, serialized.senderId);
    const policy = await this.app.policyManager.ensureCommandPolicy(plugin);
    const canRun = await this.app.cooldown.check(serialized.senderId, plugin.name, policy, text => this.#reply(sock, serialized.chatId, message, text, plugin.name));
    if (!canRun) return;

    const ownerConfig = this.app.databases.get('owner-config').get('global', { autoReaction: this.app.config.autoReactionDefault, antiTypo: true });
    const autoReact = Boolean(ownerConfig.autoReaction);
    if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '⏳', key: message.key } }).catch(() => {});

    let energyDecision = null;
    try {
      const energy = await this.app.energy.apply(serialized.senderId, 'command', serialized.text, plugin);
      energyDecision = energy.decision;
      if (!energy.allowed) {
        await this.#reply(sock, serialized.chatId, message, `Energi tidak cukup (${energy.available.toFixed(1)}%). Perintah ini membutuhkan sekitar ${energy.decision.energyCost}%.`, plugin.name);
        if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
        return;
      }
      user = energy.user;
      const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, args }, plugin, user, group, isOwner, isAdmin });
      await plugin.execute(context);
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '✅', key: message.key } }).catch(() => {});
    } catch (error) {
      this.app.logger.error({ command: plugin.name, sender: serialized.senderId, err: error }, 'Command execution failed');
      await this.#reply(sock, serialized.chatId, message, `Perintah gagal diproses: ${error.message.slice(0, 180)}`, plugin.name).catch(() => {});
      if (autoReact) await sock.sendMessage(serialized.chatId, { react: { text: '❌', key: message.key } }).catch(() => {});
    }
  }

  async #handleAI(sock, message, serialized, user, prompt) {
    if (!prompt?.trim()) return;
    const energy = await this.app.energy.preview(serialized.senderId, 'ai', prompt, { capabilities: ['ai'] });
    if (!energy.allowed) return sock.sendMessage(serialized.chatId, { text: `Energi Anda belum cukup (${energy.available.toFixed(1)}%).` }, { quoted: message });
    try {
      const answer = await this.app.ai.chat(serialized.senderId, serialized.pushName, prompt);
      const committed = await this.app.energy.commit(serialized.senderId, energy.decision, { ai: true });
      const aiTurn = await this.app.policyManager.evaluateAiTurn(prompt);
      const updated = await this.app.users.addXp(serialized.senderId, aiTurn.xpBonus, 'ai-quality');
      updated.aiMood = aiTurn.mood;
      await this.app.databases.get('users').set(serialized.senderId, updated);
      await sock.sendMessage(serialized.chatId, { text: `${answer}\n\n— Ocarliz AI  |  Lv.${levelFromXp(updated.xp || 0).level} | Energy ${committed.energy}%` }, { quoted: message });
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
    const isOwner = !serialized.isEbot && this.app.isOwner(serialized.senderId, serialized.senderPn);
    if (!isOwner) return;
    const text = serialized.text.trim();

    if (text.startsWith('=>')) {
      const source = text.slice(2).trim();
      const safeActions = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);
      const action = source.toLowerCase();
      if (!source || safeActions.has(action)) {
        const plugin = this.app.registry.get('console');
        if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
        const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, command: 'console', args: [action || 'help'], query: action || 'help' }, plugin, user, group, isOwner: true, isAdmin: true });
        return plugin.execute(context);
      }
      return this._runOwnerEval(sock, message, serialized, user, group, source);
    }

    const command = text.slice(1).trim().toLowerCase();
    const plugin = this.app.registry.get('console');
    if (!plugin) return sock.sendMessage(serialized.chatId, { text: 'Modul diagnostik owner tidak tersedia.' }, { quoted: message });
    const context = createCommandContext({ app: this.app, sock, message, serialized: { ...serialized, command: 'console', args: command.split(/\s+/).filter(Boolean), query: command }, plugin, user, group, isOwner: true, isAdmin: true });
    try { await plugin.execute(context); } catch (error) { await context.reply(`Diagnostik gagal: ${error.message}`); }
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
