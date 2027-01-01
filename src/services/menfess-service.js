import { randomBytes } from 'node:crypto';
import { isPnJid, normalizeJid } from '../utils/jid.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DAILY_SEND_LIMIT = 5;
const SESSION_MESSAGE_LIMIT = 30;
const SESSION_ID_PATTERN = /^MF-[A-F0-9]{8}$/;

function makeSessionId() {
  return 'MF-' + randomBytes(4).toString('hex').toUpperCase();
}

function cleanActor(value) {
  const jid = normalizeJid(String(value || '').trim());
  return isPnJid(jid) ? jid : null;
}

export function parseMenfessRecipient(value) {
  const input = String(value || '').trim();
  if (input.includes('@')) {
    const jid = normalizeJid(input);
    return isPnJid(jid) ? jid : null;
  }
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  return /^\d{9,15}$/.test(digits) ? digits + '@s.whatsapp.net' : null;
}

export class MenfessService {
  constructor(databases, logger = null) {
    this.sessions = databases.get('menfess-sessions');
    this.preferences = databases.get('menfess-preferences');
    this.logger = logger;
  }

  async pruneExpired(now = Date.now()) {
    for (const [id, session] of this.sessions.entries()) {
      if (!session) {
        await this.sessions.delete(id);
        continue;
      }
      if (session.status === 'active' && Number(session.expiresAt) <= now) {
        await this.sessions.set(id, { ...session, status: 'expired', expiredAt: now, updatedAt: now });
      } else if (session.status !== 'active' && now - Number(session.updatedAt || session.createdAt || 0) > 30 * 24 * 60 * 60 * 1000) {
        await this.sessions.delete(id);
      }
    }
  }

  async createSession(sender, recipient) {
    const senderId = cleanActor(sender);
    const recipientId = parseMenfessRecipient(recipient);
    if (!senderId) throw new Error('Identitas nomor WhatsApp pengirim tidak tersedia. Coba kembali setelah sinkronisasi PN.');
    if (!recipientId) throw new Error('Nomor tujuan tidak valid. Gunakan nomor WhatsApp 9–15 digit.');
    if (senderId === recipientId) throw new Error('Anda tidak dapat mengirim confess kepada akun sendiri.');

    const now = Date.now();
    await this.pruneExpired(now);
    const recipientPreferences = this.preferences.get(recipientId, { optOut: false });
    if (recipientPreferences.optOut === true) throw new Error('Penerima menonaktifkan penerimaan Menfess. Pesan tidak dikirim.');
    const records = this.sessions.values();
    const dailySent = records.filter(item => item?.senderId === senderId && Number(item.createdAt) >= now - 24 * 60 * 60 * 1000).length;
    if (dailySent >= DAILY_SEND_LIMIT) throw new Error('Batas pengiriman tercapai: maksimal 5 sesi baru dalam 24 jam.');
    const activeToRecipient = records.filter(item =>
      item?.recipientId === recipientId && item.status === 'active' && Number(item.expiresAt) > now
    ).length;
    if (activeToRecipient >= 10) throw new Error('Penerima memiliki terlalu banyak sesi aktif. Coba lagi nanti.');
    const receivedToday = records.filter(item => item?.recipientId === recipientId && Number(item.createdAt) >= now - 24 * 60 * 60 * 1000).length;
    if (receivedToday >= 10) throw new Error('Batas penerimaan Menfess untuk nomor tujuan tercapai hari ini.');

    let id = makeSessionId();
    for (let attempt = 0; this.sessions.has(id) && attempt < 5; attempt++) id = makeSessionId();
    if (this.sessions.has(id)) throw new Error('Tidak dapat membuat ID sesi unik. Coba kembali.');

    const session = {
      id,
      senderId,
      recipientId,
      status: 'active',
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + SESSION_TTL_MS
    };
    await this.sessions.set(id, session);
    return session;
  }

  getSession(id) {
    const normalized = String(id || '').trim().toUpperCase();
    if (!SESSION_ID_PATTERN.test(normalized)) return null;
    return this.sessions.get(normalized, null);
  }

  async recordDelivery(id, actor) {
    const session = this.getSession(id);
    const actorId = cleanActor(actor);
    if (!session || session.status !== 'active') {
      throw new Error('Sesi Menfess tidak ditemukan atau sudah kedaluwarsa.');
    }
    if (Number(session.expiresAt) <= Date.now()) {
      await this.sessions.set(session.id, { ...session, status: 'expired', expiredAt: Date.now(), updatedAt: Date.now() });
      throw new Error('Sesi Menfess tidak ditemukan atau sudah kedaluwarsa.');
    }
    if (![session.senderId, session.recipientId].includes(actorId)) {
      throw new Error('Akun ini bukan peserta sesi Menfess tersebut.');
    }
    if (Number(session.messageCount || 0) >= SESSION_MESSAGE_LIMIT) {
      throw new Error('Batas percakapan sesi tercapai. Buat sesi baru untuk melanjutkan.');
    }
    const next = {
      ...session,
      messageCount: Number(session.messageCount || 0) + 1,
      lastActor: actorId === session.senderId ? 'sender' : 'recipient',
      updatedAt: Date.now()
    };
    await this.sessions.set(session.id, next);
    return next;
  }

  async closeSession(id, actor) {
    const session = this.getSession(id);
    const actorId = cleanActor(actor);
    if (!session || session.status !== 'active') throw new Error('Sesi aktif tidak ditemukan.');
    if (Number(session.expiresAt) <= Date.now()) {
      await this.sessions.set(session.id, { ...session, status: 'expired', expiredAt: Date.now(), updatedAt: Date.now() });
      throw new Error('Sesi sudah kedaluwarsa.');
    }
    if (![session.senderId, session.recipientId].includes(actorId)) {
      throw new Error('Hanya peserta sesi yang dapat menutup percakapan.');
    }
    const next = { ...session, status: 'closed', closedAt: Date.now(), updatedAt: Date.now() };
    await this.sessions.set(session.id, next);
    return next;
  }

  getPreferences(userId) {
    const actorId = cleanActor(userId);
    if (!actorId) throw new Error('Identitas PN WhatsApp tidak tersedia.');
    return this.preferences.get(actorId, { optOut: false });
  }

  async setOptOut(userId, enabled) {
    const actorId = cleanActor(userId);
    if (!actorId) throw new Error('Identitas PN WhatsApp tidak tersedia.');
    const current = this.getPreferences(actorId);
    const next = { ...current, optOut: Boolean(enabled), updatedAt: Date.now() };
    await this.preferences.set(actorId, next);
    return next;
  }

  listForUser(actor, limit = 10) {
    const actorId = cleanActor(actor);
    if (!actorId) return [];
    return this.sessions.values()
      .filter(session => session && (session.senderId === actorId || session.recipientId === actorId))
      .sort((a, b) => Number(b.updatedAt || b.createdAt) - Number(a.updatedAt || a.createdAt))
      .slice(0, Math.max(1, Math.min(20, Number(limit) || 10)))
      .map(session => ({
        id: session.id,
        status: session.status,
        role: session.senderId === actorId ? 'sender' : 'recipient',
        messageCount: Number(session.messageCount || 0),
        expiresAt: Number(session.expiresAt || 0),
        createdAt: Number(session.createdAt || 0)
      }));
  }

  static get limits() {
    return Object.freeze({
      dailySessions: DAILY_SEND_LIMIT,
      sessionLifetimeMs: SESSION_TTL_MS,
      messagesPerSession: SESSION_MESSAGE_LIMIT
    });
  }
}
