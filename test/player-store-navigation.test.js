import test from 'node:test';
import assert from 'node:assert/strict';
import store from '../src/plugins/user/store.js';

function fixture(args = []) {
  const replies = [];
  const catalog = [
    ...Array.from({ length: 23 }, (_, index) => ({
      type: 1, sku: 'T1-' + String(index + 1).padStart(2, '0'),
      name: 'Type 1 Skin ' + (index + 1), tier: 'STANDARD', price: 350, priceLabel: '350 koin',
      free: index < 2, animated: false
    })),
    ...Array.from({ length: 23 }, (_, index) => ({
      type: 2, sku: 'T2-' + String(index + 1).padStart(2, '0'),
      name: 'Type 2 Skin ' + (index + 1), tier: 'PREMIUM', price: 2600, priceLabel: '2.600 koin',
      free: index === 10, animated: false
    })),
    ...Array.from({ length: 26 }, (_, index) => ({
      type: 3, sku: 'T3-' + String(index + 1).padStart(2, '0'),
      name: 'Mythic Skin ' + (index + 1), tier: 'MYTHIC', price: 6000, priceLabel: '6.000 koin',
      free: false, animated: true
    })),
    { type: 4, sku: 'T4-01', name: 'Orbital Prototype', tier: 'ASCENDANT PROTOTYPE', price: 14000, priceLabel: '14.000 koin', free: false, animated: true },
    { type: 5, sku: 'T5-01', name: 'Arcanum Sovereign', tier: 'SINGULARITY PROTOTYPE', price: 18000, priceLabel: '18.000 koin', free: false, animated: true }
  ];
  const service = {
    async ensureUser() { return { ownedProfileSkins: ['T1-01'], coins: 1000 }; },
    async walletBalance() { return 1000; },
    async catalog() { return catalog; }
  };
  const ctx = {
    args, senderId: '6281111111111@s.whatsapp.net', senderName: 'Player',
    app: { store: service, logger: { error() {} } },
    async reply(text, options = {}) { replies.push({ text: String(text), options }); }
  };
  return { ctx, replies };
}

test('Store home exposes Profile, Loadout and Leaderboard in a labeled list', async () => {
  const f = fixture();
  await store.execute(f.ctx);
  const params = JSON.parse(f.replies[0].options.nativeButtons[0].buttonParamsJson);
  const section = params.sections[0];
  assert.ok(section.highlight_label);
  assert.deepEqual(section.rows.slice(5).map(row => row.id), ['.profile', '.loadout', '.leaderboard']);
  assert.ok(section.rows.every(row => row.header && row.description));
});

test('Store catalog pages have a non-empty highlight label', async () => {
  const f = fixture(['list', '1']);
  await store.execute(f.ctx);
  const params = JSON.parse(f.replies[0].options.nativeButtons[0].buttonParamsJson);
  assert.ok(params.sections[0].highlight_label);
  assert.equal(params.sections[0].rows[0].id, '.loadout equip T1-01');
});



test('Store home derives category counts and prototype status from actual catalog assets', async () => {
  const f = fixture();
  await store.execute(f.ctx);
  const response = f.replies[0];
  const params = JSON.parse(response.options.nativeButtons[0].buttonParamsJson);
  const rows = params.sections[0].rows;
  assert.match(rows[0].description, /23 aset tersedia · PNG/);
  assert.match(rows[1].description, /23 aset tersedia · QHD PNG/);
  assert.match(rows[2].description, /26 aset tersedia · ANIMATED GIF/);
  assert.match(rows[3].description, /1 aset tersedia · ANIMATED GIF · PROTOTYPE/);
  assert.match(rows[4].description, /1 aset tersedia · ANIMATED GIF · PROTOTYPE/);
  assert.match(response.text, /Katalog tersedia: 74 aset fisik · 5 tipe/);
});
