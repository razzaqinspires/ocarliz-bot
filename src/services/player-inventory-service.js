import { ITEM_DROP_ITEMS } from './item-drop-catalog.js';

const SLOTS = ['weapon', 'armor', 'accessory', 'core', 'relic'];
const STAT_KEYS = ['xpPct', 'coinsPct', 'pointsPct'];
const RARITY_ORDER = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
const HISTORY_LIMIT = 300;

function blankRecord(userId) {
  return {
    schemaVersion: 1,
    userId,
    items: {},
    equipped: Object.fromEntries(SLOTS.map(slot => [slot, null])),
    slotCooldowns: {},
    abilityCooldowns: {},
    activeEffects: [],
    recentClaimEvents: [],
    updatedAt: 0
  };
}

function normalizeRecord(userId, source = {}) {
  const record = {
    ...blankRecord(userId),
    ...source,
    userId,
    items: source.items && typeof source.items === 'object' ? structuredClone(source.items) : {},
    equipped: { ...blankRecord(userId).equipped, ...(source.equipped || {}) },
    slotCooldowns: { ...(source.slotCooldowns || {}) },
    abilityCooldowns: { ...(source.abilityCooldowns || {}) },
    activeEffects: Array.isArray(source.activeEffects) ? structuredClone(source.activeEffects) : [],
    recentClaimEvents: Array.isArray(source.recentClaimEvents) ? [...source.recentClaimEvents] : []
  };
  for (const slot of SLOTS) {
    if (typeof record.equipped[slot] !== 'string') record.equipped[slot] = null;
  }
  return record;
}

function percent(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(-60, Math.min(60, parsed)) : 0;
}

function mergeStats(target, values, sign = 1) {
  if (!values || typeof values !== 'object') return;
  for (const key of STAT_KEYS) target[key] += percent(values[key]) * sign;
}

function secondsLeft(timestamp, now) {
  return Math.max(0, Math.ceil((Number(timestamp || 0) - now) / 1000));
}

export class PlayerInventoryService {
  constructor({ databases, logger, now = () => Date.now() }) {
    this.database = databases.get('player-inventory');
    this.logger = logger;
    this.now = now;
    this.locks = new Map();
    this.catalog = ITEM_DROP_ITEMS;
    this.itemsById = new Map(ITEM_DROP_ITEMS.map(item => [item.id, item]));
  }

