import test from 'node:test';
import assert from 'node:assert/strict';
import store from '../src/plugins/user/store.js';

function fixture(args = []) {
  const replies = [];
  const catalog = Array.from({ length: 23 }, (_, index) => ({
    type: 1, sku: 'T1-' + String(index + 1).padStart(2, '0'),
    name: 'Skin ' + (index + 1), tier: 'STANDARD', price: 350, priceLabel: '350 koin',
    free: index < 2
  }));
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
