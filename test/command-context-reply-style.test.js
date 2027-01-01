import test from 'node:test';
import assert from 'node:assert/strict';
import { sendCommandMessage } from '../src/core/command-context.js';

function fixture(replyMode = 'quoted', freplyTemplate = 'OCARLIZ BOT · {command}') {
  const sends = [];
  const relays = [];
  const message = {
    key: { remoteJid: '6281111111111@s.whatsapp.net', id: 'incoming-message', fromMe: false },
    message: { conversation: '.status' }
  };
  const app = {
    config: { botName: 'OCARLIZ BOT', ownerName: 'Owner' },
    logger: { warn() {}, info() {} },
    databases: {
      get(name) {
        assert.equal(name, 'owner-config');
        return { get() { return { replyMode, freplyTemplate }; } };
      }
    }
  };
  const sock = {
    user: { id: '6281234567890@s.whatsapp.net' },
    async sendMessage(chatId, content, options) {
      sends.push({ chatId, content, options });
      return { key: { id: 'sent-message' } };
    },
    async relayMessage(chatId, payload, options) {
      relays.push({ chatId, payload, options });
      return { key: { id: 'relay-message' } };
    }
  };
  return { app, sock, message, sends, relays };
}

test('quoted mode preserves the incoming message quote on ordinary replies', async () => {
  const f = fixture('quoted');
  await sendCommandMessage({
    app: f.app, sock: f.sock, chatId: f.message.key.remoteJid,
    message: f.message, text: 'Reply text'
  });
  assert.equal(f.sends.length, 1);
  assert.equal(f.sends[0].options.quoted, f.message);
});

test('false reply mode sends without a quoted message', async () => {
  const f = fixture('false');
  await sendCommandMessage({
    app: f.app, sock: f.sock, chatId: f.message.key.remoteJid,
    message: f.message, text: 'Unquoted reply',
    options: { messageOptions: { quoted: f.message } }
  });
  assert.equal(f.sends.length, 1);
  assert.equal(Object.hasOwn(f.sends[0].options, 'quoted'), false);
});

test('freply mode uses the configured custom quote envelope', async () => {
  const f = fixture('freply', 'OCARLIZ BOT · command={command}');
  await sendCommandMessage({
    app: f.app, sock: f.sock, chatId: f.message.key.remoteJid,
    message: f.message, text: 'Custom reply',
    options: { command: 'status' }
  });
  const fake = f.sends[0].options.quoted;
  assert.equal(fake.key.fromMe, true);
  assert.match(fake.key.id, /^OCARLIZ-FR-/);
  assert.equal(fake.message.conversation, 'OCARLIZ BOT · command=status');
});

test('native-flow replies include the configured quote context', async () => {
  const f = fixture('freply', 'OCARLIZ BOT · custom');
  await sendCommandMessage({
    app: f.app, sock: f.sock, chatId: f.message.key.remoteJid,
    message: f.message, text: 'Choose an action',
    options: {
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({ title: 'Test', sections: [{ title: 'Actions', highlight_label: 'TEST', rows: [{ title: 'Profile', id: '.profile' }] }] })
      }]
    }
  });
  assert.equal(f.relays.length, 1);
  const context = f.relays[0].payload.interactiveMessage.contextInfo;
  assert.match(context.stanzaId, /^OCARLIZ-FR-/);
  assert.equal(context.quotedMessage.conversation, 'OCARLIZ BOT · custom');
});
