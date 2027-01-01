import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageHandler } from '../src/events/message-handler.js';
import aichatPlugin from '../src/plugins/owner/aichat.js';
import premiumAiPlugin from '../src/plugins/user/premiumai.js';
import { getAiChatPolicy } from '../src/services/ai-chat-control.js';

function makeApp({ aiChatEnabled = false, omitAiChatSetting = false, aiChatPrivateEnabled, aiChatGroupOverrides } = {}) {
  const globalSettings = { antiSpam: false };
  if (!omitAiChatSetting) globalSettings.aiChatEnabled = aiChatEnabled;
  if (typeof aiChatPrivateEnabled === 'boolean') globalSettings.aiChatPrivateEnabled = aiChatPrivateEnabled;
  if (aiChatGroupOverrides) globalSettings.aiChatGroupOverrides = structuredClone(aiChatGroupOverrides);
  const records = new Map();
  let aiCalls = 0;
  const ownerConfig = {
    get(key, fallback) {
      if (key === 'global') return globalSettings;
      if (key === 'access-mode') return { mode: 'public', ebotEnabled: false };
      return fallback;
    },
    async set(key, value) {
      if (key === 'global') Object.assign(globalSettings, structuredClone(value));
    }
  };
  const app = {
    config: { prefix: '.', prefixes: ['.', '!', '#', '/'] },
    logger: { error() {}, warn() {}, info() {} },
    isOwner: () => false,
    databases: {
      get(name) {
        if (name === 'owner-config') return ownerConfig;
        if (name === 'users') return { async set(key, value) { records.set(key, structuredClone(value)); } };
        if (name === 'jid-mappings') return { async set() {} };
        throw new Error('Unexpected database: ' + name);
      }
    },
    users: {
      async ensure(id, name) {
        return { id, name, xp: 0, energy: 100 };
      },
      async addXp(id, amount) {
        const user = records.get(id) || { id, xp: 0, energy: 100 };
        user.xp += amount;
        records.set(id, user);
        return user;
      },
      async getStatus(id) {
        return records.get(id) || { id, xp: 0, energy: 100 };
      }
    },
    groups: {
      async ensure() { return { botMuted: false, antiSpam: false }; },
      isAdmin() { return false; }
    },
    moderation: {
      getPrivateBan() { return null; },
      async checkPrivateSpam() { return { blocked: false }; },
      async moderateGroupMessage() { return false; }
    },
    games: { get() { return null; } },
    ai: {
      async chat() { aiCalls++; return 'AI response'; },
      async chatPremium() { aiCalls++; return 'Premium response'; }
    },
    energy: {
      async preview() { return { allowed: true, decision: { energyCost: 0 }, available: 100 }; },
      async commit() { return { energy: 100 }; }
    },
    policyManager: { async evaluateAiTurn() { return { quality: 3, mood: 'calm' }; } },
    progressionRewards: {
      async award({ userId }) {
        const user = records.get(userId) || { id: userId, xp: 0, energy: 100 };
        records.set(userId, user);
        return { user, reward: { xp: 0, coins: 0, points: 0, levelUp: false } };
      }
    },
    levelNotifications: { async notify() {} },
    leaderboard: { async hit() {} },
    get aiCalls() { return aiCalls; }
  };
  return { app, globalSettings };
}

function inboundPrivateMessage(id = 'private-ai-test') {
  return {
    key: { remoteJid: '6281112223333@s.whatsapp.net', id, fromMe: false },
    pushName: 'Tester',
    message: { conversation: 'Halo Ocarliz, bantu saya.' }
  };
}

function inboundMentionedGroupMessage(id = 'group-ai-test', groupJid = '120363012345678901@g.us') {
  const botJid = '6289998887777@s.whatsapp.net';
  return {
    key: {
      remoteJid: groupJid,
      participant: '6281112223333@s.whatsapp.net',
      id,
      fromMe: false
    },
    pushName: 'Tester',
    message: {
      extendedTextMessage: {
        text: 'Halo bot, tolong bantu.',
        contextInfo: { mentionedJid: [botJid] }
      }
    }
  };
}

