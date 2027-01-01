import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { ProtectedEventBus } from '../core/event-bus.js';
import { MessageHandler } from '../events/message-handler.js';
import { GroupEventHandler } from '../events/group-handler.js';
import { isEbotSelfMessage, resolveBotIdentity } from '../services/access-mode.js';

export class SocketManager {
  constructor(app) {
    this.app = app;
    this.sockets = new Map();
    this.reconnectTimers = new Map();
    this.reconnectAttempts = new Map();
    this.startingSessions = new Map();
    this.pairPrompts = new Map();
    this.messageHandler = new MessageHandler(app);
    this.groupHandler = new GroupEventHandler(app);
    this.events = new ProtectedEventBus({ logger: app.logger });
    this.stopping = false;
  }

  async #askPairingNumber(sessionId) {
    // Non-interactive deployments need pairingNumber in private config.local.js.
    const configured = String(this.app.config.pairingNumber || '').replace(/\D/g, '');
    if (configured) return configured;
    if (this.app.config.deployment?.isVercel || !input.isTTY || !output.isTTY) {
      this.app.logger.error({ sessionId }, 'PAIRING_NUMBER is required when running without an interactive terminal');
      return '';
    }

    const rl = createInterface({ input, output });
    try {
      while (true) {
        const answer = (await rl.question(`[${sessionId}] Masukkan nomor WhatsApp untuk pairing (format internasional, contoh 6281234567890): `)).trim();
        const number = answer.replace(/\D/g, '');
        if (/^\d{8,15}$/.test(number)) return number;
        output.write('Nomor tidak valid. Masukkan 8–15 digit termasuk kode negara (contoh 62...).\n');
      }
    } finally {
      rl.close();
    }
  }

  async #waitForPairingTransport(sock, sessionId, timeoutMs = 20_000) {
    if (sock.ws?.isOpen) return;
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sock.ev.off('connection.update', onUpdate);
        error ? reject(error) : resolve();
      };
      const onUpdate = ({ connection }) => {
        if (connection === 'close') {
          finish(new Error('WhatsApp transport closed before pairing could start'));
        } else if (connection === 'open' || sock.ws?.isOpen) {
          finish();
        }
      };
      const timer = setTimeout(() => finish(new Error('Timed out waiting for WhatsApp transport before pairing')), timeoutMs);
      sock.ev.on('connection.update', onUpdate);
      if (sock.ws?.isOpen) finish();
    });
    if (!sock.ws?.isOpen) throw new Error('WhatsApp transport is not open');
  }

  async #requestPairingCode(sock, sessionId, number) {
    if (this.pairPrompts.has(sessionId)) return this.pairPrompts.get(sessionId);
    const pending = (async () => {
      await this.#waitForPairingTransport(sock, sessionId);
      if (this.stopping || this.sockets.get(sessionId) !== sock) {
        throw new Error('Pairing cancelled because the WhatsApp socket is no longer active');
      }
      const code = await sock.requestPairingCode(number);
      if (typeof code !== 'string' || !code.trim()) {
        throw new Error('Baileys returned an empty pairing code');
      }
      return code;
    })().finally(() => this.pairPrompts.delete(sessionId));
    this.pairPrompts.set(sessionId, pending);
    return pending;
  }

  async startAll() {
    // A WhatsApp session failure must not take down the independent web dashboard.
    for (const sessionId of this.app.config.sessionIds) {
      try {
        await this.startSession(sessionId);
      } catch (error) {
        this.app.logger.error({ sessionId, err: error }, 'WhatsApp session startup failed; dashboard remains online and retry is scheduled');
        this.#scheduleReconnect(sessionId, 'startup failure');
      }
    }
    return this;
  }

  #scheduleReconnect(sessionId, reason = 'connection closed') {
    if (this.stopping || this.reconnectTimers.has(sessionId)) return;
    const attempt = (this.reconnectAttempts.get(sessionId) || 0) + 1;
    this.reconnectAttempts.set(sessionId, attempt);
    const delay = Math.min(60_000, 5_000 * (2 ** Math.min(attempt - 1, 4)));
    this.app.logger.warn({ sessionId, attempt, delay, reason }, 'WhatsApp reconnect scheduled');
    const timer = setTimeout(async () => {
      this.reconnectTimers.delete(sessionId);
      if (this.stopping) return;
      try {
        await this.startSession(sessionId);
      } catch (error) {
        this.app.logger.error({ sessionId, err: error }, 'WhatsApp reconnect attempt failed');
        this.#scheduleReconnect(sessionId, 'reconnect failure');
      }
    }, delay);
    timer.unref?.();
    this.reconnectTimers.set(sessionId, timer);
  }

  async startSession(sessionId) {
    const current = this.startingSessions.get(sessionId);
    if (current) return current;
    const pending = this.#startSession(sessionId).finally(() => this.startingSessions.delete(sessionId));
    this.startingSessions.set(sessionId, pending);
    return pending;
  }

  async #startSession(sessionId) {
    const sessionDir = path.join(this.app.config.authDir, sessionId);
    await fs.mkdir(sessionDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    const socketLogger = pino({ level: this.app.config.logging.baileysLevel });
    const sock = makeWASocket({
      auth: state,
      logger: socketLogger,
      printQRInTerminal: false,
      browser: ['Ubuntu', 'Chrome', '20.0.04'],
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      cachedGroupMetadata: async jid => this.app.groups.get(jid) || null,
      shouldSyncHistoryMessage: () => false,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000,
      retryRequestDelayMs: 250
    });
    sock.__ocarlizSessionId = sessionId;

    // Track every message sent by this socket, not only self-chat messages.
    // Baileys may emit the outbound message again with fromMe=true; its message
    // ID must be consumed before the owner-command path sees that echo.
    const rawSendMessage = sock.sendMessage.bind(sock);
    sock.sendMessage = async (jid, content, options) => {
      const isSelfChat = isEbotSelfMessage({ key: { fromMe: true, remoteJid: jid } }, sock);
      const echoKey = isSelfChat ? this.messageHandler.rememberBotOutput(jid, content) : null;
      try {
        const sent = await rawSendMessage(jid, content, options);
        this.messageHandler.rememberBotMessageId(jid, sent?.key?.id, echoKey);
        return sent;
      } catch (error) {
        this.messageHandler.forgetBotOutput(echoKey);
        throw error;
      }
    };
    const rawRelayMessage = sock.relayMessage.bind(sock);
    sock.relayMessage = async (jid, content, options) => {
      const isSelfChat = isEbotSelfMessage({ key: { fromMe: true, remoteJid: jid } }, sock);
      const echoKey = isSelfChat ? this.messageHandler.rememberBotOutput(jid, content) : null;
      try {
        const sent = await rawRelayMessage(jid, content, options);
        const messageId = typeof sent === 'string' ? sent : sent?.key?.id || sent?.messageId;
        this.messageHandler.rememberBotMessageId(jid, messageId, echoKey);
        return sent;
      } catch (error) {
        this.messageHandler.forgetBotOutput(echoKey);
        throw error;
      }
    };

    this.sockets.set(sessionId, sock);
    this.app.sockets = [...this.sockets.values()];

    const safe = (label, handler) => (...args) => Promise.resolve().then(() => handler(...args)).catch(error => this.app.logger.error({ sessionId, label, err: error }, 'Socket event handler contained failure'));
    sock.ev.on('creds.update', safe('creds.update', saveCreds));
    sock.ev.on('messages.upsert', safe('messages.upsert', batch => this.messageHandler.handleUpsert(sock, batch)));
    sock.ev.on('group-participants.update', safe('group-participants.update', update => this.groupHandler.participantsUpdate(sock, update)));
    sock.ev.on('groups.update', safe('groups.update', updates => this.groupHandler.groupsUpdate(updates)));
    sock.ev.on('contacts.upsert', safe('contacts.upsert', contacts => this.#contactsUpdate(contacts)));
    sock.ev.on('contacts.update', safe('contacts.update', contacts => this.#contactsUpdate(contacts)));
    sock.ev.on('lid-mapping.update', safe('lid-mapping.update', mapping => this.#lidMappingUpdate(mapping)));
    sock.ev.on('connection.update', safe('connection.update', update => this.#connectionUpdate(sessionId, sock, update)));

    if (!state.creds.registered) {
      const number = await this.#askPairingNumber(sessionId).catch(error => { this.app.logger.error({ sessionId, err: error }, 'Pairing number input invalid'); return ''; });
      if (number) {
        try {
          // Pair only after the underlying WebSocket transport is ready.
          const code = await this.#requestPairingCode(sock, sessionId, number);
          const formatted = code.match(/.{1,4}/g)?.join('-') || code;
          this.app.logger.info({ sessionId }, 'Pairing code generated; enter it in WhatsApp Linked Devices');
          if (this.app.config.deployment?.isVercel) this.app.logger.info({ sessionId, pairingCode: formatted }, 'OCARLIZ PAIRING CODE — open WhatsApp Linked Devices and choose Link with phone number');
          else output.write(`\n[${sessionId}] OCARLIZ PAIRING CODE: ${formatted}\nOpen WhatsApp → Linked Devices → Link with phone number → Enter code.\n\n`);
        } catch (error) {
          this.app.logger.error({ sessionId, err: error }, 'Pairing code request failed');
        }
      }
    }
    this.app.logger.info({ sessionId }, 'WhatsApp socket initialized');
    return sock;
  }


  async #lidMappingUpdate(mapping) {
    const db = this.app.databases.get('jid-mappings');
    const entries = Array.isArray(mapping) ? mapping : [mapping];
    for (const item of entries) {
      const lid = item?.lid || item?.lidJid;
      const pn = item?.pn || item?.phoneNumber || item?.pnJid;
      if (lid && pn) {
        await db.set(lid, { lid, pn, observedAt: Date.now(), source: 'lid-mapping.update' });
        const reverseKey = 'pn:' + pn;
        await db.update(reverseKey, current => ({
          ...current,
          pn,
          lids: [...new Set([...(current.lids || []), lid])],
          observedAt: Date.now(),
          source: 'lid-mapping.update'
        }), { pn, lids: [] });
        await this.app.contacts?.upsert({ id: lid, lid, phoneNumber: pn }, { source: 'mapping' });
      }
    }
  }

  async #contactsUpdate(contacts = []) {
    const users = this.app.databases.get('users');
    for (const contact of contacts) {
      const identity = {
        id: contact.id || contact.jid,
        phoneNumber: contact.phoneNumber || contact.pn,
        lid: contact.lid
      };
      const id = identity.id || identity.phoneNumber || identity.lid;
      if (!id) continue;
      const current = users.get(id);
      const name = contact.name || contact.notify || contact.verifiedName || null;
      if (current && name) {
        current.name = name;
        await users.set(id, current).catch(error => this.app.logger.warn({ err: error }, 'Contact display name update failed'));
      }
      await this.app.contacts?.upsert(identity, { name, source: 'addressbook' });
    }
  }

  async #connectionUpdate(sessionId, sock, update) {
    const { connection, lastDisconnect } = update;
    if (connection === 'open') {
      this.reconnectAttempts.delete(sessionId);
      this.app.logger.info({ sessionId, user: resolveBotIdentity(sock).senderId || null, name: sock.user?.name }, 'WhatsApp connected');
      this.app.sockets = [...this.sockets.values()];
      return;
    }
    if (connection !== 'close') return;
    const statusCode = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.statusCode;
    this.app.logger.warn({ sessionId, statusCode, err: lastDisconnect?.error?.message }, 'WhatsApp socket closed');
    this.sockets.delete(sessionId);
    this.pairPrompts.delete(sessionId);
    this.app.sockets = [...this.sockets.values()];
    if (this.stopping) return;
    if (statusCode === DisconnectReason.loggedOut) {
      this.app.logger.warn({ sessionId }, 'Session logged out; manual re-pair is required');
      return;
    }
    this.#scheduleReconnect(sessionId, 'socket closed');
  }

  async close() {
    this.stopping = true;
    for (const timer of this.reconnectTimers.values()) clearTimeout(timer);
    this.reconnectTimers.clear();
    this.reconnectAttempts.clear();
    for (const sock of this.sockets.values()) {
      try { sock.end(new Error('Ocarliz BOT shutdown')); } catch { /* socket may already be closed */ }
    }
    this.sockets.clear();
    this.app.sockets = [];
  }
}
