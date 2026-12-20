import { isLidJid, isPnJid, jidNumber, normalizeJid, resolveParticipantIdentity } from '../utils/jid.js';

function normalizePhoneJid(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  const normalized = normalizeJid(input);
  if (isPnJid(normalized)) return normalized;
  // Values carrying a JID suffix (@lid, @g.us, etc.) are never phone numbers.
  if (input.includes('@')) return null;
  const digits = input.replace(/\D/g, '');
  return /^\d{7,15}$/.test(digits) ? digits + '@s.whatsapp.net' : null;
}

function identityOf(value = {}) {
  const input = typeof value === 'string' ? { id: value } : { ...(value || {}) };
  const pn = normalizePhoneJid(input.participantPn || input.phoneNumber || input.pn || input.senderPn || input.phoneJid || input.phone || '');
  if (pn) input.phoneNumber = pn;
  const directValue = input.id || input.jid || input.senderId || '';
  const direct = normalizePhoneJid(directValue);
  if (direct && !input.phoneNumber) input.phoneNumber = direct;
  if (directValue && !input.id) input.id = normalizeJid(directValue);
  const lid = input.lid || input.senderLid || input.participant || (isLidJid(input.id) ? input.id : null);
  if (lid) input.lid = normalizeJid(lid);
  return resolveParticipantIdentity(input);
}

function cleanName(value) {
  const name = String(value || '').trim();
  return name && !['pengguna', 'user', 'unknown'].includes(name.toLowerCase()) ? name.slice(0, 80) : null;
}

function unique(values) {
  return [...new Set(values.filter(Boolean).map(String))];
}

export class ContactService {
  constructor({ databases, logger }) {
    this.databases = databases;
    this.logger = logger;
    this.pending = Promise.resolve();
  }

