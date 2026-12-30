import test from 'node:test';
import assert from 'node:assert/strict';
import loadoutPlugin from '../src/plugins/user/loadout.js';

const fonts = [
  { id: 'inter', label: 'Inter' },
  { id: 'lato', label: 'Lato' },
  { id: 'dejavu', label: 'DejaVu Sans' }
];

function createContext(args) {
  const state = { profileFont: 'inter', setCalls: [] };
  const replies = [];
  const store = {
    async ensureUser() {
      return { id: 'user-1', name: 'Tester', profileFont: state.profileFont };
    },
    profileFonts() {
      return fonts;
    },
    async setProfileFont(userId, value) {
      state.setCalls.push({ userId, value });
      state.profileFont = value;
      const selected = fonts.find(font => font.id === value);
      if (!selected) throw new Error('Font tidak dikenal.');
      return { font: selected.id, label: selected.label };
    },
    async loadout() {
      return {
        user: { id: 'user-1', name: 'Tester', profileFont: state.profileFont },
        items: [],
        active: null
      };
    }
  };
  const ctx = {
    args,
    senderId: 'user-1',
    senderName: 'Tester',
    app: {
      store,
      canvas: { async loadoutCard() { return Buffer.from('profile-preview'); } }
    },
    async reply(text, options = {}) {
      replies.push({ text, options });
      return replies.at(-1);
    }
  };
  return { ctx, state, replies };
}

function fontRows(reply) {
  const button = reply.options.nativeButtons?.find(item => item.name === 'single_select');
  assert.ok(button, 'font settings must use a native WhatsApp list');
  const params = JSON.parse(button.buttonParamsJson);
  assert.ok(params.sections.length > 0);
  assert.ok(params.sections.every(section => typeof section.highlight_label === 'string' && section.highlight_label.trim()));
  return params.sections.flatMap(section => section.rows);
}

test('.loadout font list displays all fonts in a native list and marks the active font', async () => {
  const { ctx, replies } = createContext(['font', 'list']);
  await loadoutPlugin.execute(ctx);

  assert.ok(replies[0].text.includes('Font aktif: *Inter*'));
  const rows = fontRows(replies[0]);
  assert.deepEqual(rows.map(row => row.id), [
    '.loadout font set inter',
    '.loadout font set lato',
    '.loadout font set dejavu'
  ]);
  assert.equal(rows[0].title, '✓ Inter');
  assert.equal(rows[1].title, 'Lato');
  assert.equal(rows[2].title, 'DejaVu Sans');
  assert.ok(rows.every(row => /Type 1–5|Sedang aktif/.test(row.description)));
  assert.equal(replies[0].options.quickReplies, undefined);
});

test('selecting the Lato list row persists Lato and refreshes the active marker', async () => {
  const { ctx, state, replies } = createContext(['font', 'set', 'lato']);
  await loadoutPlugin.execute(ctx);

  assert.deepEqual(state.setCalls, [{ userId: 'user-1', value: 'lato' }]);
  assert.equal(state.profileFont, 'lato');
  assert.ok(replies[0].text.includes('Font profil diperbarui: *Lato*'));

  const rows = fontRows(replies[0]);
  assert.equal(rows[0].title, 'Inter');
  assert.equal(rows[1].title, '✓ Lato');
  assert.equal(rows[2].title, 'DejaVu Sans');
  assert.equal(replies[0].options.quickReplies, undefined);
  assert.ok(Buffer.isBuffer(replies[0].options.image));
});

// Backward compatibility: direct text commands still route through the same setter.
test('direct .loadout font set command remains supported', async () => {
  const { ctx, state } = createContext(['font', 'set', 'dejavu']);
  await loadoutPlugin.execute(ctx);
  assert.equal(state.profileFont, 'dejavu');
});
