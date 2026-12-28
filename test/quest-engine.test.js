import test from 'node:test';
import assert from 'node:assert/strict';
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

function setup(options = {}) {
  const db = new DB(options.initial || {});
  const awards = [];
  let now = options.now ?? Date.parse('2026-12-21T05:00:00Z');
  let failNextReward = options.failNextReward ?? false;
  const progressionRewards = {
    async award(payload) {
      awards.push(structuredClone(payload));
      if (failNextReward) {
        failNextReward = false;
        throw new Error('simulated reward service outage');
      }
      return {
        duplicate: false,
        reward: { xp: 12, coins: 2, points: 1 }
      };
    }
  };
  const engine = new QuestEngine({
    databases: { get: () => db },
    progressionRewards,
    timezone: 'Asia/Jakarta',
    logger: { warn() {} },
    now: () => now
  });
  return {
    engine,
    db,
    awards,
    advance(milliseconds) { now += milliseconds; },
    setNow(timestamp) { now = timestamp; }
  };
}

async function completeWorkChain(engine, userId, prefix) {
  const sequence = ['command', 'ai', 'game', 'claim'];
  for (let index = 0; index < sequence.length; index += 1) {
    await engine.recordEvent({
      userId,
      eventId: prefix + '-' + index,
      kind: sequence[index],
      command: sequence[index] === 'command' ? 'ping' : '',
      metadata: { won: true }
    });
  }
}

test('daily and weekly quests select three stable objectives from expanded catalogs', async () => {
  const { engine } = setup();
  const first = await engine.getOverview('u');
  const second = await engine.getOverview('u');
  const catalog = QuestEngine.getCatalog();

  assert.equal(first.daily.quests.length, 3);
  assert.equal(first.weekly.quests.length, 3);
  assert.deepEqual(first.daily.quests.map(quest => quest.id), second.daily.quests.map(quest => quest.id));
  assert.deepEqual(first.weekly.quests.map(quest => quest.id), second.weekly.quests.map(quest => quest.id));
  assert.ok(catalog.daily.length >= 10);
  assert.ok(catalog.weekly.length >= 10);
  assert.ok(catalog.achievements.length >= 12);
  assert.equal(new Set(first.daily.quests.map(quest => quest.category)).size, 3);
  assert.equal(new Set(first.weekly.quests.map(quest => quest.category)).size, 3);
  assert.equal(first.dailySummary.total, 3);
  assert.equal(first.weeklySummary.percent, 0);
});

test('legacy quest state migrates without losing valid metrics or false completion state', async () => {
  const timestamp = Date.parse('2026-12-21T05:00:00Z');
  const { engine, db } = setup({
    now: timestamp,
    initial: {
      legacy: {
        daily: {
          key: '2026-12-21',
          metrics: { tasks: 2, commands: 1, uniqueCommands: ['ping'] },
          quests: [{ id: 'daily_tasks', progress: 2, completedAt: 123 }]
        },
        weekly: {
          key: '2026-W52',
          metrics: { tasks: 4 },
          quests: []
        },
        allTime: { tasks: 10, commands: 6, uniqueCommands: ['ping', 'menu'], questCompletions: 2 },
        achievements: [],
        recentEvents: ['old-event'],
        groupCooldowns: {},
        workChain: { steps: ['command', 'ai'], startedAt: timestamp - 10_000, lastAt: timestamp - 5_000, rewardDay: '' }
      }
    }
  });

  const overview = await engine.getOverview('legacy');
  const stored = db.get('legacy', {});

  assert.equal(stored.schemaVersion, 2);
  assert.equal(stored.allTime.tasks, 10);
  assert.equal(stored.allTime.questCompletions, 2);
  assert.equal(overview.daily.quests.find(quest => quest.id === 'daily_tasks').progress, 2);
  assert.equal(overview.daily.quests.find(quest => quest.id === 'daily_tasks').completedAt, 0);
  assert.deepEqual(overview.recentActivity, []);
  assert.deepEqual(overview.workChain.steps, ['command', 'ai']);
});

test('event identifiers prevent duplicate metric increments and duplicate rewards', async () => {
  const { engine, db, awards } = setup();
  await engine.recordEvent({ userId: 'u', eventId: 'command-1', kind: 'command', command: 'ping' });
  const duplicate = await engine.recordEvent({ userId: 'u', eventId: 'command-1', kind: 'command', command: 'ping' });

  assert.equal(duplicate.duplicate, true);
  assert.equal(db.get('u').allTime.commands, 1);
  assert.equal(db.get('u').allTime.tasks, 1);
  assert.equal(awards.filter(item => item.kind === 'achievement' && item.plugin.name === 'achievement-first_steps').length, 1);
});

test('work chain rewards once per local day but continues to accept subsequent chains', async () => {
  const { engine, awards } = setup();
  await completeWorkChain(engine, 'u', 'first-chain');
  let overview = await engine.getOverview('u');

  assert.equal(overview.allTime.workChains, 1);
  assert.equal(overview.workChain.steps.length, 0);
  assert.equal(overview.workChain.nextStep, 'command');
  assert.equal(awards.filter(item => item.kind === 'work-chain').length, 1);

  await completeWorkChain(engine, 'u', 'second-chain');
  overview = await engine.getOverview('u');

  assert.equal(overview.allTime.workChains, 2);
  assert.equal(overview.workChain.steps.length, 0);
  assert.equal(awards.filter(item => item.kind === 'work-chain').length, 1);

  await engine.recordEvent({ userId: 'u', eventId: 'third-chain-command', kind: 'command', command: 'ping' });
  assert.deepEqual((await engine.getOverview('u')).workChain.steps, ['command']);
});