  #serialize(task) {
    const result = this.pending.then(task);
    this.pending = result.catch(error => this.logger?.error?.({ err: error }, 'Contact directory operation failed'));
    return result;
  }

  #contacts() { return this.databases.get('contacts'); }
  #index() { return this.databases.get('contact-index'); }

  #resolveIdentity(value) {
    let identity = identityOf(value);
    const mappings = this.databases.get('jid-mappings');
    if (identity.lid && !identity.pn) {
      const mapping = mappings.get(identity.lid);
      const pn = normalizePhoneJid(mapping?.pn || mapping?.phoneNumber || '');
      if (pn) identity = resolveParticipantIdentity({ id: identity.lid, lid: identity.lid, phoneNumber: pn });
    }

    const reverse = identity.pn ? mappings.get('pn:' + identity.pn) : null;
    const mappedLids = (reverse?.lids || []).filter(isLidJid);
    const aliases = unique([...(identity.aliases || []), ...mappedLids, identity.lid]);
    return {
      ...identity,
      lid: identity.lid || mappedLids[0] || null,
      aliases
    };
  }

  #keys(identity) {
    return unique([
      identity.pn ? 'pn:' + jidNumber(identity.pn) : null,
      identity.lid ? 'lid:' + identity.lid : null,
      ...(identity.aliases || []).filter(isLidJid).map(lid => 'lid:' + lid),
      identity.jid ? 'jid:' + normalizeJid(identity.jid) : null,
      ...(identity.aliases || []).map(alias => 'jid:' + normalizeJid(alias))
    ]);
  }

  #aliases(record) {
    return unique([
      record.jid,
      record.phoneJid,
      record.lid,
      ...(record.aliases || []),
      record.phone ? record.phone + '@s.whatsapp.net' : null
    ].map(value => value ? normalizeJid(value) : null));
  }

  async rebuildIndex() {
    return this.#serialize(async () => {
      const contacts = this.#contacts();
      const legacyEntries = contacts.entries();
      for (const [, record] of legacyEntries) {
        if (!record || typeof record !== 'object' || record.kind === 'index') continue;
        const identity = this.#resolveIdentity(record);
        if (identity.pn || identity.lid) {
          await this.#saveIdentity(identity, { name: record.name, source: 'migration' });
        }
      }

      const index = this.#index();
      let written = 0;
      for (const [key, record] of contacts.entries()) {
        if (!record || typeof record !== 'object' || record.kind === 'index') continue;
        for (const alias of this.#aliases(record)) {
          const aliasKey = 'jid:' + alias;
          if (index.get(aliasKey) !== key) {
            await index.set(aliasKey, key);
            written++;
          }
        }
        const phone = record.phone || jidNumber(record.phoneJid);
        if (phone && index.get('phone:' + String(phone)) !== key) {
          await index.set('phone:' + String(phone), key);
          written++;
        }
      }
      this.logger?.info?.({ entries: written, contacts: contacts.size }, 'Contact identity index rebuilt');
      return { contacts: contacts.size, aliases: written };
    });
  }

  #findKeys(identity) {
    const candidates = this.#keys(identity);
    const matches = new Set();
    const index = this.#index();
    const contacts = this.#contacts();
    for (const alias of [identity.pn, identity.lid, identity.jid, ...(identity.aliases || [])].filter(Boolean)) {
      const key = index.get('jid:' + normalizeJid(alias));
      if (key && contacts.has(key)) matches.add(key);
      if (contacts.has(alias)) matches.add(alias); // legacy keys from earlier opt-in versions
    }
    if (identity.pn) {
      const key = index.get('phone:' + jidNumber(identity.pn));
      if (key && contacts.has(key)) matches.add(key);
    }
    for (const key of candidates) if (contacts.has(key)) matches.add(key);
    return [...matches];
  }

  async #saveIdentity(identity, { name, source = 'unknown', groupId = null } = {}) {
    if (!identity.pn && !identity.lid) return null;
    const contacts = this.#contacts();
    const index = this.#index();
    const matches = this.#findKeys(identity);
    const key = this.#keys(identity)[0];
    if (!key) return null;

    const existing = matches.map(oldKey => ({ key: oldKey, value: contacts.get(oldKey) })).filter(item => item.value);
    const now = Date.now();
    const merged = existing.reduce((record, item) => {
      const previous = item.value;
      return {
        ...record,
        ...previous,
        groups: unique([...(record.groups || []), ...(previous.groups || [])]),
        aliases: unique([...(record.aliases || []), ...(previous.aliases || []), previous.jid, previous.phoneJid, previous.lid]),
        sources: {
          ...record.sources,
          ...previous.sources,
          privateChat: Boolean(record.sources?.privateChat || previous.sources?.privateChat),
          addressBook: Boolean(record.sources?.addressBook || previous.sources?.addressBook)
        },
        optIn: Boolean(record.optIn || previous.optIn),
        optInAt: record.optInAt || previous.optInAt || null,
        optOutAt: record.optOutAt || previous.optOutAt || null,
        firstSeenAt: Math.min(record.firstSeenAt || now, previous.firstSeenAt || now)
      };
    }, { groups: [], aliases: [], sources: {}, optIn: false, firstSeenAt: now });

    const previousGroups = merged.groups || [];
    const groups = source === 'group' && groupId
      ? unique([...previousGroups, groupId])
      : previousGroups;
    const sources = {
      ...(merged.sources || {}),
      privateChat: Boolean(merged.sources?.privateChat || source === 'private'),
      addressBook: Boolean(merged.sources?.addressBook || source === 'addressbook')
    };
    const aliases = unique([
      ...(merged.aliases || []),
      ...matches.flatMap(oldKey => {
        const record = contacts.get(oldKey);
        return record ? this.#aliases(record) : [];
      }),
      identity.jid,
      identity.pn,
      identity.lid,
      ...(identity.aliases || [])
    ]);
    const resolvedName = cleanName(name) || cleanName(merged.name) || null;
    const record = {
      jid: identity.pn || identity.lid || merged.jid,
      phoneJid: identity.pn || merged.phoneJid || null,
      phone: jidNumber(identity.pn) || merged.phone || null,
      lid: identity.lid || merged.lid || null,
      name: resolvedName,
      aliases,
      groups,
      sources,
      optIn: Boolean(merged.optIn),
      optInAt: merged.optInAt || null,
      optOutAt: merged.optOutAt || null,
      firstSeenAt: merged.firstSeenAt || now,
      lastSeenAt: now,
      lastSource: source,
      updatedAt: now
    };

    const previous = existing.find(item => item.key === key)?.value || (existing.length === 1 ? existing[0].value : null);
    const materialChanged = !previous
      || previous.jid !== record.jid
      || previous.phoneJid !== record.phoneJid
      || previous.phone !== record.phone
      || previous.lid !== record.lid
      || previous.name !== record.name
      || JSON.stringify(previous.groups || []) !== JSON.stringify(record.groups || [])
      || JSON.stringify(previous.aliases || []) !== JSON.stringify(record.aliases || [])
      || Boolean(previous.optIn) !== record.optIn
      || Boolean(previous.sources?.privateChat) !== record.sources.privateChat
      || Boolean(previous.sources?.addressBook) !== record.sources.addressBook;
    const refreshDue = !previous || now - Number(previous.lastSeenAt || 0) >= 6 * 60 * 60 * 1000;
    if (matches.length === 1 && matches[0] === key && !materialChanged && !refreshDue) return previous;

    for (const oldKey of matches) {
      if (oldKey !== key) await contacts.delete(oldKey);
    }
    await contacts.set(key, record);
    for (const alias of aliases) {
      const aliasKey = 'jid:' + normalizeJid(alias);
      if (index.get(aliasKey) !== key) await index.set(aliasKey, key);
    }
    if (record.phone && index.get('phone:' + record.phone) !== key) {
      await index.set('phone:' + record.phone, key);
    }
    return record;
  }

  upsert(value, options = {}) {
    return this.#serialize(async () => this.#saveIdentity(this.#resolveIdentity(value), options));
  }

  async syncGroupSnapshot(groupId, participants = []) {
    const synced = [];
    for (const participant of participants) {
      const record = await this.upsert(participant, {
        name: participant?.notify || participant?.pushName || participant?.name,
        source: 'group',
        groupId
      });
      if (record) synced.push(record);
    }
    return synced.length;
  }

  async addGroupMember(groupId, participant) {
    return this.upsert(participant, {
      name: participant?.notify || participant?.pushName || participant?.name,
      source: 'group',
      groupId
    });
  }

  removeGroupMember(groupId, value) {
    return this.#serialize(async () => {
      const identity = this.#resolveIdentity(value);
      const contacts = this.#contacts();
      const index = this.#index();
      const matches = this.#findKeys(identity);
      let removed = false;
      for (const key of matches) {
        const record = contacts.get(key);
        if (!record) continue;
        const groups = (record.groups || []).filter(id => id !== groupId);
        if (!groups.length && !record.sources?.privateChat && !record.sources?.addressBook) {
          await contacts.delete(key);
          for (const alias of this.#aliases(record)) await index.delete('jid:' + alias);
          if (record.phone) await index.delete('phone:' + record.phone);
          removed = true;
          continue;
        }
        await contacts.set(key, { ...record, groups, updatedAt: Date.now(), lastSource: 'group-remove' });
        removed = true;
      }
      return removed;
    });
  }

  setDiscoverable(value, enabled, name = null) {
    return this.#serialize(async () => {
      const identity = this.#resolveIdentity(value);
      const matches = this.#findKeys(identity);
      const key = matches[0] || this.#keys(identity)[0];
      if (!key) return null;
      const contacts = this.#contacts();
      const previous = contacts.get(key) || await this.#saveIdentity(identity, { name, source: 'private' });
      if (!previous) return null;
      const wasOptedIn = Boolean(previous.optIn);
      const record = {
        ...previous,
        name: cleanName(name) || previous.name,
        sources: { ...(previous.sources || {}), privateChat: true },
        optIn: Boolean(enabled),
        optInAt: enabled ? (wasOptedIn ? (previous.optInAt || Date.now()) : Date.now()) : previous.optInAt || null,
        optOutAt: enabled ? null : Date.now(),
        updatedAt: Date.now()
      };
      await contacts.set(key, record);
      for (const alias of this.#aliases(record)) await this.#index().set('jid:' + normalizeJid(alias), key);
      if (record.phone) await this.#index().set('phone:' + record.phone, key);
      return record;
    });
  }

  get(value) {
    const identity = this.#resolveIdentity(value);
    const keys = this.#findKeys(identity);
    return keys.length ? this.#contacts().get(keys[0]) : null;
  }

  findDiscoverable(query = '', { exclude = null, limit = 5 } = {}) {
    const needle = String(query || '').trim().toLowerCase();
    const excludedIdentity = exclude ? this.#resolveIdentity(exclude) : {};
    const excluded = new Set([excludedIdentity.pn, excludedIdentity.lid, excludedIdentity.jid].filter(Boolean).map(normalizeJid));
    const candidates = this.#contacts().values().filter(record => {
      if (!record || typeof record !== 'object' || record.kind === 'index' || !record.optIn || !record.phone) return false;
      if (this.#aliases(record).some(alias => excluded.has(alias))) return false;
      if (!needle) return true;
      const digits = needle.replace(/\D/g, '');
      return String(record.name || '').toLowerCase().includes(needle)
        || (digits.length >= 4 && String(record.phone).includes(digits));
    });
    return candidates.slice(0, Math.max(1, limit));
  }

  stats() {
    const records = this.#contacts().values().filter(record => record && typeof record === 'object' && record.kind !== 'index');
    return {
      total: records.length,
      groupMembers: records.filter(record => (record.groups || []).length > 0).length,
      privateContacts: records.filter(record => record.sources?.privateChat).length,
      discoverable: records.filter(record => record.optIn && record.phone).length
    };
  }
}
