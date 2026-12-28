import test from 'node:test';
import assert from 'node:assert/strict';
import questPlugin from '../src/plugins/user/quest.js';
import { QuestEngine } from '../src/services/quest-engine.js';

class DB {
  constructor(initial = {}) {
    this.records = new Map(Object.entries(initial));
  }

  get(key, fallback) {
    return this.records.has(key) ? structuredClone(this.records.get(key)) : fallback;
  }

  async set(key, value) {
    this.records.set(key, structuredClone(value));
  }
}

function setup() {
  const questState = new DB();
  const users = new DB({ u1: { name: 'Player One' } });
  const engine = new QuestEngine({
    databases: { get(name) { return name === 'quest-state' ? questState : users; } },
    progressionRewards: null,
    timezone: 'Asia/Jakarta',
    now: () => Date.parse('2026-12-28T06:00:00Z')
  });
  const app = {
    questEngine: engine,
    config: { timezone: 'Asia/Jakarta' },
    databases: { get(name) { return name === 'quest-state' ? questState : users; } }
  };
  return { engine, app };
}

function context(app, args, group = null) {
  let response = null;
  return {
    ctx: {
      app,
      args,
      group,
      chatId: group ? 'group@g.us' : 'u1@s.whatsapp.net',
      senderId: 'u1',
      senderName: 'Player One',
      async reply(message, options) {
        response = { message, options };
        return response;
      }
    },
    readResponse: () => response
  };
}

test('quest daily, weekly and chain views render structured information', async () => {
  const { app } = setup();

  for (const [args, expected] of [
    [['daily'], 'DAILY QUESTS'],
    [['weekly'], 'WEEKLY QUESTS'],
    [['chain'], 'WORK CHAIN PROTOCOL'],
    [['achievements'], 'ACHIEVEMENT ARCHIVE']
  ]) {
    const target = context(app, args);
    await questPlugin.execute(target.ctx);
    assert.match(target.readResponse().message, new RegExp(expected));
    assert.ok(Array.isArray(target.readResponse().options.quickReplies));
  }
});

test('quest catalog and help commands expose their supported subcommands', async () => {
  const { app } = setup();

  const catalog = context(app, ['catalog', 'daily']);
  await questPlugin.execute(catalog.ctx);
  assert.match(catalog.readResponse().message, /QUEST CATALOG · DAILY/);
  assert.match(catalog.readResponse().message, /Kandidat tersedia:/);

  const help = context(app, ['help']);
  await questPlugin.execute(help.ctx);
  assert.match(help.readResponse().message, /\.quest rewards/);
  assert.match(help.readResponse().message, /\.quest group/);
});

test('quest group view is restricted to groups and shows weekly leaderboard', async () => {
  const { app, engine } = setup();
  await engine.recordContribution({
    userId: 'u1',
    groupId: 'group@g.us',
    eventId: 'group-event-1',
    textLength: 30
  });

  const privateChat = context(app, ['group']);
  await questPlugin.execute(privateChat.ctx);
  assert.match(privateChat.readResponse().message, /hanya tersedia di dalam grup/);

  const groupChat = context(app, ['group'], {});
  await questPlugin.execute(groupChat.ctx);
  assert.match(groupChat.readResponse().message, /COMMUNITY CONTRIBUTION BOARD/);
  assert.match(groupChat.readResponse().message, /Player One/);
});
