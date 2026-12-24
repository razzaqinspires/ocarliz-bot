function formatCoins(value) {
  return Math.max(0, Number(value) || 0).toLocaleString('id-ID');
}
function skuFor(type, number) {
  return 'T' + Number(type) + '-' + String(number).padStart(2, '0');
}
function parseSku(value) {
  const match = String(value || '').trim().match(/^T?([1-5])[-:]?(\d{1,2})$/i);
  if (!match) return null;
  return { type: Number(match[1]), number: Number(match[2]) };
}
function titleFromId(id) {
  return String(id || '').replace(/^\d+_/, '').split(/[_-]+/)
    .filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
}
function priceFor(type, number) {
  if (type === 1) {
    if (number <= 2) return { tier: 'STARTER', price: 0, label: 'Gratis' };
    if (number <= 12) return { tier: 'STANDARD', price: 350, label: '350 koin' };
    if (number <= 16) return { tier: 'PREMIUM', price: 900, label: '900 koin' };
    return { tier: 'SPECIAL', price: 1600, label: '1.600 koin' };
  }
  if (type === 2) {
    if (number === 11) return { tier: 'STARTER', price: 0, label: 'Gratis' };
    if ([1, 2, 17, 23].includes(number)) return { tier: 'LEGENDARY', price: 4500, label: '4.500 koin' };
    if (number >= 3 && number <= 10 || [16, 18, 19, 20, 21, 22].includes(number)) {
      return { tier: 'PREMIUM', price: 2600, label: '2.600 koin' };
    }
    return { tier: 'STANDARD', price: 1200, label: '1.200 koin' };
  }
  if (type === 3) {
    if (number === 26) return { tier: 'MYTHIC · SINGULARITY', price: 10500, label: '10.500 koin' };
    if (number >= 19) return { tier: 'MYTHIC', price: 8500, label: '8.500 koin' };
    if (number >= 9) return { tier: 'MYTHIC', price: 7000, label: '7.000 koin' };
    return { tier: 'MYTHIC', price: 6000, label: '6.000 koin' };
  }
  if (type === 4) return { tier: 'ASCENDANT PROTOTYPE', price: 14000, label: '14.000 koin' };
  return { tier: 'SINGULARITY PROTOTYPE', price: 18000, label: '18.000 koin' };
}

async function updateRecord(db, key, updater, fallback) {
  if (typeof db.update === 'function') return db.update(key, updater, fallback);
  const current = db.get(key, structuredClone(fallback));
  const next = await updater(structuredClone(current));
  await db.set(key, next);
  return next;
}

export class StoreService {
  constructor({ databases, canvas, bank, logger }) {
    this.databases = databases;
    this.canvas = canvas;
    this.bank = bank;
    this.logger = logger;
    this.users = databases.get('users');
    this.economy = databases.get('economy');
    this.locks = new Map();
  }

