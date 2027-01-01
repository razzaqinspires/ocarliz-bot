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
    databases: { get(name) { return name === 'quest-state' ? questState : users; } },
    canvas: { async questJournal(payload) { app.questCanvasPayload = payload; return Buffer.from('quest-dashboard-test-png'); } }
  };
  return { engine, app };
}

function assertQuestListButton(response) {
  const buttons = response?.options?.nativeButtons;
  assert.ok(Array.isArray(buttons), 'Quest response must expose nativeButtons');
  const listButton = buttons.find(button => button.name === 'single_select');
  assert.ok(listButton, 'Quest response must include a single_select button');
  const params = JSON.parse(listButton.buttonParamsJson);
  assert.equal(params.title, 'Buka Quest Journal');
  assert.ok(Array.isArray(params.sections) && params.sections.length >= 2);
  const rows = params.sections.flatMap(section => section.rows || []);
  assert.equal(rows.length, 10, 'WhatsApp single_select list must stay within the ten-row client limit');
  assert.deepEqual(params.sections.map(section => section.highlight_label), ['Aktif', 'Progress', 'Komunitas']);
  assert.ok(params.sections.every(section => typeof section.highlight_label === 'string' && section.highlight_label.length > 0));
  for (const row of rows) {
    assert.ok(row.title.startsWith('.'), 'Button label must start with a dot: ' + row.title);
    assert.equal(row.id, row.title, 'Button ID must match its dotted command label');
    assert.ok(row.description?.length > 12, 'Every row must have a useful explanatory description');
    assert.ok(row.header?.length > 4, 'Every row must include a secondary header label');
  }
  return rows.map(row => row.id);
}

function context(app, args, group = null) {
  const responses = [];
  return {
    ctx: {
      app,
      args,
      group,
      chatId: group ? 'group@g.us' : 'u1@s.whatsapp.net',
      senderId: 'u1',
      senderName: 'Player One',
      async reply(message, options) {
        const response = { message, options };
        responses.push(response);
        return response;
      }
    },
    readResponse: () => responses.at(-1) || null,
    readResponses: () => responses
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
    assertQuestListButton(target.readResponse());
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
  const commandIds = assertQuestListButton(help.readResponse());
  for (const command of [
    '.quest daily', '.quest weekly', '.quest achievements',
    '.quest chain', '.quest rewards', '.quest stats', '.quest group',
    '.quest catalog daily', '.quest catalog weekly', '.quest help'
  ]) {
    assert.ok(commandIds.includes(command), 'Missing quest menu command: ' + command);
  }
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
  assertQuestListButton(privateChat.readResponse());

  const groupChat = context(app, ['group'], {});
  await questPlugin.execute(groupChat.ctx);
  assert.match(groupChat.readResponse().message, /COMMUNITY CONTRIBUTION BOARD/);
  assert.match(groupChat.readResponse().message, /Player One/);
  assertQuestListButton(groupChat.readResponse());
});


test('.quest overview sends one combined image, body, footer and highlighted native list', async () => {
  const { app } = setup();
  const target = context(app, []);
  await questPlugin.execute(target.ctx);
  const [message] = target.readResponses();

  assert.equal(target.readResponses().length, 1, 'Quest overview must be delivered in one message');
  assert.deepEqual(message.options.image, Buffer.from('quest-dashboard-test-png'));
  assert.match(message.message, /OCARLIZ QUEST JOURNAL/);
  assert.match(message.message, /DAILY · 0\/3/);
  assert.match(message.message, /WEEKLY · 0\/3/);
  assert.match(message.message, /WORK CHAIN/);
  assert.match(message.message, /ACHIEVEMENT PROGRESS/);
  assert.match(message.message, /LIVE PROGRESSION SNAPSHOT/);
  assert.equal(app.questCanvasPayload.name, 'Player One');
  assert.equal(app.questCanvasPayload.timezone, 'Asia/Jakarta');
  assert.ok(Array.isArray(app.questCanvasPayload.daily.quests));
  assert.ok(Array.isArray(app.questCanvasPayload.weekly.quests));
  assert.equal(app.questCanvasPayload.totalAchievementCount, 13);
  assertQuestListButton(message);
  assert.equal(message.options.footer, 'OCARLIZ BOT · QUEST JOURNAL');
});
