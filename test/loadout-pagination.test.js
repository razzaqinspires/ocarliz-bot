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
  let active = items[0];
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
        },
        async equip(userId, sku) {
          active = items.find(item => item.sku === sku);
          return { item: active };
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
  assert.ok(Array.isArray(reply.options.nativeButtons), 'Loadout response: ' + reply.text);
  const button = reply.options.nativeButtons.find(item => item.name === 'single_select');
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.sections.length, 2);
  assert.deepEqual(params.sections.map(section => section.highlight_label), [
    'CURRENTLY EQUIPPED · ACTIVE',
    'OWNED SKINS · SELECT TO EQUIP'
  ]);
  assert.ok(params.sections.every(section => section.highlight_label.trim()));
  return params.sections;

}

test('.loadout starts on the first page without showing a previous arrow', async () => {
  const { ctx, payloads, replies } = createContext([]);
  await loadoutPlugin.execute(ctx);

  assert.equal(payloads[0].page, 0);
  assert.equal(payloads[0].items.length, 12);
  const sections = rowsFrom(replies[0]);
  assert.equal(sections[0].rows[0].id, '.profile');
  assert.match(sections[0].rows[0].title, /T1-01/);
  assert.deepEqual(sections[1].rows.map(item => item.id), [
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
  const sections = rowsFrom(replies[0]);
  assert.equal(sections[0].rows[0].id, '.profile');
  assert.match(sections[0].rows[0].title, /T1-01/);
  assert.deepEqual(sections[1].rows.map(item => item.id), [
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



test('.loadout equip returns one image-bearing message with equipped highlight and owned skin list', async () => {
  const { ctx, replies, payloads } = createContext(['equip', 'T1-03']);
  await loadoutPlugin.execute(ctx);

  assert.equal(replies.length, 1, 'one ctx.reply call creates one response message');
  assert.equal(payloads.length, 1);
  assert.ok(Buffer.isBuffer(replies[0].options.image), replies[0].text);
  assert.equal(replies[0].options.hdImage, undefined, 'Loadout must not trigger the separate HD copy path');
  assert.match(replies[0].text, /LOADOUT UPDATED/);
  const sections = rowsFrom(replies[0]);
  assert.match(sections[0].rows[0].title, /T1-03 · Skin 3/);
  assert.equal(sections[0].rows[0].id, '.profile');
  assert.ok(sections[1].rows.some(item => item.id === '.loadout equip T1-01'));
  assert.ok(replies[0].options.quickReplies.some(item => item.id === '.loadout page 1'));
});

test('.loadout reset also keeps the updated skin list in the same image message', async () => {
  const { ctx, replies } = createContext(['reset']);
  await loadoutPlugin.execute(ctx);
  assert.equal(replies.length, 1);
  assert.ok(Buffer.isBuffer(replies[0].options.image));
  assert.ok(replies[0].options.nativeButtons.some(item => item.name === 'single_select'));
  assert.equal(replies[0].options.hdImage, undefined);
});
