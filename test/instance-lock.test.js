import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { acquireInstanceLock } from '../src/core/instance-lock.js';

test('instance lock rejects a second live process and can be released', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-lock-'));
  try {
    const release = await acquireInstanceLock(directory);
    await assert.rejects(
      acquireInstanceLock(directory),
      /already running/
    );
    await release();
    const releaseAgain = await acquireInstanceLock(directory);
    await releaseAgain();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('instance lock reclaims a lock owned by a dead process', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-lock-stale-'));
  try {
    await writeFile(path.join(directory, '.ocarliz.lock'), JSON.stringify({
      pid: 2147483647,
      token: 'stale-test',
      startedAt: new Date(0).toISOString()
    }));
    const release = await acquireInstanceLock(directory);
    const record = JSON.parse(await readFile(path.join(directory, '.ocarliz.lock'), 'utf8'));
    assert.equal(record.pid, process.pid);
    await release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
