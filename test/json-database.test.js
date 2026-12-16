import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JsonDatabase } from '../src/database/json-database.js';

const quiet = { info() {}, warn() {}, error() {} };

test('database retains multiple checkpoint generations and WAL replay', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-db-'));
  try {
    const first = new JsonDatabase({ name: 'test', directory, checkpointEvery: 10_000, logger: quiet });
    await first.open();
    await first.set('one', { value: 1 });
    await first.checkpoint();
    await first.set('two', { value: 2 });
    // Simulate a process interruption: leave the second write in the journal.
    const recovered = new JsonDatabase({ name: 'test', directory, checkpointEvery: 10_000, logger: quiet });
    await recovered.open();
    assert.deepEqual(recovered.get('one'), { value: 1 });
    assert.deepEqual(recovered.get('two'), { value: 2 });
    await recovered.delete('one');
    await recovered.close();
    const reopened = new JsonDatabase({ name: 'test', directory, checkpointEvery: 10_000, logger: quiet });
    await reopened.open();
    assert.equal(reopened.has('one'), false);
    assert.deepEqual(reopened.get('two'), { value: 2 });
    await reopened.close();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('database restores archived generation even when post-archive snapshot is empty', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-archive-'));
  try {
    const db = new JsonDatabase({ name: 'archive-test', directory, archiveThresholdBytes: 1024 * 1024, checkpointEvery: 10_000, logger: quiet });
    await db.open();
    await db.set('large', { payload: 'x'.repeat(1_100_000) });
    await db.checkpoint();
    assert.equal(db.metrics.archives, 1);
    const reopened = new JsonDatabase({ name: 'archive-test', directory, archiveThresholdBytes: 1024 * 1024, checkpointEvery: 10_000, logger: quiet });
    await reopened.open();
    assert.equal(reopened.get('large').payload.length, 1_100_000);
    await reopened.close();
  } finally { await rm(directory, { recursive: true, force: true }); }
});
