import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

const GROUP_ID = '120363012345678901@g.us';
const OWNER_JID = '6281112223333@s.whatsapp.net';
const BOT_JID = '6289998887777@s.whatsapp.net';

function makeFixture({ owner = true, botMuted = false, text = '$ pwd' } = {}) {
  const sent = [];
  const logs = [];
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'self', ebotEnabled: true };
      if (key === 'global') return { antiSpam: false };
      return fallback;
    }
  };
  const app = {
    config: { prefix: '.', prefixes: ['.'], publicBaseUrl: 'https://ocarliz.invalid' },
    logger: {
      info(fields, message) { logs.push({ fields, message }); },
      warn() {},
      error() {}
    },
    isOwner() { return owner; },
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return { async set() {} };
        if (name === 'jid-mappings') return { async set() {}, async update() {} };
        throw new Error('Unexpected database: ' + name);
      }
    },
    groups: {
      async ensure() { return { id: GROUP_ID, botMuted, antiSpam: false }; },
      isAdmin() { return false; }
    },
    users: {
      async ensure(id, name) { return { id, name, xp: 0, energy: 100 }; }
    },
    moderation: {
      getPrivateBan() { return null; },
      async checkPrivateSpam() { return { blocked: false }; },
      async moderateGroupMessage() { return false; }
    },
    games: { get() { return null; } }
  };
  const sock = {
    user: { id: BOT_JID },
    async sendMessage(chatId, payload) {
      sent.push({ chatId, payload });
      return { key: { id: 'sent-' + sent.length } };
    }
  };
  const message = {
    key: {
      remoteJid: GROUP_ID,
      participant: OWNER_JID,
      id: 'owner-cli-group-test-' + text.slice(0, 8).replace(/\W/g, ''),
      fromMe: false
    },
    pushName: 'Owner',
    message: { conversation: text }
  };
  return { app, sock, message, sent, logs };
}

test('verified owner can run the sandboxed dollar-prefixed Owner CLI in a group', async () => {
  const fixture = makeFixture({ text: '$ pwd' });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.ok(fixture.sent.length > 0);
  assert.ok(fixture.sent.every(entry => entry.chatId === GROUP_ID));
  assert.ok(fixture.sent.some(entry => /OCARLIZ OWNER PROJECT CLI/.test(entry.payload.text || '')));
  assert.ok(fixture.logs.some(entry =>
    entry.message === 'Owner CLI request received from WhatsApp'
      && entry.fields.chatType === 'group'
  ));
});

test('non-owner cannot access Owner CLI from a group', async () => {
  const fixture = makeFixture({ owner: false, text: '$ pwd' });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 0);
});

test('JavaScript eval remains restricted to private chats in groups', async () => {
  const fixture = makeFixture({ text: '=> process.version' });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 1);
  assert.match(fixture.sent[0].payload.text, /Owner eval hanya boleh digunakan melalui chat pribadi/);
});

test('group mute remains a hard gate for Owner CLI execution', async () => {
  const fixture = makeFixture({ botMuted: true, text: '$ pwd' });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 0);
});
