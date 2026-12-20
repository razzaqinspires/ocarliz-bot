import { MetricsCache } from '../core/cache.js';
import { isGroupJid, safeMentionJid, resolveParticipantIdentity } from '../utils/jid.js';

export class GroupService {
  constructor({ databases, logger, config, contacts = null }) {
    this.databases = databases; this.logger = logger; this.config = config; this.contacts = contacts;
    this.cache = new MetricsCache();
    this.initializing = new Map();
  }
  get(chatId) {
    return this.cache.get(chatId) || this.databases.get('group-metadata').get(chatId);
  }
  async ensure(sock, chatId) {
    if (!isGroupJid(chatId)) return null;
    const active = this.initializing.get(chatId);
    if (active) return active;

    const task = (async () => {
      let record = this.get(chatId);
      // Migrate each saved group with one full snapshot. After this marker,
      // additions/removals are maintained from group-participants.update only.
      if (record?.contactSyncVersion >= 1) {
        const participantCount = Array.isArray(record.participants) ? record.participants.length : 0;
        if (record.participantCount !== participantCount) {
          record.participantCount = participantCount;
          record.participantCountUpdatedAt = Date.now();
          await this.save(record);
        }
        return record;
      }

      let metadata = null;
      try {
        metadata = await sock.groupMetadata(chatId);
      } catch (error) {
        if (!record) throw error;
        this.logger?.warn?.({ chatId, err: error }, 'Initial group contact snapshot fetch failed; using cached metadata');
      }

      if (!record && !metadata) return null;
      if (!record) {
        record = {
          id: chatId,
          subject: metadata.subject || 'WhatsApp Group',
          desc: metadata.desc || '',
          owner: metadata.owner || null,
          participants: [],
          antiLink: false,
          antiBadWord: false,
          antiSpam: true,
          welcome: this.config.welcomeDefault,
          botMuted: this.config.defaultGroupMuted,
          nextDropAt: Date.now() + (6 + Math.floor(Math.random() * 12)) * 60 * 60 * 1000,
          activeDrop: null,
          initializedAt: Date.now()
        };
      }

      if (metadata) {
        record.subject = metadata.subject || record.subject || 'WhatsApp Group';
        record.desc = metadata.desc || record.desc || '';
        record.owner = metadata.owner || record.owner || null;
        record.participants = (metadata.participants || []).map(participant => this.#normalizeParticipant(participant)).filter(item => item.id);
        record.metadataFetchedAt = Date.now();
      } else {
        record.participants = (record.participants || []).map(participant => this.#normalizeParticipant(participant)).filter(item => item.id);
      }

      if (this.contacts) await this.contacts.syncGroupSnapshot(chatId, record.participants || []);
      record.contactSyncVersion = 1;
      record.contactsSyncedAt = Date.now();
      await this.save(record);
      return record;
    })();

    this.initializing.set(chatId, task);
    try { return await task; }
    finally { this.initializing.delete(chatId); }
  }

  #normalizeParticipant(raw = {}) {
    const source = typeof raw === 'string' ? { id: raw } : (raw || {});
    const identity = resolveParticipantIdentity(source);
    return {
      id: identity.pn || identity.lid || identity.jid,
      phoneNumber: identity.pn,
      lid: identity.lid,
      admin: source.admin || null,
      name: source.notify || source.pushName || source.name || null
    };
  }

  async save(record) {
    record.participants = Array.isArray(record.participants) ? record.participants : [];
    record.participantCount = record.participants.length;
    record.participantCountUpdatedAt = Date.now();
    this.cache.set(record.id, record);
    await this.databases.get('group-metadata').set(record.id, record);
    return record;
  }
  #identityAliases(value) {
    const identity = resolveParticipantIdentity(value);
    const aliases = new Set([identity.pn, identity.lid, identity.jid, identity.alternate].filter(Boolean));
    const mappings = this.databases.get('jid-mappings');
    if (identity.lid) {
      const mapped = mappings.get(identity.lid);
      if (mapped?.pn) aliases.add(mapped.pn);
    }
    if (identity.pn) {
      const reverse = mappings.get('pn:' + identity.pn);
      for (const lid of reverse?.lids || []) aliases.add(lid);
    }
    return aliases;
  }

  async updateParticipants(chatId, action, participants = []) {
    const record = this.get(chatId);
    if (!record) return null;
    const current = [...(record.participants || [])];
    for (const raw of participants) {
      const participant = this.#normalizeParticipant(raw);
      const identity = resolveParticipantIdentity(raw);
      if (!participant.id) continue;
      const aliases = this.#identityAliases(raw);
      const matches = current.filter(item =>
        [item.id, item.phoneNumber, item.lid].filter(Boolean).some(alias => aliases.has(alias))
      );
      if (['add', 'modify', 'promote', 'demote'].includes(action)) {
        const merged = matches.reduce((result, item) => ({ ...result, ...item }), {});
        const admin = action === 'promote' ? (participant.admin || 'admin')
          : action === 'demote' ? null
          : participant.admin || merged.admin || null;
        const next = { ...merged, ...participant, admin, adminUpdatedAt: ['promote', 'demote'].includes(action) ? Date.now() : merged.adminUpdatedAt };
        for (const item of matches) current.splice(current.indexOf(item), 1);
        current.push(next);
        if (this.contacts && ['add', 'modify'].includes(action)) await this.contacts.addGroupMember(chatId, raw);
      } else if (action === 'remove' || action === 'leave') {
        for (const item of matches) current.splice(current.indexOf(item), 1);
        if (this.contacts) await this.contacts.removeGroupMember(chatId, raw);
      }
    }
    record.participants = current;
    record.lastParticipantUpdateAt = Date.now();
    await this.save(record);
    return record;
  }

  isAdmin(record, ...userIds) {
    const identities = new Set(userIds.flatMap(value => value ? [...this.#identityAliases(value)] : []));
    return (record?.participants || []).some(participant =>
      Boolean(participant.admin)
      && [participant.id, participant.phoneNumber, participant.lid].filter(Boolean).some(alias => identities.has(alias))
    );
  }

  participantJids(record) {
    return (record?.participants || []).map(p => safeMentionJid(p.id)).filter(Boolean);
  }
  stats() { return this.cache.stats(); }
}
