import { MetricsCache } from '../core/cache.js';
import { isGroupJid, safeMentionJid, resolveParticipantIdentity } from '../utils/jid.js';

export class GroupService {
  constructor({ databases, logger, config }) {
    this.databases = databases; this.logger = logger; this.config = config;
    this.cache = new MetricsCache();
  }
  get(chatId) {
    return this.cache.get(chatId) || this.databases.get('group-metadata').get(chatId);
  }
  async ensure(sock, chatId) {
    if (!isGroupJid(chatId)) return null;
    const cached = this.get(chatId);
    if (cached) return cached;
    // Metadata is fetched once per group, then maintained by group update events.
    const metadata = await sock.groupMetadata(chatId);
    const record = {
      id: chatId,
      subject: metadata.subject || 'WhatsApp Group',
      desc: metadata.desc || '',
      owner: metadata.owner || null,
      participants: (metadata.participants || []).map(p => ({ id: p.id || p.lid || p.phoneNumber, phoneNumber: p.phoneNumber || (String(p.id || '').endsWith('@s.whatsapp.net') ? p.id : null), lid: p.lid || (String(p.id || '').endsWith('@lid') ? p.id : null), admin: p.admin || null })).filter(p => p.id),
      antiLink: false,
      antiBadWord: false,
      antiSpam: true,
      welcome: this.config.welcomeDefault,
      botMuted: this.config.defaultGroupMuted,
      nextDropAt: Date.now() + (6 + Math.floor(Math.random() * 12)) * 60 * 60 * 1000,
      activeDrop: null,
      initializedAt: Date.now(),
      metadataFetchedAt: Date.now()
    };
    await this.save(record);
    return record;
  }
  async save(record) {
    this.cache.set(record.id, record);
    await this.databases.get('group-metadata').set(record.id, record);
    return record;
  }
  async updateParticipants(chatId, action, participants = []) {
    const record = this.get(chatId);
    if (!record) return null;
    const list = new Map((record.participants || []).map(p => [p.id, p]));
    for (const raw of participants) {
      const identity = resolveParticipantIdentity(raw);
      const source = typeof raw === 'string' ? { id: raw } : (raw || {});
      const participant = {
        id: identity.jid || source.id || source.lid || source.phoneNumber,
        phoneNumber: identity.pn,
        lid: identity.lid,
        admin: source.admin || null
      };
      if (!participant.id) continue;
      if (action === 'add' || action === 'modify') list.set(participant.id, { ...list.get(participant.id), ...participant });
      if (action === 'remove' || action === 'leave') list.delete(participant.id);
    }
    record.participants = [...list.values()];
    record.lastParticipantUpdateAt = Date.now();
    await this.save(record);
    return record;
  }
  isAdmin(record, userId) {
    const participant = (record?.participants || []).find(p => p.id === userId || p.phoneNumber === userId || p.lid === userId);
    return Boolean(participant?.admin);
  }
  participantJids(record) {
    return (record?.participants || []).map(p => safeMentionJid(p.id)).filter(Boolean);
  }
  stats() { return this.cache.stats(); }
}