test('owner aichat command persists global OFF and ON states', async () => {
  const { app, globalSettings } = makeApp({ aiChatEnabled: true });
  let lastReply = '';
  const ctx = {
    app,
    args: ['off'],
    prefix: '.',
    senderId: 'owner@s.whatsapp.net',
    async reply(text) { lastReply = text; }
  };

  await aichatPlugin.execute(ctx);
  assert.equal(globalSettings.aiChatEnabled, false);
  assert.match(lastReply, /DINONAKTIFKAN/);

  ctx.args = ['on'];
  await aichatPlugin.execute(ctx);
  assert.equal(globalSettings.aiChatEnabled, true);
  assert.match(lastReply, /DIAKTIFKAN/);
});

test('global AI OFF silently blocks automatic AI responses in private chats', async () => {
  const { app } = makeApp({ aiChatEnabled: false });
  const handler = new MessageHandler(app);
  const sock = { user: { id: '6289998887777@s.whatsapp.net' } };

  await handler.handleMessage(sock, inboundPrivateMessage());
  assert.equal(app.aiCalls, 0);
});

test('global AI OFF silently blocks mention-triggered AI responses in groups', async () => {
  const { app } = makeApp({ aiChatEnabled: false });
  const handler = new MessageHandler(app);
  const sock = { user: { id: '6289998887777@s.whatsapp.net' } };

  await handler.handleMessage(sock, inboundMentionedGroupMessage());
  assert.equal(app.aiCalls, 0);
});

test('premium AI does not start model work while the global switch is OFF', async () => {
  const { app } = makeApp({ aiChatEnabled: false });
  let reply = '';
  const ctx = {
    app,
    args: ['Rancang sistem modular'],
    query: 'Rancang sistem modular',
    senderId: 'premium-user',
    async reply(text) { reply = text; }
  };

  await premiumAiPlugin.execute(ctx);
  assert.equal(app.aiCalls, 0);
  assert.match(reply, /dinonaktifkan secara global/);
});

test('global AI defaults to ON for existing installations without a saved value', async () => {
  const { app } = makeApp({ omitAiChatSetting: true });
  const db = app.databases.get('owner-config');
  assert.notEqual(db.get('global', {}).aiChatEnabled, false);
});

test('missing global AI setting preserves automatic private-chat responses', async () => {
  const { app } = makeApp({ omitAiChatSetting: true });
  const handler = new MessageHandler(app);
  const sock = {
    user: { id: '6289998887777@s.whatsapp.net' },
    async sendMessage() { return {}; }
  };

  await handler.handleMessage(sock, inboundPrivateMessage('legacy-default-ai-test'));
  assert.equal(app.aiCalls, 1);
});


test('aichat group off only disables the group where the owner runs it', async () => {
  const { app, globalSettings } = makeApp({ aiChatEnabled: true });
  let reply = '';
  const ctx = {
    app,
    args: ['group', 'off'],
    prefix: '.',
    chatId: '120363012345678901@g.us',
    serialized: { isGroup: true },
    senderId: 'owner@s.whatsapp.net',
    async reply(text) { reply = text; }
  };

  await aichatPlugin.execute(ctx);
  assert.equal(globalSettings.aiChatGroupOverrides[ctx.chatId], false);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: ctx.chatId, isGroup: true }).enabled, false);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: '120363099999999999@g.us', isGroup: true }).enabled, true);
  assert.match(reply, /GRUP INI/);
  assert.match(reply, /NONAKTIF/);
});

