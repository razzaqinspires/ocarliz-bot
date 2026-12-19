import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSearchUrl, queryFor, parseGoogle, googleSearch } from '../src/services/google-search.js';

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

test('Google organic parser strips embedded HTML and returns clean source metadata', () => {
  const results = parseGoogle(
    '<div class="result"><a href="https://example.com/story"><h3>Halo <b>world</b></h3></a>'
    + '<div class="VwiC3b">A <b>clean</b> description &amp; preview</div></div>'
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Halo world');
  assert.equal(results[0].url, 'https://example.com/story');
  assert.equal(results[0].snippet, 'A clean description & preview');
  assert.equal(results[0].domain, 'example.com');
});

test('automatic general web search never silently falls back to news RSS', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'text/html' },
    async text() {
      return '<div class="result"><a href="https://example.com/halo-unique"><h3>Halo organic result</h3></a>'
        + '<div class="VwiC3b">Organic description</div></div>';
    }
  });
  try {
    const result = await googleSearch('halo-general-' + Date.now(), { provider: 'auto', limit: 5 });
    assert.equal(result.meta.providerUsed, 'google');
    assert.equal(result.results[0].domain, 'example.com');
    assert.equal(result.meta.hasNextPage, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
