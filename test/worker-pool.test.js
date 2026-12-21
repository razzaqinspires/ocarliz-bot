import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkerPool } from '../src/workers/worker-pool.js';

const quiet = { info() {}, warn() {}, error() {} };

test('policy worker chooses stable low-latency ping cooldown and dynamic energy decision', async () => {
  const pool = new WorkerPool({ size: 2, logger: quiet });
  try {
    await pool.start();
    const ping = await pool.run('command-policy', { name: 'ping', capabilities: [], complexity: 1 });
    assert.equal(ping.seconds, 3);
    const heavy = await pool.run('command-policy', { name: 'dashboard', capabilities: ['network', 'database-heavy'], complexity: 3 });
    assert.ok(heavy.seconds > ping.seconds);
    const energy = await pool.run('energy-decision', { kind: 'ai', text: 'Halo, apa kabar?', capabilities: ['ai'], systemLoad: 0.1 });
    assert.ok(energy.energyCost >= 0 && energy.energyCost <= 12);
    assert.equal(energy.xp, undefined, 'energy policy must not award XP before task completion');
    const free = await pool.run('energy-decision', { kind: 'command', text: '.status', capabilities: ['render'], freeEnergy: true });
    assert.equal(free.energyCost, 0);
    const reward = await pool.run('task-reward', { kind: 'command', capabilities: ['network', 'performance'], complexity: 4, quality: 5, dailyTaskCount: 0, repeatCount: 0, streakDays: 7 });
    assert.ok(reward.xp > 0);
    assert.ok(reward.coins > 0);
    assert.equal(reward.breakdown.firstTaskBonus, 10);
  } finally { await pool.close(); }
});
test('worker pool rejects non-cloneable payloads without losing the worker', async () => {
  const pool = new WorkerPool({ size: 1, logger: quiet });
  try {
    await pool.start();
    await assert.rejects(
      pool.run('command-policy', { name: 'invalid', callback: () => {} }),
      /clone|DataCloneError/i
    );
    const ping = await pool.run('command-policy', { name: 'ping', capabilities: [], complexity: 1 });
    assert.equal(ping.seconds, 3);
  } finally { await pool.close(); }
});
