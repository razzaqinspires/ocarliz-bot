import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

test('an outgoing self-chat reply is consumed once instead of becoming a new AI prompt', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  const responseText = 'Layanan AI utama dan fallback sedang tidak tersedia.';

  handler.rememberBotOutput(chatId, { text: responseText });

  const echo = {
    key: { remoteJid: chatId, id: 'bot-echo-id', fromMe: true },
    message: { conversation: responseText }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
});

test('ordinary user input is not suppressed as an outgoing bot echo', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  handler.rememberBotOutput(chatId, { text: 'Bot output' });

  const userMessage = {
    key: { remoteJid: chatId, id: 'user-id', fromMe: false },
    message: { conversation: 'Bot output' }
  };
  assert.equal(handler.consumeBotOutputEcho(userMessage), false);
});


test('an outbound self-chat message ID is consumed even when its echo payload is interactive', () => {
  const handler = new MessageHandler({});
  const chatId = '6281234567890@s.whatsapp.net';
  handler.rememberBotOutput(chatId, { text: 'Bot reply' });
  handler.rememberBotMessageId(chatId, 'BAE5-OUTBOUND-ID');

  const echo = {
    key: { remoteJid: chatId, id: 'BAE5-OUTBOUND-ID', fromMe: true },
    message: {
      interactiveMessage: {
        body: { text: 'Bot reply' },
        nativeFlowMessage: { buttons: [] }
      }
    }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
  const repeatedUserText = {
    key: { remoteJid: chatId, id: 'human-self-chat-message', fromMe: true },
    message: { conversation: 'Bot reply' }
  };
  assert.equal(handler.consumeBotOutputEcho(repeatedUserText), false);
});

test('an outgoing private message to another person is never classified as Ebot self-chat', async () => {
  const app = { config: { prefix: '.', prefixes: ['.'] } };
  const handler = new MessageHandler(app);
  const sock = { user: { id: '6281234567890:4@s.whatsapp.net', lid: '123456789012345@lid' } };
  const outgoing = {
    key: { remoteJid: '6289999999999@s.whatsapp.net', id: 'outbound-to-peer', fromMe: true },
    message: { conversation: 'Layanan AI utama sedang tidak tersedia.' }
  };

  // The guard returns before touching application services or entering AI/anti-spam.
  await assert.doesNotReject(() => handler.handleMessage(sock, outgoing));
});


test('group command anti-spam reads global controls in the command handler scope', async () => {
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'public', ebotEnabled: false };
      if (key === 'global') return { antiSpam: true };
      return fallback;
    }
  };
  const usersDb = { async set() {} };
  let antiSpamChecked = false;
  const app = {
    config: { prefix: '.', prefixes: ['.'] },
    logger: { error() {}, warn() {} },
    isOwner: () => false,
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return usersDb;
        if (name === 'jid-mappings') return { async set() {} };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: { async ensure() { return { xp: 0, energy: 100 }; } },
    groups: {
      async ensure() { return { antiSpam: true, botMuted: false }; },
      isAdmin() { return false; }
    },
    games: { get() { return null; } },
    moderation: {
      getPrivateBan: () => null,
      async moderateGroupMessage() { return false; },
      async checkGroupCommandSpam() {
        antiSpamChecked = true;
        return { blocked: true };
      }
    },
    registry: {
      get(name) {
        return name === 'ping' ? { name: 'ping', ownerOnly: false, groupOnly: false, adminOnly: false } : null;
      }
    }
  };
  const handler = new MessageHandler(app);
  const sock = {};
  const message = {
    key: {
      remoteJid: '120363012345678901@g.us',
      participant: '6281112223333@s.whatsapp.net',
      id: 'group-command-test',
      fromMe: false
    },
    pushName: 'Tester',
    message: { conversation: '.ping' }
  };

  await handler.handleMessage(sock, message);
  assert.equal(antiSpamChecked, true);
});

test('owner JavaScript eval is blocked in group chats before source execution', async () => {
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'self', ebotEnabled: true };
      if (key === 'global') return { antiSpam: false };
      return fallback;
    }
  };
  const usersDb = { async set() {} };
  const app = {
    config: { prefix: '.', prefixes: ['.'] },
    logger: { error() {}, warn() {} },
    isOwner: () => true,
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return usersDb;
        if (name === 'jid-mappings') return { async set() {} };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: { async ensure() { return { xp: 0, energy: 100 }; } },
    groups: {
      async ensure() { return { antiSpam: false, botMuted: false }; }
    },
    moderation: {
      getPrivateBan: () => null,
      async moderateGroupMessage() { return false; }
    }
  };
  const handler = new MessageHandler(app);
  let reply = null;
  const sock = {
    async sendMessage(chatId, content) {
      reply = { chatId, content };
      return {};
    }
  };
  const proofKey = '__ocarlizOwnerEvalGroupProof';
  delete globalThis[proofKey];
  const message = {
    key: {
      remoteJid: '120363012345678901@g.us',
      participant: '6281234567890@s.whatsapp.net',
      id: 'owner-eval-group-test',
      fromMe: false
    },
    pushName: 'Owner',
    message: { conversation: '=> globalThis.' + proofKey + ' = true' }
  };

  await handler.handleMessage(sock, message);

  assert.equal(globalThis[proofKey], undefined);
  assert.equal(reply?.chatId, '120363012345678901@g.us');
  assert.match(reply?.content?.text || '', /chat pribadi dengan bot/);
});


