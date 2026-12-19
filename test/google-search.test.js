import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSearchUrl, queryFor } from '../src/services/google-search.js';

test('Google Search URL normalizer removes tracking parameters', () => {
  assert.equal(cleanSearchUrl('https://instagram.com/p/ABC/?utm_source=google&igshid=123'), 'https://instagram.com/p/ABC/');
});
test('Instagram query presets create the correct search scope', () => {
  assert.equal(queryFor('kuliner Medan', 'posts'), 'kuliner Medan site:instagram.com/p/');
  assert.equal(queryFor('kuliner Medan', 'reels'), 'kuliner Medan site:instagram.com/reel/');
  assert.match(queryFor('kopi', 'profiles'), /site:instagram\.com -inurl:\/p\//);
});
test('Empty query is rejected before network access', () => {
  assert.throws(() => queryFor('   ', 'web'), /kata kunci/);
});
