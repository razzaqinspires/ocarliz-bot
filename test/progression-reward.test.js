import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTaskReward } from '../src/systems/progression/reward-policy.js';
import { ProgressionRewardService } from '../src/services/progression-reward-service.js';

test('worker reward policy scales with complexity, capabilities and quality', () => {
  const basic = evaluateTaskReward({
    kind: 'command', capabilities: [], complexity: 1, quality: 3,
    dailyTaskCount: 1, repeatCount: 0, streakDays: 1
  });
  const advanced = evaluateTaskReward({
    kind: 'command', capabilities: ['network', 'render', 'performance'],
    complexity: 5, quality: 5, dailyTaskCount: 1, repeatCount: 0, streakDays: 7
  });

  assert.ok(advanced.xp > basic.xp);
  assert.ok(advanced.coins > basic.coins);
  assert.equal(advanced.breakdown.streakBonus, 8);
  assert.equal(advanced.breakdown.qualityBonus, 4);
});

test('first task, five-task milestone and streak bonuses are deterministic', () => {
  const first = evaluateTaskReward({ dailyTaskCount: 0, repeatCount: 0, streakDays: 1 });
  const fifth = evaluateTaskReward({ dailyTaskCount: 4, repeatCount: 4, streakDays: 3 });

  assert.equal(first.breakdown.firstTaskBonus, 10);
  assert.equal(fifth.breakdown.milestoneBonus, 8);
  assert.equal(fifth.breakdown.streakBonus, 4);
  assert.ok(fifth.breakdown.repeatMultiplier < 1);
});

function createDatabase(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    get(key, fallback = null) { return data.has(key) ? structuredClone(data.get(key)) : fallback; },
    async set(key, value) { data.set(key, structuredClone(value)); },
    raw(key) { return data.get(key); }
  };
}

test('progression rewards are idempotent and update XP, wallet and daily activity', async () => {
  const users = createDatabase({ user1: { id: 'user1', xp: 90, points: 0 } });
  const economy = createDatabase({ user1: { coins: 10, escrow: 0 } });
  const databases = { get(name) { return name === 'users' ? users : name === 'economy' ? economy : null; } };
  const policyManager = { evaluateTaskReward: async input => evaluateTaskReward(input) };
  const service = new ProgressionRewardService({ databases, policyManager, timezone: 'Asia/Jakarta' });

  const first = await service.award({
    userId: 'user1',
    eventId: 'message-unique-1',
    plugin: { name: 'search', capabilities: ['network'], complexity: 3 },
    quality: 4
  });
  const afterFirst = users.raw('user1');
  const walletAfterFirst = economy.raw('user1');
  const duplicate = await service.award({
    userId: 'user1',
    eventId: 'message-unique-1',
    plugin: { name: 'search', capabilities: ['network'], complexity: 3 },
    quality: 4
  });

  assert.equal(first.duplicate, false);
  assert.ok(first.reward.xp > 0);
  assert.ok(first.reward.coins > 0);
  assert.equal(afterFirst.xp, 90 + first.reward.xp);
  assert.equal(afterFirst.progressionDaily.taskCount, 1);
  assert.equal(walletAfterFirst.coins, 10 + first.reward.coins);
  assert.equal(duplicate.duplicate, true);
  assert.equal(users.raw('user1').xp, afterFirst.xp);
  assert.equal(economy.raw('user1').coins, walletAfterFirst.coins);
});

test('daily XP, coin and point caps are enforced', async () => {
  const users = createDatabase({ user1: { id: 'user1', xp: 0, points: 0 } });
  const economy = createDatabase({ user1: { coins: 0, escrow: 0 } });
  const databases = { get(name) { return name === 'users' ? users : name === 'economy' ? economy : null; } };
  const policyManager = {
    async evaluateTaskReward() {
      return { xp: 500, coins: 80, points: 60, breakdown: {}, agent: 'test' };
    }
  };
  const service = new ProgressionRewardService({ databases, policyManager, timezone: 'Asia/Jakarta' });

  const first = await service.award({ userId: 'user1', eventId: 'cap-1' });
  const second = await service.award({ userId: 'user1', eventId: 'cap-2' });

  assert.equal(first.reward.xp, 300);
  assert.equal(first.reward.coins, 80);
  assert.equal(first.reward.points, 30);
  assert.equal(second.reward.xp, 0);
  assert.equal(second.reward.coins, 20);
  assert.equal(second.reward.points, 0);
  assert.equal(users.raw('user1').progressionDaily.xp, 300);
  assert.equal(users.raw('user1').progressionDaily.points, 30);
  assert.equal(economy.raw('user1').coins, 100);
});


test('equipped equipment modifiers apply positive buffs and downside penalties before daily caps', async () => {
  const users = createDatabase({ user1: { id: 'user1', xp: 0, points: 0 } });
  const economy = createDatabase({ user1: { coins: 0, escrow: 0 } });
  const databases = { get(name) { return name === 'users' ? users : name === 'economy' ? economy : null; } };
  const policyManager = {
    async evaluateTaskReward() {
      return { xp: 100, coins: 100, points: 10, breakdown: {}, agent: 'test' };
    }
  };
  const inventory = {
    getRewardModifiers() {
      return { xpPct: 25, coinsPct: -50, pointsPct: 50, sources: [{ itemId: 'itm_001' }], activeCount: 0 };
    }
  };
  const service = new ProgressionRewardService({ databases, policyManager, inventory, timezone: 'Asia/Jakarta' });
  const result = await service.award({ userId: 'user1', eventId: 'equipment-modifiers-1' });
  assert.equal(result.reward.xp, 125);
  assert.equal(result.reward.coins, 50);
  assert.equal(result.reward.points, 15);
  assert.equal(result.reward.equipmentModifiers.coinsPct, -50);
  assert.equal(users.raw('user1').lastProgressionReward.equipmentModifiers.xpPct, 25);
});