  #read(userId) {
    return normalizeRecord(userId, this.database.get(userId, null) || {});
  }

  async #mutate(userId, operation) {
    const key = String(userId || '');
    if (!key) throw new Error('Inventory requires a valid user ID.');
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(key, gate);
    await previous;
    try {
      const record = this.#read(key);
      const result = await operation(record);
      record.updatedAt = this.now();
      await this.database.set(key, record);
      return result;
    } finally {
      release();
      if (this.locks.get(key) === gate) this.locks.delete(key);
    }
  }

  async grantDrop({ userId, itemId, eventId }) {
    const item = this.itemsById.get(String(itemId || ''));
    if (!item) throw new Error('Drop item ID is not present in the active catalog.');
    const event = String(eventId || ('drop:' + item.id + ':' + userId));
    return this.#mutate(userId, record => {
      if (record.recentClaimEvents.includes(event)) {
        return { duplicate: true, item, quantity: Number(record.items[item.id]?.quantity || 0) };
      }
      const current = record.items[item.id] || {};
      const maxStack = item.stackable ? Math.max(1, Number(item.maxStack) || 99) : 1;
      const quantity = Math.min(maxStack, Math.max(0, Number(current.quantity) || 0) + 1);
      record.items[item.id] = {
        itemId: item.id,
        quantity,
        firstAcquiredAt: Number(current.firstAcquiredAt) || this.now(),
        lastAcquiredAt: this.now(),
        sourceEvents: [...(Array.isArray(current.sourceEvents) ? current.sourceEvents : []), event].slice(-25)
      };
      record.recentClaimEvents = [...record.recentClaimEvents, event].slice(-HISTORY_LIMIT);
      return { duplicate: false, capped: quantity === Number(current.quantity || 0), item, quantity };
    });
  }

  getInventory(userId) {
    const record = this.#read(String(userId));
    const equippedById = new Map(Object.entries(record.equipped).filter(([, itemId]) => itemId).map(([slot, itemId]) => [itemId, slot]));
    const items = Object.values(record.items).map(entry => {
      const item = this.itemsById.get(entry.itemId);
      if (!item || Number(entry.quantity) <= 0) return null;
      return {
        ...item,
        quantity: Number(entry.quantity) || 0,
        firstAcquiredAt: entry.firstAcquiredAt || 0,
        lastAcquiredAt: entry.lastAcquiredAt || 0,
        equippedSlot: equippedById.get(item.id) || null
      };
    }).filter(Boolean).sort((a, b) =>
      (RARITY_ORDER[b.rarity] ?? -1) - (RARITY_ORDER[a.rarity] ?? -1)
      || (b.lastAcquiredAt || 0) - (a.lastAcquiredAt || 0)
      || a.name.localeCompare(b.name)
    );
    const equipped = Object.fromEntries(SLOTS.map(slot => {
      const id = record.equipped[slot];
      return [slot, id ? this.itemsById.get(id) || null : null];
    }));
    const activeEffects = record.activeEffects.filter(effect => Number(effect.expiresAt) > this.now());
    return {
      items,
      equipped,
      equippedCount: Object.values(equipped).filter(Boolean).length,
      totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
      uniqueItems: items.length,
      activeEffects,
      slotCooldowns: { ...record.slotCooldowns },
      abilityCooldowns: { ...record.abilityCooldowns },
      modifiers: this.getRewardModifiers(userId)
    };
  }

  equip(userId, itemId) {
    return this.#mutate(userId, record => {
      const item = this.itemsById.get(String(itemId || ''));
      if (!item) throw new Error('Item tidak ditemukan di katalog.');
      const owned = record.items[item.id];
      if (!owned || Number(owned.quantity) < 1) throw new Error('Item belum dimiliki. Klaim item drop terlebih dahulu.');
      const equipment = item.equipment || {};
      if (!equipment.equipable || !SLOTS.includes(equipment.slot)) {
        throw new Error('Item ini bukan equipment. Gunakan .inventory activate ' + item.id + ' untuk mengaktifkannya.');
      }
      const slot = equipment.slot;
      if (record.equipped[slot] === item.id) return { changed: false, item, slot, cooldownUntil: record.slotCooldowns[slot] || 0 };
      const now = this.now();
      const lockedUntil = Number(record.slotCooldowns[slot]) || 0;
      if (lockedUntil > now) throw new Error('Slot ' + slot.toUpperCase() + ' masih cooldown ' + secondsLeft(lockedUntil, now) + ' detik.');
      const alreadyEquipped = Object.entries(record.equipped).find(([otherSlot, id]) => id === item.id && otherSlot !== slot);
      if (alreadyEquipped) throw new Error('Item sudah terpasang pada slot ' + alreadyEquipped[0].toUpperCase() + '.');
      record.equipped[slot] = item.id;
      const cooldownMs = Math.max(15, Number(equipment.switchCooldownSeconds) || 30) * 1000;
      record.slotCooldowns[slot] = now + cooldownMs;
      return { changed: true, item, slot, cooldownUntil: record.slotCooldowns[slot] };
    });
  }

  unequip(userId, slotName) {
    const slot = String(slotName || '').toLowerCase();
    if (!SLOTS.includes(slot)) throw new Error('Slot tidak valid. Pilih: ' + SLOTS.join(', ') + '.');
    return this.#mutate(userId, record => {
      const itemId = record.equipped[slot];
      if (!itemId) throw new Error('Slot ' + slot.toUpperCase() + ' sedang kosong.');
      const now = this.now();
      const lockedUntil = Number(record.slotCooldowns[slot]) || 0;
      if (lockedUntil > now) throw new Error('Slot ' + slot.toUpperCase() + ' masih cooldown ' + secondsLeft(lockedUntil, now) + ' detik.');
      const item = this.itemsById.get(itemId);
      record.equipped[slot] = null;
      const cooldown = Math.max(15, Number(item?.equipment?.switchCooldownSeconds) || 30) * 1000;
      record.slotCooldowns[slot] = now + cooldown;
      return { changed: true, item, slot, cooldownUntil: record.slotCooldowns[slot] };
    });
  }

  activate(userId, itemId) {
    return this.#mutate(userId, record => {
      const item = this.itemsById.get(String(itemId || ''));
      if (!item) throw new Error('Item tidak ditemukan di katalog.');
      const owned = record.items[item.id];
      if (!owned || Number(owned.quantity) < 1) throw new Error('Item belum dimiliki.');
      const ability = item.equipment?.ability;
      if (!ability) throw new Error('Item ini belum memiliki ability aktif.');
      const now = this.now();
      const nextUse = Number(record.abilityCooldowns[item.id]) || 0;
      if (nextUse > now) throw new Error('Ability ' + ability.name + ' cooldown ' + secondsLeft(nextUse, now) + ' detik lagi.');
      if (item.equipment.equipable) {
        if (record.equipped[item.equipment.slot] !== item.id) {
          throw new Error('Equipment harus dipasang lebih dahulu pada slot ' + String(item.equipment.slot).toUpperCase() + '.');
        }
      } else {
        record.items[item.id].quantity = Math.max(0, Number(owned.quantity) - 1);
      }
      const durationSeconds = Math.max(30, Number(ability.durationSeconds) || 300);
      const cooldownSeconds = Math.max(durationSeconds, Number(ability.cooldownSeconds) || 3600);
      const effect = {
        id: item.id + ':' + now,
        itemId: item.id,
        name: ability.name || item.name,
        activatedAt: now,
        expiresAt: now + durationSeconds * 1000,
        effects: { ...(ability.effects || {}) },
        sideEffects: { ...(ability.sideEffects || {}) },
        description: ability.description || '',
        sideEffectDescription: ability.sideEffectDescription || ''
      };
      record.activeEffects = [...record.activeEffects.filter(entry => Number(entry.expiresAt) > now), effect].slice(-24);
      record.abilityCooldowns[item.id] = now + cooldownSeconds * 1000;
      return { item, effect, cooldownUntil: record.abilityCooldowns[item.id], consumed: !item.equipment.equipable };
    });
  }

  getRewardModifiers(userId, now = this.now()) {
    const record = this.#read(String(userId));
    const totals = { xpPct: 0, coinsPct: 0, pointsPct: 0 };
    const sources = [];
    const add = (item, label, effects, sideEffects) => {
      mergeStats(totals, effects, 1);
      mergeStats(totals, sideEffects, 1);
      if (effects && Object.values(effects).some(value => Number(value) !== 0)
        || sideEffects && Object.values(sideEffects).some(value => Number(value) !== 0)) {
        sources.push({
          itemId: item.id,
          name: item.name,
          label,
          effects: { ...(effects || {}) },
          sideEffects: { ...(sideEffects || {}) }
        });
      }
    };
    for (const itemId of Object.values(record.equipped).filter(Boolean)) {
      const item = this.itemsById.get(itemId);
      if (item?.equipment?.passive) add(item, 'PASSIVE', item.equipment.passive.effects, item.equipment.passive.sideEffects);
    }
    for (const effect of record.activeEffects) {
      if (Number(effect.expiresAt) > now) {
        const item = this.itemsById.get(effect.itemId);
        add(item || { id: effect.itemId, name: effect.name }, 'ACTIVE', effect.effects, effect.sideEffects);
      }
    }
    for (const key of STAT_KEYS) totals[key] = Math.max(-60, Math.min(60, totals[key]));
    return { ...totals, sources, activeCount: record.activeEffects.filter(effect => Number(effect.expiresAt) > now).length };
  }

  getCharacterState(userId) {
    const inventory = this.getInventory(userId);
    const stats = { power: 10, defense: 10, vitality: 100, luck: 5 };
    for (const item of Object.values(inventory.equipped).filter(Boolean)) {
      const attributes = item.attributes || {};
      for (const key of Object.keys(stats)) stats[key] += Math.max(0, Number(attributes[key]) || 0);
    }
    return { ...inventory, stats, slots: SLOTS };
  }

  getCatalogItem(itemId) {
    return this.itemsById.get(String(itemId || '')) || null;
  }
}
