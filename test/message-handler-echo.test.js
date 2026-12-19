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
