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
    assert.ok(energy.xp >= 0);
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
