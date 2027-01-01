import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';

test('owner-only private command resolves LID routing through PN alternate before authorization', async () => {
  const ownerPn = '6281234567890@s.whatsapp.net';
  const ownerLid = '10218448650384@lid';
  let executed = false;
  let receivedSenderId = null;
  const user = {
    id: ownerPn,
    name: 'Owner',
    xp: 0,
    level: 1,
    energy: 100,
    coins: 0,
    points: 0,
    aiCloseness: 0,
    totalMessages: 0
  };
  const records = new Map([[ownerPn, user]]);
  const usersDb = {
    get(key) { return records.get(key) || null; },
    async set(key, value) { records.set(key, structuredClone(value)); }
  };
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'self', ebotEnabled: true };
      if (key === 'global') return { antiSpam: false, autoReaction: false };
      return fallback;
    }
  };
  const plugin = {
    name: 'keymaster',
    ownerOnly: true,
    groupOnly: false,
    adminOnly: false,
    async execute(ctx) {
      executed = true;
      receivedSenderId = ctx.senderId;
    }
  };
  const app = {
    config: { prefix: '.', prefixes: ['.'], autoReactionDefault: false },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    isOwner(senderId, senderPn) {
      return [senderId, senderPn].includes(ownerPn);
    },
    contacts: { async upsert() {} },
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return usersDb;
        if (name === 'jid-mappings') return {
          get() { return null; },
          async set() {},
          async update() {}
        };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: { async ensure() { return structuredClone(user); } },
    moderation: { getPrivateBan() { return null; } },
    registry: { get(name) { return name === 'keymaster' ? plugin : null; } },
    leaderboard: { async hit() {} },
    energy: {
      async apply() { return { allowed: true, user: structuredClone(user), decision: { energyCost: 0 }, available: 100 }; }
    },
    progressionRewards: null,
    questEngine: null,
    games: { get() { return null; } }
  };
  const handler = new MessageHandler(app);
  const message = {
    key: {
      remoteJid: ownerLid,
      remoteJidAlt: ownerPn,
      id: 'owner-command-through-lid',
      fromMe: false
    },
    pushName: 'Owner',
    message: { conversation: '.keymaster' }
  };

  await handler.handleMessage({}, message);

  assert.equal(executed, true);
  assert.equal(receivedSenderId, ownerPn);
});


test('owner eval sent from the bot account to another private chat executes as owner and replies to that chat', async () => {
  const ownerPn = '6281234567890@s.whatsapp.net';
  const recipientPn = '6289999999999@s.whatsapp.net';
  const user = {
    id: ownerPn, name: 'Owner', xp: 0, level: 1, energy: 100,
    coins: 0, points: 0, aiCloseness: 0, totalMessages: 0
  };
  const usersDb = {
    get() { return structuredClone(user); },
    async set() {}
  };
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'access-mode') return { mode: 'self', ebotEnabled: true };
      if (key === 'global') return { antiSpam: false };
      return fallback;
    }
  };
  let menuOwner = false;
  const menuPlugin = {
    name: 'menu',
    ownerOnly: false,
    hidden: false,
    async execute(ctx) {
      menuOwner = ctx.isOwner;
      await ctx.reply('MENU_OWNER_OK');
    }
  };
  const app = {
    config: { prefix: '.', prefixes: ['.'], publicBaseUrl: '' },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    isOwner() {
      return false;
    },
    contacts: { async upsert() {} },
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return usersDb;
        if (name === 'jid-mappings') return { get() { return null; }, async set() {}, async update() {} };
        if (name === 'payment-setup-sessions') return { get() { return null; } };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: { async ensure() { return structuredClone(user); } },
    moderation: { getPrivateBan() { return null; } },
    registry: {
      get(name) { return name === 'menu' ? menuPlugin : null; }
    },
    leaderboard: { async hit() {} },
    energy: {
      async apply() {
        return { allowed: true, user: structuredClone(user), decision: { energyCost: 0 }, available: 100 };
      }
    },
    progressionRewards: null,
    questEngine: null,
    games: { get() { return null; } }
  };
  const handler = new MessageHandler(app);
  const sent = [];
  const sock = {
    user: { id: ownerPn },
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      return { key: { id: 'owner-eval-result' } };
    }
  };
  const message = {
    key: {
      remoteJid: recipientPn,
      id: 'owner-eval-outbound',
      fromMe: true
    },
    pushName: 'Owner',
    message: {
      extendedTextMessage: {
        text: '=> JSON.stringify({ chat: m.chat, sender: m.sender, quotedSender: m.quoted?.sender })',
        contextInfo: {
          stanzaId: 'peer-quoted-message',
          quotedMessage: { conversation: 'Pesan pengguna yang dikutip' }
        }
      }
    }
  };

  await handler.handleMessage(sock, message);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, recipientPn);
  assert.match(sent[0].content.text, new RegExp(recipientPn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(sent[0].content.text.includes('"sender":"' + ownerPn + '"'));
  assert.ok(sent[0].content.text.includes('"quotedSender":"' + recipientPn + '"'));

  // Owner CLI from the bot account must work even when app.isOwner() does not
  // match the transport identity; its result and progress stay in the target chat.
  const cliMessage = {
    key: { remoteJid: recipientPn, id: 'owner-cli-outbound', fromMe: true },
    pushName: 'Owner',
    message: { conversation: '$ ls' }
  };
  await handler.handleMessage(sock, cliMessage);
  assert.ok(sent.some(item => item.chatId === recipientPn
    && item.content.text?.includes('OCARLIZ OWNER PROJECT CLI')));

  // Ordinary prefixed commands such as .menu are also owner actions when
  // manually sent from the connected bot account to a private recipient.
  const menuMessage = {
    key: { remoteJid: recipientPn, id: 'owner-menu-outbound', fromMe: true },
    pushName: 'Owner',
    message: { conversation: '.menu' }
  };
  await handler.handleMessage(sock, menuMessage);
  assert.equal(menuOwner, true);
  assert.ok(sent.some(item => item.chatId === recipientPn && item.content.text === 'MENU_OWNER_OK'));
});
