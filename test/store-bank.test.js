import test from 'node:test';
import assert from 'node:assert/strict';
import { BankService } from '../src/services/bank-service.js';
import { StoreService } from '../src/services/store-service.js';

class MemoryDB {
  constructor(records = []) { this.records = new Map(records); }
  get(key, fallback = undefined) {
    return this.records.has(key) ? structuredClone(this.records.get(key)) : structuredClone(fallback);
  }
  async set(key, value) {
    this.records.set(key, structuredClone(value));
    return structuredClone(value);
  }
  async update(key, updater, fallback = {}) {
    const current = this.get(key, fallback);
    const next = await updater(current);
    this.records.set(key, structuredClone(next));
    return structuredClone(next);
  }
  values() { return [...this.records.values()].map(value => structuredClone(value)); }
}

function setup() {
  const users = new MemoryDB([['user-1', { id: 'user-1', name: 'Tester', xp: 0 }]]);
  const economy = new MemoryDB([['user-1', { coins: 5000, escrow: 0 }]]);
  const bankDb = new MemoryDB();
  const databases = {
    get(name) {
      if (name === 'users') return users;
      if (name === 'economy') return economy;
      if (name === 'bank') return bankDb;
      throw new Error('Unexpected database: ' + name);
    }
  };
  const canvas = {
    async listProfileSkins() {
      return [
        { type: 1, number: 1, id: '01_cyberpunk_nexus', file: 'a.png', animated: false },
        { type: 1, number: 2, id: '02_aurora_glass', file: 'b.png', animated: false },
        { type: 1, number: 3, id: '03_royal_fantasy', file: 'c.png', animated: false },
        { type: 1, number: 13, id: '13_celestial_phoenix', file: 'f.png', animated: false },
        { type: 2, number: 1, id: '01_crimson_dragon', file: 'g.png', animated: false },
        { type: 2, number: 11, id: '11_frostborne', file: 'd.png', animated: false },
        { type: 2, number: 12, id: '12_sakura_blossom', file: 'e.png', animated: false },
        { type: 3, number: 26, id: '26_singularity_crown', file: 'h.gif', animated: true }
      ];
    },
    async resolveProfileSkin(type, number) {
      const item = (await this.listProfileSkins()).find(entry => entry.type === Number(type) && entry.number === Number(number));
      if (!item) throw new Error('Not found');
      return item;
    },
    listProfileFonts() { return [{ id: 'inter', label: 'Inter' }, { id: 'lato', label: 'Lato' }, { id: 'dejavu', label: 'DejaVu Sans' }]; },
    resolveProfileFont(value) {
      const key = String(value || '').toLowerCase();
      if (!['inter', 'lato', 'dejavu'].includes(key)) throw new RangeError('Font tidak dikenal.');
      return key;
    }
  };
  const bank = new BankService(databases, { info() {}, warn() {}, error() {} });
  const store = new StoreService({ databases, canvas, bank, logger: { info() {}, warn() {}, error() {} } });
  return { users, economy, bankDb, bank, store };
}

test('bank deposit and withdrawal transfer wallet and savings without fees or interest', async () => {
  const { bank, economy } = setup();
  const deposit = await bank.deposit('user-1', 1200);
  assert.equal(deposit.walletBalance, 3800);
  assert.equal(deposit.savingsBalance, 1200);

  const withdrawal = await bank.withdraw('user-1', 400);
  assert.equal(withdrawal.walletBalance, 4200);
  assert.equal(withdrawal.savingsBalance, 800);
  assert.equal(economy.get('user-1').coins, 4200);

  const summary = await bank.summary('user-1');
  assert.equal(summary.walletCoins, 4200);
  assert.equal(summary.savingsCoins, 800);
  assert.equal(summary.totalPersonalCoins, 5000);
});

