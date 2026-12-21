import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProgression,
  levelFromXp,
  rankDetailsForLevel,
  rankForLevel,
  xpForLevel
} from '../src/systems/progression/index.js';

test('XP thresholds preserve the existing progression curve', () => {
  assert.equal(xpForLevel(1), 100);
  assert.equal(xpForLevel(2), 254);
  assert.equal(xpForLevel(3), 440);
});

test('levelFromXp returns stable level, remainder, threshold and progress fields', () => {
  assert.deepEqual(levelFromXp(0), {
    level: 1, currentXp: 0, nextLevelXp: 100, progress: 0, totalXp: 0
  });
  assert.deepEqual(levelFromXp(99), {
    level: 1, currentXp: 99, nextLevelXp: 100, progress: 99, totalXp: 99
  });
  assert.deepEqual(levelFromXp(100), {
    level: 2, currentXp: 0, nextLevelXp: 254, progress: 0, totalXp: 100
  });
});

test('XP normalization rejects negative and non-finite values safely', () => {
  assert.equal(levelFromXp(-50).totalXp, 0);
  assert.equal(levelFromXp(Number.NaN).totalXp, 0);
  assert.equal(levelFromXp(Number.POSITIVE_INFINITY).totalXp, 0);
});

test('rank boundaries are centralized and inclusive', () => {
  const cases = [
    [1, 'BRONZE'], [4, 'BRONZE'], [5, 'SILVER'], [14, 'SILVER'],
    [15, 'GOLD'], [29, 'GOLD'], [30, 'PLATINUM'], [49, 'PLATINUM'],
    [50, 'DIAMOND'], [74, 'DIAMOND'], [75, 'MYTHIC'], [99, 'MYTHIC'],
    [100, 'SINGULARITY'], [1000, 'SINGULARITY']
  ];
  for (const [level, expected] of cases) {
    assert.equal(rankForLevel(level), expected, 'level ' + level);
  }
});

test('rank details expose the next tier milestone', () => {
  assert.deepEqual(rankDetailsForLevel(4), {
    name: 'BRONZE', title: 'Novice', minLevel: 1, maxLevel: 4, nextRank: 'SILVER', nextRankLevel: 5
  });
  assert.deepEqual(rankDetailsForLevel(100), {
    name: 'SINGULARITY', title: 'Singularity', minLevel: 100, maxLevel: null, nextRank: null, nextRankLevel: null
  });
});

test('getProgression combines XP, level and rank from one source', () => {
  const progression = getProgression(100);
  assert.equal(progression.xp, 100);
  assert.equal(progression.totalXp, 100);
  assert.equal(progression.level, 2);
  assert.equal(progression.rank, 'BRONZE');
  assert.equal(progression.role, 'Novice');
  assert.equal(progression.rankInfo.nextRank, 'SILVER');
});
