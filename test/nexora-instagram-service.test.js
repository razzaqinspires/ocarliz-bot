import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { NexoraInstagramService, buildNexoraCliArgs, buildNexoraPythonArgs, normalizeNexoraHashtags, normalizeNexoraInstagramUrl } from '../src/services/nexora-instagram-service.js';

test('normalizes and deduplicates NEXORA hashtags', () => {
  assert.deepEqual(normalizeNexoraHashtags(['#robotic', 'engine', '#ROBOTIC']), ['robotic', 'engine']);
});

test('rejects empty, oversized and malformed hashtag lists', () => {
  assert.throws(() => normalizeNexoraHashtags([]), /1–20/);
  assert.throws(() => normalizeNexoraHashtags(['bad hashtag']), /tidak valid/);
  assert.throws(() => normalizeNexoraHashtags(Array.from({ length: 21 }, (_, index) => 'tag' + index)), /1–20/);
});

test('accepts only canonical HTTPS Instagram URLs and optionally enforces Reel paths', () => {
  assert.equal(normalizeNexoraInstagramUrl('https://www.instagram.com/reel/AbC123/?igsh=token'), 'https://www.instagram.com/reel/AbC123/');
  assert.throws(() => normalizeNexoraInstagramUrl('http://instagram.com/reel/AbC123/'), /HTTPS/);
  assert.throws(() => normalizeNexoraInstagramUrl('https://evil.example/reel/AbC123/'), /domain Instagram/);
  assert.throws(() => normalizeNexoraInstagramUrl('https://instagram.com/p/AbC123/', { reelOnly: true }), /Reel/);
});

test('keeps natural-language search as one query; never treats spaces as hashtags', () => {
  assert.deepEqual(buildNexoraCliArgs('search', ['man', 'ana']), ['search', 'man ana', '--type', 'all']);
  assert.deepEqual(buildNexoraCliArgs('search', ['man', 'ana', '--type', 'profile']), ['search', 'man ana', '--type', 'profile']);
  assert.throws(() => buildNexoraCliArgs('search', ['man', '--type', 'unknown']), /Tipe pencarian/);
  assert.throws(() => buildNexoraCliArgs('search', ['man' + String.fromCharCode(0)]), /kata kunci/);
  assert.deepEqual(buildNexoraPythonArgs('search-users', ['man', 'ana']), ['search-users', '--query', 'man ana', '--limit', '10']);
  assert.throws(() => buildNexoraPythonArgs('search-users', []), /kata kunci/);
});

test('download command is always non-publishing', () => {
  assert.deepEqual(
    buildNexoraCliArgs('download', ['https://www.instagram.com/reel/AbC123/']),
    ['download', 'https://www.instagram.com/reel/AbC123/', '--no-upload']
  );
});

test('pipeline only accepts a Reel URL and creates a safe CLI command', () => {
  assert.deepEqual(
    buildNexoraCliArgs('pipeline', ['https://www.instagram.com/reel/AbC123/']),
    ['pipeline', 'https://www.instagram.com/reel/AbC123/']
  );
  assert.throws(() => buildNexoraCliArgs('pipeline', ['https://www.instagram.com/p/AbC123/']), /Reel/);
});

test('Autopilot start remains dry-run while once runs a live single cycle', () => {
  assert.deepEqual(buildNexoraCliArgs('autopilot-start'), ['autopilot', '--dry-run']);
  assert.deepEqual(buildNexoraCliArgs('autopilot-once'), ['autopilot', '--once']);
  assert.deepEqual(buildNexoraCliArgs('autopilot-status'), ['autopilot', '--status']);
});

test('Autopilot once invokes the live CLI without Permission Gate preflight', async () => {
  const service = new NexoraInstagramService({ config: {}, logger: { warn() {} }, engineRoot: '/tmp/nexora-test-engine' });
  const calls = [];
  service.runCli = async args => { calls.push(args); return 'live cycle complete'; };
  assert.equal(await service.autopilot('once'), 'live cycle complete');
  assert.deepEqual(calls, [['autopilot', '--once']]);
  service.close();
});

test('download and pipeline do not stop at a disabled Permission Gate preflight', async () => {
  const service = new NexoraInstagramService({ config: {}, logger: { warn() {} }, engineRoot: '/tmp/nexora-test-engine' });
  const calls = [];
  service.runCli = async args => { calls.push(args); return 'prepared'; };
  await service.download('https://www.instagram.com/reel/AbC123/');
  await service.pipeline('https://www.instagram.com/reel/AbC123/');
  assert.deepEqual(calls, [
    ['download', 'https://www.instagram.com/reel/AbC123/', '--no-upload'],
    ['pipeline', 'https://www.instagram.com/reel/AbC123/']
  ]);
  service.close();
});

test('Permission and queue commands are mapped to explicit CLI arguments', () => {
  assert.deepEqual(buildNexoraCliArgs('permission-disable'), ['permission', 'disable']);
  assert.deepEqual(buildNexoraCliArgs('permission-enable'), ['permission', 'enable']);
  assert.deepEqual(buildNexoraCliArgs('queue-status'), ['queue']);
  assert.throws(() => buildNexoraCliArgs('shell', ['id']), /not allowlisted/);
});

test('uses isolated engine root and session location under private data directory', () => {
  const service = new NexoraInstagramService({ config: {}, logger: { warn() {} }, engineRoot: '/tmp/ocarliz/data/nexora/engine' });
  assert.equal(service.engineRoot, path.resolve('/tmp/ocarliz/data/nexora/engine'));
  assert.equal(service.sessionPath, path.join(service.engineRoot, 'auth_ig', 'instagrapi-settings.json'));
  service.close();
});
