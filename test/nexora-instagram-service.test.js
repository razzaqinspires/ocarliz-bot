import test from 'node:test';
import assert from 'node:assert/strict';
import { NexoraInstagramService, normalizeNexoraHashtags } from '../src/services/nexora-instagram-service.js';

test('normalizes and deduplicates NEXORA hashtags', () => {
  assert.deepEqual(normalizeNexoraHashtags(['#robotic', 'engine', '#ROBOTIC']), ['robotic', 'engine']);
});

test('rejects empty, oversized and malformed hashtag lists', () => {
  assert.throws(() => normalizeNexoraHashtags([]), /1–20/);
  assert.throws(() => normalizeNexoraHashtags(['bad hashtag']), /tidak valid/);
  assert.throws(() => normalizeNexoraHashtags(Array.from({ length: 21 }, (_, index) => 'tag' + index)), /1–20/);
});

test('uses the private data directory for the copied NEXORA session', () => {
  const service = new NexoraInstagramService({ config: {}, logger: { warn() {} } });
  assert.match(service.sessionPath, /data[\\/]nexora[\\/]auth_ig[\\/]instagrapi-settings\.json$/);
  service.close();
});

test('rejects unsafe limits before starting a child process', async () => {
  const service = new NexoraInstagramService({ config: {}, logger: { warn() {} } });
  await assert.rejects(service.searchHashtagReels(['robotic'], { limit: 0 }), /Limit must be between/);
  await assert.rejects(service.searchHashtagReels(['robotic'], { delayMs: 10 }), /Delay must be between/);
  service.close();
});
