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
