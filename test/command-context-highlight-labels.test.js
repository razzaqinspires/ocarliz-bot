import test from 'node:test';
import assert from 'node:assert/strict';
import { sendCommandMessage } from '../src/core/command-context.js';

function list(title, highlightLabel, rowId) {
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Choose',
      sections: [{ title, ...(highlightLabel === undefined ? {} : { highlight_label: highlightLabel }), rows: [{ title: 'Action', description: 'Open an action', id: rowId }] }]
    })
  };
}

function fixture({ failRelay = false } = {}) {
  const app = { config: { botName: 'OCARLIZ BOT' }, logger: { warn() {} } };
  const captured = { relayed: null, sent: null };
  const sock = {
    async relayMessage(chatId, payload) {
      if (failRelay) throw new Error('Native flow unavailable');
      captured.relayed = payload;
      return { key: { id: 'native-message' } };
    },
    async sendMessage(chatId, content) {
      captured.sent = content;
      return { key: { id: 'text-message' } };
    }
  };
  return { app, sock, captured };
}

test('command context fills missing single-select highlight labels and preserves supplied labels', async () => {
  const f = fixture();
  await sendCommandMessage({
    app: f.app,
    sock: f.sock,
    chatId: '6281111111111@s.whatsapp.net',
    text: 'Choose an action',
    options: {
      nativeButtons: [
        list('Owned profile skins', undefined, '.loadout equip T1-01'),
        list('Font cards', 'PROFILE TYPOGRAPHY · TYPE 1–5', '.loadout font list')
      ]
    }
  });
  const buttons = f.captured.relayed.interactiveMessage.nativeFlowMessage.buttons;
  const sections = buttons.flatMap(button => JSON.parse(button.buttonParamsJson).sections);
  assert.equal(sections[0].highlight_label, 'SELECT · Owned profile skins');
  assert.equal(sections[1].highlight_label, 'PROFILE TYPOGRAPHY · TYPE 1–5');
  assert.ok(sections.every(section => section.highlight_label.trim().length > 0));
});

test('text fallback prints generated highlight labels when native-flow delivery is unavailable', async () => {
  const f = fixture({ failRelay: true });
  await sendCommandMessage({
    app: f.app,
    sock: f.sock,
    chatId: '6281111111111@s.whatsapp.net',
    text: 'Choose an action',
    options: {
      nativeButtons: [list('Owned profile skins', '', '.loadout equip T1-01')]
    }
  });
  assert.match(f.captured.sent.text, /SELECT · Owned profile skins/);
  assert.match(f.captured.sent.text, /\.loadout equip T1-01/);
});
