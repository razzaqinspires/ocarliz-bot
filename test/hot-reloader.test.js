import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HotReloader } from '../src/core/hot-reloader.js';

async function waitFor(predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error('Timed out while waiting for hot-reload event.');
}

test('hot reloader observes nested plugin add, change and unlink once', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-hot-reload-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const nested = path.join(directory, 'owner');
  await mkdir(nested);
  const calls = [];
  const registry = {
    async loadFile(file) {
      calls.push(['load', file]);
      return { name: path.basename(file, '.js') };
    },
    async removeFile(file) {
      calls.push(['remove', file]);
      return true;
    },
    async reloadAll() {
      return { loaded: 4, removed: 1 };
    }
  };
  const logger = { info() {}, warn() {}, error() {} };
  const watcher = new HotReloader({
    directory,
    registry,
    logger,
    stabilityThreshold: 100,
    debounceMs: 60
  });

  watcher.start();
  watcher.start();
  await new Promise(resolve => watcher.watcher.once('ready', resolve));

  const file = path.join(nested, 'status.js');
  await writeFile(file, 'export default {};');
  await waitFor(() => calls.filter(item => item[0] === 'load').length === 1);

  await writeFile(file, 'export default { updated: true };');
  await waitFor(() => calls.filter(item => item[0] === 'load').length === 2);

  await rm(file);
  await waitFor(() => calls.filter(item => item[0] === 'remove').length === 1);

  const report = await watcher.reloadAll();
  assert.deepEqual(report, { loaded: 4, removed: 1 });
  assert.equal(calls.filter(item => item[0] === 'load').length, 2);
  assert.equal(calls.filter(item => item[0] === 'remove').length, 1);
  await watcher.close();
});