  async #locked(userId, task) {
    const key = String(userId);
    const previous = this.locks.get(key) || Promise.resolve();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    this.locks.set(key, gate);
    await previous;
    try { return await task(); }
    finally {
      release();
      if (this.locks.get(key) === gate) this.locks.delete(key);
    }
  }

  async catalog() {
    const skins = await this.canvas.listProfileSkins();
    return skins.map(skin => {
      const price = priceFor(skin.type, skin.number);
      return {
        ...skin,
        sku: skuFor(skin.type, skin.number),
        name: titleFromId(skin.id),
        tier: price.tier,
        price: price.price,
        priceLabel: price.label,
        free: price.price === 0
      };
    });
  }

  async getItem(skuOrType, number = null) {
    let parsed = number === null ? parseSku(skuOrType) : { type: Number(skuOrType), number: Number(number) };
    if (!parsed || !Number.isInteger(parsed.type) || !Number.isInteger(parsed.number)) {
      throw new Error('SKU tidak valid. Contoh: T1-03 atau gunakan .store list 1.');
    }
    const item = (await this.catalog()).find(entry => entry.type === parsed.type && entry.number === parsed.number);
    if (!item) throw new Error('Produk tidak ditemukan. Periksa aset skin atau gunakan .store list.');
    return item;
  }

  async ensureUser(userId, name = 'Pengguna') {
    const id = String(userId);
    const catalog = await this.catalog();
    const freeSkus = catalog.filter(item => item.free).map(item => item.sku);
    const existing = this.users.get(id, null);
    return updateRecord(this.users, id, user => {
      const next = { ...(user || { id, name: String(name || 'Pengguna'), xp: 0, energy: 100, points: 0, coins: 0 }) };
      next.ownedProfileSkins = Array.isArray(next.ownedProfileSkins) ? next.ownedProfileSkins : [];
      next.ownedProfileSkins = [...new Set([...next.ownedProfileSkins, ...freeSkus])];

      // Existing equipped cosmetics are grandfathered into the inventory.
      if (next.profileSkinType && next.profileSkinId) {
        const equipped = catalog.find(item => item.type === Number(next.profileSkinType) && item.id === String(next.profileSkinId));
        if (equipped) next.ownedProfileSkins = [...new Set([...next.ownedProfileSkins, equipped.sku])];
      }
      next.profileStarterGrantVersion = 1;
      next.profileInventoryUpdatedAt = Date.now();
      if (!next.name && name) next.name = String(name);
      return next;
    }, existing || { id, name: String(name || 'Pengguna'), xp: 0, energy: 100, points: 0, coins: 0 });
  }

  async ownedSkus(userId) {
    const user = await this.ensureUser(userId);
    return Array.isArray(user.ownedProfileSkins) ? user.ownedProfileSkins : [];
  }

  async isOwned(userId, skuOrType, number = null) {
    const item = await this.getItem(skuOrType, number);
    return (await this.ownedSkus(userId)).includes(item.sku);
  }

  async purchase(userId, skuOrType, number = null, userName = 'Pengguna') {
    await this.bank.recoverPending();
    await this.recoverPending();
    return this.#locked(userId, async () => {
      await this.ensureUser(userId, userName);
      const item = await this.getItem(skuOrType, number);
      const owned = await this.ownedSkus(userId);
      if (owned.includes(item.sku)) throw new Error('Skin ' + item.sku + ' sudah menjadi milik Anda. Periksa .loadout.');
      if (item.free) throw new Error('Skin ini termasuk starter pack gratis dan sudah diberikan otomatis.');
      const payment = await this.bank.chargeStore(userId, item.sku, item.price, item.name);
      await updateRecord(this.users, String(userId), user => {
        const next = { ...(user || { id: String(userId), name: userName }) };
        const inventory = Array.isArray(next.ownedProfileSkins) ? next.ownedProfileSkins : [];
        next.ownedProfileSkins = [...new Set([...inventory, item.sku])];
        next.lastProfileSkinPurchase = {
          sku: item.sku,
          name: item.name,
          price: item.price,
          transactionId: payment.transactionId,
          purchasedAt: Date.now()
        };
        return next;
      }, { id: String(userId), name: userName, ownedProfileSkins: [] });
      await this.bank.completeStorePurchase(payment.transactionId);
      this.logger?.info?.({
        userId: String(userId), sku: item.sku, price: item.price,
        transactionId: payment.transactionId, treasuryBalance: payment.treasuryBalance
      }, 'Profile skin purchased through coin store');
      return { item, payment, walletBalance: payment.walletBalance };
    });
  }

  async equip(userId, skuOrType, number = null, userName = 'Pengguna') {
    await this.ensureUser(userId, userName);
    const item = await this.getItem(skuOrType, number);
    const owned = await this.ownedSkus(userId);
    if (!owned.includes(item.sku)) {
      throw new Error('Skin ' + item.sku + ' belum dimiliki. Beli melalui .store buy ' + item.sku + '.');
    }
    const resolved = await this.canvas.resolveProfileSkin(item.type, item.number);
    const user = await updateRecord(this.users, String(userId), current => ({
      ...(current || { id: String(userId), name: userName }),
      profileSkinType: item.type,
      profileSkinId: resolved.id,
      profileSkinEquippedAt: Date.now()
    }), { id: String(userId), name: userName });
    return { item, user };
  }

  async loadout(userId, userName = 'Pengguna') {
    const user = await this.ensureUser(userId, userName);
    const catalog = await this.catalog();
    const owned = new Set(user.ownedProfileSkins || []);
    const items = catalog.filter(item => owned.has(item.sku));
    const active = catalog.find(item =>
      item.type === Number(user.profileSkinType || 1)
      && item.id === String(user.profileSkinId || '')
    ) || catalog.find(item => item.type === 1 && item.number === 1);
    return { user, items, active };
  }

  profileFonts() {
    return this.canvas.listProfileFonts();
  }

  async setProfileFont(userId, value) {
    const font = this.canvas.resolveProfileFont(value);
    const user = await updateRecord(this.users, String(userId), current => ({
      ...(current || { id: String(userId), name: String(userId) }),
      profileFont: font,
      profileFontUpdatedAt: Date.now()
    }), { id: String(userId), name: String(userId), profileFont: 'inter' });
    const option = this.profileFonts().find(item => item.id === font);
    return { font, label: option?.label || font, user };
  }

  async recoverPending() {
    const pending = await this.bank.pendingStorePurchases();
    for (const transaction of pending) {
      try {
        const sku = String(transaction.sku || '');
        const item = await this.getItem(sku);
        await updateRecord(this.users, transaction.userId, user => {
          const next = { ...(user || { id: transaction.userId, name: transaction.userId }) };
          const owned = Array.isArray(next.ownedProfileSkins) ? next.ownedProfileSkins : [];
          next.ownedProfileSkins = [...new Set([...owned, item.sku])];
          next.lastProfileSkinPurchase = {
            sku: item.sku, name: item.name, price: item.price,
            transactionId: transaction.id, purchasedAt: transaction.createdAt
          };
          return next;
        }, { id: transaction.userId, name: transaction.userId, ownedProfileSkins: [] });
        await this.bank.completeStorePurchase(transaction.id);
        this.logger?.warn?.({ transactionId: transaction.id, userId: transaction.userId, sku }, 'Recovered completed Store entitlement');
      } catch (error) {
        this.logger?.error?.({ err: error, transactionId: transaction.id }, 'Store transaction recovery failed');
      }
    }
  }

  async walletBalance(userId) {
    const wallet = this.economy.get(String(userId), { coins: 0 });
    return Math.max(0, Number(wallet.coins) || 0);
  }

  static formatCoins(value) { return formatCoins(value); }
}
