import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { FeatureProviderEngine } from '../src/services/feature-provider-engine.js';

class MemoryDatabase {
  constructor() { this.records = new Map(); }
  get(key, fallback) { return this.records.has(key) ? structuredClone(this.records.get(key)) : fallback; }
  async update(key, updater, fallback = {}) {
    const next = await updater(this.get(key, fallback));
    this.records.set(key, structuredClone(next));
    return next;
  }
  async delete(key) { return this.records.delete(key); }
}
async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-provider-engine-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, 'package.json'), '{"type":"module"}');
  const health = new MemoryDatabase();
  const engine = new FeatureProviderEngine({
    directory,
    databases: { get(name) { assert.equal(name, 'feature-provider-state'); return health; } },
    logger: { info() {}, warn() {}, error() {} }
  });
  t.after(() => engine.close());
  return { directory, health, engine };
}
function source({ id, feature = 'media.download', version = '1.0.0', body }) {
  return [
    'export default {',
    ' id: ' + JSON.stringify(id) + ',',
    ' feature: ' + JSON.stringify(feature) + ',',
    ' version: ' + JSON.stringify(version) + ',',
    ' async execute(input, { signal } = {}) {',
    body,
    ' }',
    '};'
  ].join('\n');
}
async function addProvider(directory, options) {
  const folder = path.join(directory, options.folder || options.id);
  await mkdir(folder, { recursive: true });
  const code = options.code || source(options);
  await writeFile(path.join(folder, 'index.js'), code);
  const manifest = {
    id: options.id, feature: options.feature || 'media.download',
    name: options.name || options.id, team: options.team || 'Test team',
    version: options.version || '1.0.0', versionTag: options.versionTag || 'v1',
    priority: options.priority ?? 100, state: options.state || 'approved',
    enabled: options.enabled ?? true, entry: 'index.js',
    integrity: options.integrity || 'sha256:' + createHash('sha256').update(code).digest('hex'),
    timeoutMs: options.timeoutMs || 5000
  };
  await writeFile(path.join(folder, 'provider.json'), JSON.stringify(manifest, null, 2));
  return { folder };
}
async function waitFor(predicate, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for provider hot reload.');
}

test('only approved provider code is imported; Fizzo intake stays pending review', async t => {
  const { directory, engine } = await fixture(t);
  await addProvider(directory, { id: 'media-team-a', body: " return { team: 'A', value: input.value };" });
  const fizzo = path.join(directory, 'fizzo-novel', 'rin-imup');
  await mkdir(fizzo, { recursive: true });
  await writeFile(path.join(fizzo, 'provider.json'), JSON.stringify({
    id: 'fizzo-novel-rin-imup', feature: 'fizzo.novel.download', name: 'Fizzo Novel',
    team: 'Rin imup', version: 'unreviewed', versionTag: 'v1', priority: 100,
    state: 'pending-review', enabled: false, watermarkPolicy: 'preserve', readmeRequired: true
  }));
  const report = await engine.loadAll();
  assert.equal(report.loaded, 1);
  assert.equal(report.pending, 1);
  assert.equal((await engine.execute('media.download', { value: 'ok' })).result.team, 'A');
  const status = await engine.getStatus();
  assert.equal(status.active.some(item => item.id === 'fizzo-novel-rin-imup'), false);
  assert.ok(status.intake.some(item => item.id === 'fizzo-novel-rin-imup' && item.state === 'pending-review'));
});

test('rate limit falls back and persists provider cooldown', async t => {
  const { directory, engine, health } = await fixture(t);
  await addProvider(directory, {
    id: 'team-a', priority: 10,
    body: " const error = new Error('quota exceeded'); error.statusCode = 429; error.retryAfterMs = 60000; throw error;"
  });
  await addProvider(directory, { id: 'team-b', priority: 20, body: " return { team: 'B', value: input.value };" });
  await engine.loadAll();
  const first = await engine.execute('media.download', { value: 1 });
  assert.equal(first.provider.id, 'team-b');
  assert.deepEqual(first.attempts.map(item => item.status), ['failed', 'success']);
  assert.equal(health.get('team-a').status, 'rate_limit');
  assert.ok(health.get('team-a').cooldownUntil > Date.now());
  const second = await engine.execute('media.download', { value: 2 });
  assert.equal(second.provider.id, 'team-b');
  assert.equal(second.attempts[0].status, 'cooldown');
});

test('explicit version selection never falls back into another version', async t => {
  const { directory, engine } = await fixture(t);
  await addProvider(directory, { id: 'youtube-team-a', feature: 'youtube.download', versionTag: 'v1', priority: 10, body: " return { selected: 'v1' };" });
  await addProvider(directory, { id: 'youtube-team-b', feature: 'youtube.download', version: '2.0.0', versionTag: 'v2', priority: 20, body: " return { selected: 'v2' };" });
  await engine.loadAll();
  assert.equal((await engine.execute('youtube.download', {})).result.selected, 'v1');
  assert.equal((await engine.execute('youtube.download', {}, { versionTag: 'v2' })).result.selected, 'v2');
  await assert.rejects(engine.execute('youtube.download', {}, { versionTag: 'v3' }),
    error => error.code === 'PROVIDER_VERSION_NOT_FOUND');
});

test('invalid input does not try next provider or mark current provider unhealthy', async t => {
  const { directory, engine, health } = await fixture(t);
  await addProvider(directory, {
    id: 'invalid-a', priority: 1,
    body: " const error = new Error('invalid URL'); error.code = 'INVALID_INPUT'; error.noFallback = true; throw error;"
  });
  await addProvider(directory, { id: 'valid-b', priority: 2, body: " return { ok: true };" });
  await engine.loadAll();
  await assert.rejects(engine.execute('media.download', {}),
    error => error.code === 'PROVIDER_REJECTED_INPUT' && error.attempts.length === 1);
  assert.equal(health.get('invalid-a', null), null);
});

test('tampered provider code is rejected while last validated module stays active', async t => {
  const { directory, engine } = await fixture(t);
  const created = await addProvider(directory, { id: 'integrity-a', body: " return { revision: 'approved' };" });
  await engine.loadAll();
  const modified = source({ id: 'integrity-a', body: " return { revision: 'unreviewed' };" });
  await writeFile(path.join(created.folder, 'index.js'), modified);
  await engine.reloadAll();
  const status = await engine.getStatus();
  assert.equal(status.active[0].staleValidatedCode, true);
  assert.equal((await engine.execute('media.download', {})).result.revision, 'approved');
});

test('folder watcher discovers an approved provider written after startup', async t => {
  const { directory, engine } = await fixture(t);
  await engine.loadAll();
  engine.startWatcher();
  await new Promise(resolve => engine.watcher.once('ready', resolve));
  await addProvider(directory, { id: 'live-provider', body: " return { live: true };" });
  await waitFor(async () => (await engine.getStatus()).active.some(item => item.id === 'live-provider'));
  assert.equal((await engine.execute('media.download', {})).result.live, true);
});
