import { formatDuration } from '../utils/text.js';

const INVITE_RE = /https?:\/\/(?:chat\.whatsapp\.com|wa\.me\/channel)\/[\w-]+/i;
const DEFAULT_BAD_WORDS = ['anjing', 'bangsat', 'kontol', 'memek', 'bajingan'];

export class ModerationService {
  constructor({ databases, users, logger }) { this.databases = databases; this.users = users; this.logger = logger; this.privateWindows = new Map(); this.groupWindows = new Map(); }
  #window(map, key) {
    const now = Date.now();
    const entry = map.get(key) || { times: [], lastWarningAt: 0 };
    entry.times = entry.times.filter(time => now - time <= 5000);
    entry.times.push(now);
    map.set(key, entry);
    return { entry, count: entry.times.length };
  }
  async checkPrivateSpam(userId, text, notify, prefixes = ['.']) {
    const activePrefixes = [...prefixes].sort((a, b) => b.length - a.length);
    const typedPrefix = activePrefixes.find(value => text.startsWith(value));
    const commandName = typedPrefix ? text.slice(typedPrefix.length).trim().split(/\s+/)[0]?.toLowerCase() : '';
    if (!text || commandName === 'status') return { blocked: false };
    const { entry, count } = this.#window(this.privateWindows, userId);
    if (count < 5) return { blocked: false };
    if (Date.now() - entry.lastWarningAt < 8000) return { blocked: true, silent: true };
    entry.lastWarningAt = Date.now();
    const moderation = this.databases.get('moderation');
    const record = moderation.get(`private:${userId}`, { warnings: 0, bannedUntil: 0 });
    if (record.bannedUntil && record.bannedUntil <= Date.now()) { record.warnings = 0; record.bannedUntil = 0; }
    record.warnings++;
    record.lastWarningAt = Date.now();
    const user = await this.users.ensure(userId);
    user.warnings = record.warnings;
    if (record.warnings >= 5) {
      record.bannedUntil = Date.now() + 24 * 60 * 60 * 1000;
      user.warnings = 5;
      user.bannedUntil = record.bannedUntil;
      await this.databases.get('users').set(userId, user);
      await moderation.set(`private:${userId}`, record);
      await notify('Akses bot dibatasi selama 24 jam karena lima kejadian spam. Gunakan salah satu prefix bot diikuti status untuk melihat sisa waktu pembatasan.');
      return { blocked: true, banned: true };
    }
    await this.databases.get('users').set(userId, user);
    await moderation.set(`private:${userId}`, record);
    await notify(`Peringatan anti-spam ${record.warnings}/5. Pola pesan terlalu rapat terdeteksi (${count} pesan dalam 5 detik).`);
    return { blocked: true, warned: true };
  }
  async checkGroupCommandSpam(chatId, userId, notify) {
    const { entry, count } = this.#window(this.groupWindows, `${chatId}:${userId}`);
    if (count < 5) return { blocked: false };
    if (Date.now() - entry.lastWarningAt < 8000) return { blocked: true, silent: true };
    entry.lastWarningAt = Date.now();
    await notify('Anti-spam grup: perintah terlalu rapat. Perlambat pengiriman perintah.');
    return { blocked: true, warned: true };
  }
  async #warnGroup(chatId, userId, reason, sock, message, notify) {
    const db = this.databases.get('moderation');
    const key = `group:${chatId}:${userId}`;
    const record = db.get(key, { warnings: 0, reasons: [] });
    record.warnings++;
    record.reasons.push({ reason, at: Date.now() });
    record.reasons = record.reasons.slice(-10);
    await db.set(key, record);
    await notify(`Peringatan ${record.warnings}/5: ${reason}.`);
    if (record.warnings >= 5) {
      try {
        await sock.groupParticipantsUpdate(chatId, [userId], 'remove');
        await notify('Batas lima pelanggaran tercapai. Anggota dikeluarkan dari grup.');
      } catch (error) {
        this.logger.warn({ chatId, userId, err: error }, 'Failed to remove warned participant; bot may lack admin rights');
        await notify('Batas pelanggaran tercapai, tetapi bot tidak memiliki hak admin untuk mengeluarkan anggota.');
      }
    }
  }
  async moderateGroupMessage({ sock, message, serialized, group, notify }) {
    const userId = serialized.senderId;
    const text = serialized.text;
    if (!group || !userId || serialized.isFromMe) return false;
    if (group.antiLink && INVITE_RE.test(text)) {
      await sock.sendMessage(serialized.chatId, { delete: message.key }).catch(() => {});
      await this.#warnGroup(serialized.chatId, userId, 'Tautan undangan grup lain', sock, message, notify);
      return true;
    }
    if (group.antiBadWord) {
      const custom = Array.isArray(group.badWords) ? group.badWords : DEFAULT_BAD_WORDS;
      const normalized = text.toLowerCase();
      if (custom.some(word => word && new RegExp(`(^|\\W)${word.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}($|\\W)`, 'i').test(normalized))) {
        await sock.sendMessage(serialized.chatId, { delete: message.key }).catch(() => {});
        await this.#warnGroup(serialized.chatId, userId, 'Kata kasar terdeteksi', sock, message, notify);
        return true;
      }
    }
    return false;
  }
  getPrivateBan(userId) {
    const record = this.databases.get('moderation').get(`private:${userId}`);
    return record?.bannedUntil > Date.now() ? { ...record, remaining: formatDuration(record.bannedUntil - Date.now()) } : null;
  }
}