test('outgoing self-chat echo is suppressed when WhatsApp changes the PN/LID chat alias', () => {
  const handler = new MessageHandler({});
  const sentChatId = '123456789012345@lid';
  const responseText = 'OCARLIZ BOT response';
  const echoKey = handler.rememberBotOutput(sentChatId, { text: responseText });
  handler.rememberBotMessageId(sentChatId, 'BAE5-ALIAS-ID', echoKey);

  const echo = {
    key: {
      remoteJid: '6281234567890@s.whatsapp.net',
      remoteJidAlt: '123456789012345@lid',
      id: 'BAE5-ALIAS-ID',
      fromMe: true
    },
    message: { conversation: responseText }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.outboundEchoes.size, 0);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
});

test('owner eval delivers a long result in exactly one complete plain-text message', async () => {
  const handler = new MessageHandler({
    logger: { warn() {}, error() {} }
  });
  const sent = [];
  const sock = {
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return { key: { id: 'eval-result-id' } };
    }
  };
  const message = {
    key: { remoteJid: '6281234567890@s.whatsapp.net', id: 'eval-input-id' },
    message: {
      extendedTextMessage: {
        text: '=> "FULL-OUTPUT-" + "x".repeat(9000)',
        contextInfo: {
          stanzaId: 'quoted-id',
          quotedMessage: { interactiveMessage: { body: { text: 'Owner diagnostics' } } }
        }
      }
    }
  };
  const serialized = {
    chatId: '6281234567890@s.whatsapp.net',
    senderId: '6281234567890@s.whatsapp.net',
    senderPn: '6281234567890@s.whatsapp.net',
    pushName: 'Owner',
    text: '=> "FULL-OUTPUT-" + "x".repeat(9000)'
  };

  await handler._runOwnerEval(sock, message, serialized, {}, null, '"FULL-OUTPUT-" + "x".repeat(9000)');

  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, serialized.chatId);
  assert.equal(typeof sent[0].content.text, 'string');
  assert.ok(sent[0].content.text.startsWith('< EVAL OK'));
  assert.ok(sent[0].content.text.includes('FULL-OUTPUT-' + 'x'.repeat(9000)));
  assert.ok(sent[0].content.text.endsWith('< /EVAL >'));
  assert.equal(sent[0].options.quoted, message);
});


test('outgoing self-chat echo is suppressed when WhatsApp changes the PN/LID chat alias', () => {
  const handler = new MessageHandler({});
  const sentChatId = '123456789012345@lid';
  const responseText = 'OCARLIZ BOT response';
  const echoKey = handler.rememberBotOutput(sentChatId, { text: responseText });
  handler.rememberBotMessageId(sentChatId, 'BAE5-ALIAS-ID', echoKey);

  const echo = {
    key: {
      remoteJid: '6281234567890@s.whatsapp.net',
      remoteJidAlt: '123456789012345@lid',
      id: 'BAE5-ALIAS-ID',
      fromMe: true
    },
    message: { conversation: responseText }
  };

  assert.equal(handler.consumeBotOutputEcho(echo), true);
  assert.equal(handler.outboundEchoes.size, 0);
  assert.equal(handler.consumeBotOutputEcho(echo), false);
});

test('owner eval delivers a long result in exactly one complete plain-text message', async () => {
  const handler = new MessageHandler({
    logger: { warn() {}, error() {} }
  });
  const sent = [];
  const sock = {
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return { key: { id: 'eval-result-id' } };
    }
  };
  const message = {
    key: { remoteJid: '6281234567890@s.whatsapp.net', id: 'eval-input-id' },
    message: {
      extendedTextMessage: {
        text: '=> "FULL-OUTPUT-" + "x".repeat(9000)',
        contextInfo: {
          stanzaId: 'quoted-id',
          quotedMessage: { interactiveMessage: { body: { text: 'Owner diagnostics' } } }
        }
      }
    }
  };
  const serialized = {
    chatId: '6281234567890@s.whatsapp.net',
    senderId: '6281234567890@s.whatsapp.net',
    senderPn: '6281234567890@s.whatsapp.net',
    pushName: 'Owner',
    text: '=> "FULL-OUTPUT-" + "x".repeat(9000)'
  };

  await handler._runOwnerEval(sock, message, serialized, {}, null, '"FULL-OUTPUT-" + "x".repeat(9000)');

  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, serialized.chatId);
  assert.equal(typeof sent[0].content.text, 'string');
  assert.ok(sent[0].content.text.startsWith('< EVAL OK'));
  assert.ok(sent[0].content.text.includes('FULL-OUTPUT-' + 'x'.repeat(9000)));
  assert.ok(sent[0].content.text.endsWith('< /EVAL >'));
  assert.equal(sent[0].options.quoted, message);
});