test('aichat group on and reset restore the scoped policy', async () => {
  const { app, globalSettings } = makeApp({
    aiChatEnabled: true,
    aiChatGroupOverrides: { '120363012345678901@g.us': false }
  });
  const ctx = {
    app,
    args: ['group', 'on'],
    prefix: '.',
    chatId: '120363012345678901@g.us',
    serialized: { isGroup: true },
    senderId: 'owner@s.whatsapp.net',
    async reply() {}
  };

  await aichatPlugin.execute(ctx);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: ctx.chatId, isGroup: true }).enabled, true);

  ctx.args = ['group', 'reset'];
  await aichatPlugin.execute(ctx);
  assert.equal(Object.hasOwn(globalSettings.aiChatGroupOverrides, ctx.chatId), false);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: ctx.chatId, isGroup: true }).enabled, true);
});

test('aichat private off disables every DM without changing group AI', async () => {
  const { app, globalSettings } = makeApp({ aiChatEnabled: true });
  const ctx = {
    app,
    args: ['private', 'off'],
    prefix: '.',
    chatId: '6281112223333@s.whatsapp.net',
    serialized: { isGroup: false },
    senderId: 'owner@s.whatsapp.net',
    async reply() {}
  };

  await aichatPlugin.execute(ctx);
  assert.equal(globalSettings.aiChatPrivateEnabled, false);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: ctx.chatId, isGroup: false }).enabled, false);
  assert.equal(getAiChatPolicy(globalSettings, { chatId: '120363012345678901@g.us', isGroup: true }).enabled, true);
});

test('explicit private scope remains private when command is invoked in a group', () => {
  const settings = {
    aiChatEnabled: true,
    aiChatPrivateEnabled: true,
    aiChatGroupOverrides: { '120363012345678901@g.us': false }
  };
  assert.equal(getAiChatPolicy(settings, {
    chatId: '120363012345678901@g.us',
    isGroup: false
  }).enabled, true);
});

test('global OFF overrides private or group ON overrides', () => {
  const settings = {
    aiChatEnabled: false,
    aiChatPrivateEnabled: true,
    aiChatGroupOverrides: { '120363012345678901@g.us': true }
  };
  assert.equal(getAiChatPolicy(settings, { chatId: '6281112223333@s.whatsapp.net' }).enabled, false);
  assert.equal(getAiChatPolicy(settings, { chatId: '120363012345678901@g.us', isGroup: true }).enabled, false);
});

test('message handler applies only the current group override', async () => {
  const { app } = makeApp({
    aiChatEnabled: true,
    aiChatGroupOverrides: { '120363012345678901@g.us': false }
  });
  const handler = new MessageHandler(app);
  const sock = {
    user: { id: '6289998887777@s.whatsapp.net' },
    async sendMessage() { return {}; }
  };

  await handler.handleMessage(sock, inboundMentionedGroupMessage('disabled-group-ai', '120363012345678901@g.us'));
  assert.equal(app.aiCalls, 0);
  await handler.handleMessage(sock, inboundMentionedGroupMessage('enabled-group-ai', '120363099999999999@g.us'));
  assert.equal(app.aiCalls, 1);
});

test('private channel OFF does not block group AI', async () => {
  const { app } = makeApp({ aiChatEnabled: true, aiChatPrivateEnabled: false });
  const handler = new MessageHandler(app);
  const sock = {
    user: { id: '6289998887777@s.whatsapp.net' },
    async sendMessage() { return {}; }
  };

  await handler.handleMessage(sock, inboundPrivateMessage('disabled-private-ai'));
  assert.equal(app.aiCalls, 0);
  await handler.handleMessage(sock, inboundMentionedGroupMessage('group-still-enabled'));
  assert.equal(app.aiCalls, 1);
});

test('premium AI honors a private-scope OFF override', async () => {
  const { app } = makeApp({ aiChatEnabled: true, aiChatPrivateEnabled: false });
  let reply = '';
  const ctx = {
    app,
    args: ['Rancang sistem modular'],
    query: 'Rancang sistem modular',
    senderId: 'premium-user',
    chatId: '6281112223333@s.whatsapp.net',
    serialized: { isGroup: false },
    async reply(text) { reply = text; }
  };

  await premiumAiPlugin.execute(ctx);
  assert.equal(app.aiCalls, 0);
  assert.match(reply, /dinonaktifkan untuk pesan pribadi/);
});
