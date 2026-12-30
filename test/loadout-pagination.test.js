import test from 'node:test';
import assert from 'node:assert/strict';
import loadoutPlugin from '../src/plugins/user/loadout.js';

function createContext(args = []) {
  const items = Array.from({ length: 12 }, (_, index) => ({
    type: 1,
    number: index + 1,
    id: 'skin_' + (index + 1),
    sku: 'T1-' + String(index + 1).padStart(2, '0'),
    name: 'Skin ' + (index + 1),
    tier: 'STARTER',
    animated: false
  }));
  const active = items[0];
  const payloads = [];
  const replies = [];
  const ctx = {
    args,
    senderId: '628123456789@s.whatsapp.net',
    senderName: 'Tester',
    serialized: { isEbot: false, senderPn: '628123456789' },
    sock: { user: { id: '628123456789@s.whatsapp.net' } },
    app: {
      store: {
        async loadout() {
          return {
            user: {
              id: 'tester',
              name: 'Tester',
              xp: 18,
              coins: 0,
              energy: 50,
              points: 0,
              profileFont: 'lato'
            },
            items,
            active
          };
        }
      },
      premium: { getStatus: () => ({ active: false }) },
      canvas: {
        async loadoutCard(payload) {
          payloads.push(payload);
          return Buffer.from('loadout-png');
        }
      }
    },
    async reply(text, options = {}) {
      const result = { text, options };
      replies.push(result);
      return result;
    }
  };
  return { ctx, items, payloads, replies };
}

function rowsFrom(reply) {
  const button = reply.options.nativeButtons.find(item => item.name === 'single_select');
  const params = JSON.parse(button.buttonParamsJson);
  assert.ok(params.sections.length > 0);
  assert.ok(params.sections.every(section => typeof section.highlight_label === 'string' && section.highlight_label.trim()));
  return params.sections.flatMap(section => section.rows);
}

test('.loadout starts on the first page without showing a previous arrow', async () => {
  const { ctx, payloads, replies } = createContext([]);
  await loadoutPlugin.execute(ctx);

  assert.equal(payloads[0].page, 0);
  assert.equal(payloads[0].items.length, 12);
  assert.deepEqual(rowsFrom(replies[0]).map(item => item.id), [
    '.loadout equip T1-01',
    '.loadout equip T1-02',
    '.loadout equip T1-03',
    '.loadout equip T1-04',
    '.loadout equip T1-05'
  ]);
  assert.deepEqual(replies[0].options.quickReplies, [
    { text: 'Skin berikutnya →', id: '.loadout page 1' }
  ]);
});

test('.loadout page 1 shows previous and next navigation for the middle page', async () => {
  const { ctx, payloads, replies } = createContext(['page', '1']);
  await loadoutPlugin.execute(ctx);

  assert.equal(payloads[0].page, 1);
  assert.deepEqual(rowsFrom(replies[0]).map(item => item.id), [
    '.loadout equip T1-06',
    '.loadout equip T1-07',
    '.loadout equip T1-08',
    '.loadout equip T1-09',
    '.loadout equip T1-10'
  ]);
  assert.deepEqual(replies[0].options.quickReplies, [
    { text: '← Skin sebelumnya', id: '.loadout page 0' },
    { text: 'Skin berikutnya →', id: '.loadout page 2' }
  ]);
});

test('.loadout rejects pages outside the owned skin collection', async () => {
  const { ctx, payloads, replies } = createContext(['page', '9']);
  await loadoutPlugin.execute(ctx);

  assert.match(replies[0].text, /Halaman tidak tersedia/);
  assert.equal(payloads.length, 0);
});
