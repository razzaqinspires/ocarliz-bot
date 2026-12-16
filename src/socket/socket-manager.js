import makeWASocket, { useMultiFileAuthState, DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { ProtectedEventBus } from '../core/event-bus.js';
import { MessageHandler } from '../events/message-handler.js';
import { GroupEventHandler } from '../events/group-handler.js';

export class SocketManager {
  constructor(app) {
    this.app = app;
    this.sockets = new Map();
    this.reconnectTimers = new Map();
    this.pairPrompts = new Map();
    this.messageHandler = new MessageHandler(app);
    this.groupHandler = new GroupEventHandler(app);
    this.events = new ProtectedEventBus({ logger: app.logger });
    this.stopping = false;
  }

  async #askPairingNumber(sessionId) {
    // Non-interactive deployments (Railway/CircleCI/Vercel) must provide PAIRING_NUMBER via ENV.
    const configured = String(this.app.config.pairingNumber || '').replace(/\\D/g, '');
    if (configured) return configured;
    if (this.app.config.deployment?.isVercel || !input.isTTY || !output.isTTY) {
      this.app.logger.error({ sessionId }, 'PAIRING_NUMBER is required when running without an interactive terminal');
      return '';
    }

    const rl = createInterface({ input, output });
    try {
      while (true) {
        const answer = (await rl.question(`[${sessionId}] Masukkan nomor WhatsApp untuk pairing (format internasional, contoh 6281234567890): `)).trim();
        const number = answer.replace(/\\D/g, '');
        if (/^\\d{8,15}$/.test(number)) return number;
        output.write('Nomor tidak valid. Masukkan 8–15 digit termasuk kode negara (contoh 62...).\\n');
      }
    } finally {
      rl.close();
    }
  }

  async startAll() {
    // Sequential startup lets each unregistered session request its number in a local terminal.
    for (const sessionId of this.app.config.sessionIds) await this.startSession(sessionId);
    return this;
  }

  async startSession(sessionId) {
    const sessionDir = path.join(this.app.config.authDir, sessionId);
    await fs.mkdir(sessionDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    const socketLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL || 'silent' });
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
          // Use ENV in deployment or the number entered in the local terminal.
          const code = await sock.requestPairingCode(number);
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
      if (lid && pn) await db.set(lid, { lid, pn, observedAt: Date.now(), source: 'lid-mapping.update' });
    }
  }

  #contactsUpdate(contacts = []) {
    // Names can be cached for display. This does not import phone numbers into the friend directory.
    const users = this.app.databases.get('users');
    for (const contact of contacts) {
      const id = contact.id || contact.phoneNumber || contact.lid;
      if (!id) continue;
      const current = users.get(id);
      if (current && contact.name) {
        current.name = contact.name;
        void users.set(id, current).catch(error => this.app.logger.warn({ err: error }, 'Contact display name update failed'));
      }
    }
  }

  async #connectionUpdate(sessionId, sock, update) {
    const { connection, lastDisconnect } = update;
    if (connection === 'open') {
      this.app.logger.info({ sessionId, user: sock.user?.id, name: sock.user?.name }, 'WhatsApp connected');
      this.app.sockets = [...this.sockets.values()];
      return;
    }
    if (connection !== 'close') return;
    const statusCode = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.statusCode;
    this.app.logger.warn({ sessionId, statusCode, err: lastDisconnect?.error?.message }, 'WhatsApp socket closed');
    this.sockets.delete(sessionId);
    this.app.sockets = [...this.sockets.values()];
    if (this.stopping || statusCode === DisconnectReason.loggedOut) {
      this.app.logger.warn({ sessionId }, 'Session logged out; manual re-pair is required');
      return;
    }
    if (this.reconnectTimers.has(sessionId)) return;
    const timer = setTimeout(() => {
      this.reconnectTimers.delete(sessionId);
      this.startSession(sessionId).catch(error => this.app.logger.error({ sessionId, err: error }, 'Reconnect failed'));
    }, 5000);
    timer.unref?.();
    this.reconnectTimers.set(sessionId, timer);
  }

  async close() {
    this.stopping = true;
    for (const timer of this.reconnectTimers.values()) clearTimeout(timer);
    this.reconnectTimers.clear();
    for (const sock of this.sockets.values()) {
      try { sock.end(new Error('Ocarliz BOT shutdown')); } catch { /* socket may already be closed */ }
    }
    this.sockets.clear();
    this.app.sockets = [];
  }
}