test('work chain resets after its twelve-hour window expires', async () => {
  const { engine, advance } = setup();
  await engine.recordEvent({ userId: 'u', eventId: 'chain-command', kind: 'command', command: 'ping' });
  await engine.recordEvent({ userId: 'u', eventId: 'chain-ai', kind: 'ai' });

  advance(12 * 60 * 60 * 1000 + 1);
  const overview = await engine.getOverview('u');

  assert.deepEqual(overview.workChain.steps, []);
  assert.equal(overview.workChain.remainingMs, 0);
});

test('pending progression rewards retry safely after a temporary reward-service failure', async () => {
  const { engine, db } = setup({ failNextReward: true });
  await engine.recordEvent({ userId: 'u', eventId: 'first-task', kind: 'command', command: 'ping' });

  let overview = await engine.getOverview('u');
  assert.equal(overview.pendingRewardCount, 1);
  assert.equal(overview.rewardHistory.length, 0);

  overview = await engine.getOverview('u');
  assert.equal(overview.pendingRewardCount, 0);
  assert.equal(overview.rewardHistory.length, 1);
  assert.equal(overview.rewardHistory[0].kind, 'achievement');
  assert.equal(db.get('u').pendingRewards.length, 0);
});

test('daily and weekly period keys rotate using the configured timezone', async () => {
  const { engine, advance } = setup();
  const monday = await engine.getOverview('u');
  advance(24 * 60 * 60 * 1000);
  const tuesday = await engine.getOverview('u');

  assert.notEqual(monday.daily.key, tuesday.daily.key);
  assert.equal(monday.weekly.key, tuesday.weekly.key);

  advance(6 * 24 * 60 * 60 * 1000);
  const nextMonday = await engine.getOverview('u');
  assert.notEqual(tuesday.weekly.key, nextMonday.weekly.key);
});

test('group contribution cooldown, period boards, lifetime totals and milestone reward work', async () => {
  const { engine, awards, advance } = setup();
  for (let index = 0; index < 5; index += 1) {
    await engine.recordContribution({ userId: 'u', groupId: 'g', eventId: 'group-' + index, textLength: 30 });
    if (index < 4) advance(61_000);
  }

  const overview = await engine.getOverview('u');
  const stats = await engine.getGroupStats('g');
  const lifetime = await engine.getGroupLeaderboard('g', 5, 'allTime');
  const weekly = await engine.getGroupLeaderboard('g', 5, 'weekly');

  assert.equal(overview.allTime.groupContributions, 5);
  assert.equal(lifetime[0].contributions, 5);
  assert.equal(weekly[0].contributions, 5);
  assert.equal(stats.totalContributions, 5);
  assert.equal(stats.uniqueContributors, 1);
  assert.ok(awards.some(item => item.kind === 'community'));

  const throttled = await engine.recordContribution({ userId: 'u', groupId: 'g', eventId: 'too-soon', textLength: 30 });
  assert.equal(throttled.throttled, true);
});

test('concurrent contributions from different users are not lost in the group leaderboard', async () => {
  const { engine, db } = setup();
  await Promise.all(Array.from({ length: 20 }, (_, index) => engine.recordContribution({
    userId: 'u' + index,
    groupId: 'shared',
    eventId: 'shared-event-' + index,
    textLength: 24
  })));

  const group = db.get('group:shared', { contributions: {} });
  assert.equal(Object.values(group.contributions).reduce((sum, value) => sum + value, 0), 20);
  assert.equal(group.totalContributions, 20);
  assert.equal((await engine.getGroupLeaderboard('shared', 10)).length, 10);
});

test('duplicate group events do not increment personal or group totals twice', async () => {
  const { engine } = setup();
  await engine.recordContribution({ userId: 'u', groupId: 'g', eventId: 'same-group-event', textLength: 30 });
  const duplicate = await engine.recordContribution({ userId: 'u', groupId: 'g', eventId: 'same-group-event', textLength: 30 });

  assert.equal(duplicate.duplicate, true);
  assert.equal((await engine.getOverview('u')).allTime.groupContributions, 1);
  assert.equal((await engine.getGroupStats('g')).totalContributions, 1);
});

test('achievement overview exposes locked progress, categories and rarity metadata', async () => {
  const { engine } = setup();
  const overview = await engine.getOverview('u');

  assert.ok(Array.isArray(overview.achievementProgress));
  assert.ok(overview.achievementProgress.every(item =>
    typeof item.progress === 'number'
    && typeof item.unlocked === 'boolean'
    && typeof item.category === 'string'
    && typeof item.rarity === 'string'
  ));
  assert.equal(overview.pendingRewardCount, 0);
  assert.ok(Array.isArray(overview.rewardHistory));
  assert.ok(Array.isArray(overview.recentActivity));
});

test('unique command tracking is bounded and counts distinct command names', async () => {
  const { engine } = setup();
  for (let index = 0; index < 220; index += 1) {
    await engine.recordEvent({
      userId: 'u',
      eventId: 'unique-' + index,
      kind: 'command',
      command: 'cmd-' + index
    });
  }
  await engine.recordEvent({ userId: 'u', eventId: 'unique-repeat', kind: 'command', command: 'cmd-219' });

  const overview = await engine.getOverview('u');
  assert.equal(overview.allTime.uniqueCommands.length, 200);
  assert.equal(overview.allTime.commands, 221);
});

test('catalog output is detached from internal quest definitions', () => {
  const first = QuestEngine.getCatalog();
  first.daily[0].title = 'mutated title';
  const second = QuestEngine.getCatalog();

  assert.notEqual(second.daily[0].title, 'mutated title');
});