test('bank rejects insufficient deposits and withdrawals without changing balances', async () => {
  const { bank, economy } = setup();
  await assert.rejects(bank.deposit('user-1', 6000), /Koin tidak cukup/);
  await assert.rejects(bank.withdraw('user-1', 1), /Saldo tabungan tidak cukup/);
  assert.equal(economy.get('user-1').coins, 5000);
  assert.equal((await bank.getAccount('user-1')).savingsCoins, 0);
});

test('every user receives exactly three free starter skins', async () => {
  const { store } = setup();
  const owned = await store.ownedSkus('user-1');
  assert.deepEqual(owned.sort(), ['T1-01', 'T1-02', 'T2-11']);
  const catalog = await store.catalog();
  assert.equal(catalog.find(item => item.sku === 'T1-01').price, 0);
  assert.equal(catalog.find(item => item.sku === 'T1-02').price, 0);
  assert.equal(catalog.find(item => item.sku === 'T2-11').price, 0);
});

test('paid Store purchase debits wallet, credits bot treasury and grants entitlement once', async () => {
  const { store, bank, economy, users } = setup();
  const result = await store.purchase('user-1', 'T1-03', null, 'Tester');
  assert.equal(result.item.price, 350);
  assert.equal(result.walletBalance, 4650);
  assert.equal(economy.get('user-1').coins, 4650);
  assert.ok(users.get('user-1').ownedProfileSkins.includes('T1-03'));
  assert.equal((await bank.treasuryLedger()).treasuryCoins, 350);

  await assert.rejects(store.purchase('user-1', 'T1-03', null, 'Tester'), /sudah menjadi milik/);
  assert.equal(economy.get('user-1').coins, 4650);
  assert.equal((await bank.treasuryLedger()).treasuryCoins, 350);
});

test('Store purchase enforces higher quality tier prices', async () => {
  const { store } = setup();
  const catalog = await store.catalog();
  const standard = catalog.find(item => item.sku === 'T1-03');
  const premium = catalog.find(item => item.sku === 'T1-13');
  const legendary = catalog.find(item => item.sku === 'T2-01');
  const mythic = catalog.find(item => item.sku === 'T3-26');
  assert.ok(standard.price < premium.price);
  assert.ok(premium.price < legendary.price);
  assert.ok(legendary.price < mythic.price);
});

test('loadout cannot equip locked skins and can equip an owned starter skin', async () => {
  const { store, users } = setup();
  await store.ensureUser('user-1', 'Tester');
  await assert.rejects(store.equip('user-1', 'T1-03'), /belum dimiliki/);
  const result = await store.equip('user-1', 'T2-11');
  assert.equal(result.user.profileSkinType, 2);
  assert.equal(result.user.profileSkinId, '11_frostborne');
  assert.equal(users.get('user-1').profileSkinType, 2);
});

test('charged Store purchase is recovered and granted without another wallet debit', async () => {
  const { bank, store, economy, users } = setup();
  const payment = await bank.chargeStore('user-1', 'T1-03', 350, 'Royal Fantasy');
  assert.equal(economy.get('user-1').coins, 4650);
  assert.equal((await bank.treasuryLedger()).treasuryCoins, 350);
  assert.equal(users.get('user-1').ownedProfileSkins, undefined);

  await store.recoverPending();
  assert.ok(users.get('user-1').ownedProfileSkins.includes('T1-03'));
  assert.equal((await bank.transaction(payment.transactionId)).status, 'completed');
  assert.equal(economy.get('user-1').coins, 4650);
  assert.equal((await bank.treasuryLedger()).treasuryCoins, 350);
});


test('profile font preference is validated and persisted per user', async () => {
  const { store, users } = setup();
  const selected = await store.setProfileFont('user-1', 'lato');
  assert.equal(selected.font, 'lato');
  assert.equal(selected.label, 'Lato');
  assert.equal(users.get('user-1').profileFont, 'lato');
  assert.throws(() => store.canvas.resolveProfileFont('comic-sans'), /Font tidak dikenal/);
});