test('owner eval resolves quoted LID participant to mapped PN for m.quoted', async () => {
  const quotedLid = '123456789012345@lid';
  const quotedPn = '6281234567890@s.whatsapp.net';
  const handler = new MessageHandler({
    logger: { warn() {}, error() {}, debug() {} },
    databases: {
      get(name) {
        assert.equal(name, 'jid-mappings');
        return {
          get(key) {
            assert.equal(key, quotedLid);
            return { lid: quotedLid, pn: quotedPn };
          }
        };
      }
    }
  });
  const sent = [];
  const sock = {
    async sendMessage(chatId, message) {
      sent.push({ chatId, message });
      return {};
    }
  };
  const message = {
    key: { remoteJid: '6281111111111@s.whatsapp.net', id: 'eval-quoted-input' },
    message: {
      extendedTextMessage: {
        text: '=> m.quoted.sender',
        contextInfo: {
          stanzaId: 'quoted-message-id',
          participant: quotedLid,
          quotedMessage: { conversation: 'quoted text' }
        }
      }
    }
  };
  const serialized = {
    chatId: '6281111111111@s.whatsapp.net',
    senderId: '6281111111111@s.whatsapp.net',
    senderPn: '6281111111111@s.whatsapp.net',
    pushName: 'Owner',
    text: '=> m.quoted.sender'
  };

  await handler._runOwnerEval(sock, message, serialized, {}, null, 'JSON.stringify({ sender: m.quoted.sender, participant: m.quoted.fakeObj.key.participant })');

  assert.equal(sent.length, 1);
  assert.ok(sent[0].message.text.includes(quotedPn));
  assert.ok(!sent[0].message.text.includes(quotedLid));
});



function ownerCliGroupFixture({ owner = true, botMuted = false, fromMe = false, text = '$ echo GROUP-CLI-OK' } = {}) {
  const groupId = '120363012345678901@g.us';
  const ownerPn = '6281234567890@s.whatsapp.net';
  const sent = [];
  const logs = [];
  const users = {
    get() { return null; },
    async set() {}
  };
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'self', ebotEnabled: true };
      if (key === 'global') return { antiSpam: false, autoReaction: false };
      return fallback;
    }
  };
  const app = {
    config: { prefix: '.', prefixes: ['.'], publicBaseUrl: 'https://ocarliz.invalid' },
    logger: {
      info(fields, message) { logs.push({ fields, message }); },
      warn() {},
      error() {},
      debug() {}
    },
    isOwner() { return owner; },
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return users;
        if (name === 'jid-mappings') return {
          get() { return null; },
          async set() {},
          async update() {}
        };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: {
      async ensure(id, name) {
        return { id, name, xp: 0, level: 1, energy: 100, coins: 0, points: 0 };
      }
    },
    groups: {
      async ensure() { return { id: groupId, botMuted, antiSpam: false }; },
      isAdmin() { return false; }
    },
    moderation: {
      getPrivateBan() { return null; },
      async moderateGroupMessage() { return false; },
      async checkGroupCommandSpam() { return { blocked: false }; }
    },
    games: { get() { return null; } }
  };
  const sock = {
    user: { id: '6289998887777@s.whatsapp.net' },
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return { key: { id: 'owner-cli-group-out-' + sent.length } };
    }
  };
  const message = {
    key: {
      remoteJid: groupId,
      participant: ownerPn,
      id: 'owner-cli-group-in-' + (fromMe ? 'from-me' : 'inbound') + '-' + text.length,
      fromMe
    },
    pushName: 'Owner',
    message: { conversation: text }
  };
  return { app, sock, message, sent, logs, groupId };
}

test('verified owner can run sandboxed dollar-prefixed Owner CLI in a group', async () => {
  const fixture = ownerCliGroupFixture();
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.ok(fixture.sent.some(item => item.chatId === fixture.groupId
    && item.content.text?.includes('OCARLIZ OWNER PROJECT CLI')));
  assert.ok(fixture.sent.some(item => item.chatId === fixture.groupId
    && item.content.text?.includes('GROUP-CLI-OK')));
  assert.ok(fixture.logs.some(item =>
    item.message === 'Owner CLI request received from WhatsApp'
      && item.fields.chatType === 'group'
  ));
});

test('non-owner cannot run Owner CLI from a group', async () => {
  const fixture = ownerCliGroupFixture({ owner: false });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 0);
});

test('group mute remains a hard gate for Owner CLI execution', async () => {
  const fixture = ownerCliGroupFixture({ botMuted: true });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 0);
});

test('outgoing fromMe group messages remain ignored and cannot invoke Owner CLI', async () => {
  const fixture = ownerCliGroupFixture({ fromMe: true });
  const handler = new MessageHandler(fixture.app);

  await handler.handleMessage(fixture.sock, fixture.message);

  assert.equal(fixture.sent.length, 0);
});
