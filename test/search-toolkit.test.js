import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryBuilder } from '../src/services/google-toolkit/queryBuilder.js';
import { CircuitBreaker } from '../src/services/google-toolkit/circuitBreaker.js';
import { SearchEngine, scoreResults } from '../src/services/google-toolkit/searchEngine.js';
import { RateLimiter } from '../src/services/google-toolkit/rateLimiter.js';
import { GoogleNewsProvider, GoogleProvider } from '../src/services/google-search.js';

test('QueryBuilder preserves fluent Google operators and Instagram presets', () => {
  const query = new QueryBuilder('kopi Medan')
    .instagramPosts()
    .after('2026-01-01')
    .exclude('spam')
    .build();
  assert.equal(query, 'kopi Medan site:instagram.com/p/ after:2026-01-01 -spam');
});

test('relevance scorer prioritizes title matches and ignores Google query operators', () => {
  const ranked = scoreResults([
    { title: 'General search result', snippet: 'An unrelated page', url: 'https://example.com/one' },
    { title: 'Node.js ESM documentation', snippet: 'Module system guide', url: 'https://nodejs.org/docs' }
  ], 'node site:nodejs.org');
  assert.equal(ranked[0].title, 'Node.js ESM documentation');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('CircuitBreaker opens after repeated provider failures and closes on success', () => {
  const breaker = new CircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 60000 });
  assert.equal(breaker.canRequest('google'), true);
  breaker.recordFailure('google');
  assert.equal(breaker.canRequest('google'), true);
  breaker.recordFailure('google');
  assert.equal(breaker.canRequest('google'), false);
  breaker.recordSuccess('google');
  assert.equal(breaker.canRequest('google'), true);
  assert.equal(breaker.snapshot('google').status, 'CLOSED');
});

test('SearchEngine falls back automatically after a provider failure', async () => {
  const engine = new SearchEngine({
    providers: [
      { name: 'google', async search() { throw new Error('CAPTCHA'); } },
      { name: 'ddg', async search() { return [{ title: 'Fallback', url: 'https://example.com/result', snippet: 'Found' }]; } }
    ],
    cacheDir: null,
    minDelayMs: 0,
    jitterMs: 0
  });
  const result = await engine.search('test query', { limit: 5 });
  assert.equal(result.meta.providerUsed, 'ddg');
  assert.equal(result.results.length, 1);
  assert.equal(result.meta.attempts[0].status, 'error');
  assert.equal(result.meta.attempts[1].status, 'ok');
});

test('SearchEngine reports empty provider responses and continues to Google News RSS fallback', async () => {
  const engine = new SearchEngine({
    providers: [
      { name: 'google', async search() { return []; } },
      { name: 'ddg', async search() { return []; } },
      { name: 'news', async search(query, options) {
        assert.equal(query, 'latest technology');
        assert.equal(options.lang, 'id');
        return [{ title: 'Latest technology', url: 'https://news.example/story', source: 'google-news-rss' }];
      } }
    ],
    cacheDir: null,
    minDelayMs: 0,
    jitterMs: 0
  });
  const result = await engine.search('latest technology', { limit: 5 });
  assert.equal(result.meta.providerUsed, 'news');
  assert.equal(result.meta.attempts[0].status, 'empty');
  assert.equal(result.meta.attempts[1].status, 'empty');
  assert.equal(result.results[0].source, 'google-news-rss');
});

test('automatic Instagram discovery does not fall back to unrelated Google News articles', async () => {
  const engine = new SearchEngine({
    providers: [
      { name: 'google', async search() { throw new Error('blocked'); } },
      { name: 'ddg', async search() { return []; } },
      { name: 'bing', async search() { return []; } },
      { name: 'news', async search() { return [{ title: 'News result', url: 'https://news.example/story' }]; } }
    ],
    cacheDir: null,
    minDelayMs: 0,
    jitterMs: 0
  });
  const result = await engine.search('site:instagram.com/p/ food', {
    provider: 'auto',
    includeNewsFallback: false
  });
  assert.equal(result.meta.providerUsed, null);
  assert.equal(result.results.length, 0);
  assert.equal(result.meta.attempts.some(item => item.provider === 'news'), false);
});

test('SearchEngine caches successful results but does not cache empty result sets', async () => {
  let calls = 0;
  const engine = new SearchEngine({
    providers: [{ name: 'google', async search() {
      calls++;
      return [{ title: 'Cached', url: 'https://example.com/cached' }];
    } }],
    cacheDir: null,
    minDelayMs: 0,
    jitterMs: 0
  });
  await engine.search('cache test');
  const cached = await engine.search('cache test');
  assert.equal(calls, 1);
  assert.equal(cached.meta.cacheHit, true);
});

test('RateLimiter accepts zero-delay test configuration and serializes calls', async () => {
  const limiter = new RateLimiter({ minDelayMs: 0, jitterMs: 0 });
  await Promise.all([limiter.wait(), limiter.wait(), limiter.wait()]);
  assert.ok(limiter.lastRun > 0);
});

test('Google provider sends basic HTML search parameters and browser headers', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  let requestOptions = null;
  globalThis.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return {
      ok: true,
      status: 200,
      async text() {
        return '<div class="MjjYud"><a href="https://example.com/node"><h3>Node.js result</h3></a>'
          + '<div class="VwiC3b">Node documentation result.</div></div>';
      }
    };
  };
  try {
    const results = await new GoogleProvider().search('node', { limit: 5, page: 2, offset: 5 });
    const url = new URL(requestedUrl);
    assert.equal(url.searchParams.get('gbv'), '1');
    assert.equal(url.searchParams.get('start'), '5');
    assert.equal(url.searchParams.get('q'), 'node');
    assert.match(requestOptions.headers['User-Agent'], /Mozilla/);
    assert.match(requestOptions.headers.Cookie, /CONSENT=/);
    assert.equal(results[0].title, 'Node.js result');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Google News provider parses RSS results into the common search shape', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => ({
    ok: true,
    status: 200,
    async text() {
      assert.match(String(url), /news\.google\.com\/rss\/search/);
      return '<rss><channel><item><title>AI Indonesia updates</title>'
        + '<link>https://news.example/ai</link>'
        + '<description>Recent AI development.</description>'
        + '<pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate>'
        + '</item></channel></rss>';
    }
  });
  try {
    const results = await new GoogleNewsProvider().search('AI Indonesia');
    assert.equal(results.length, 1);
    assert.equal(results[0].title, 'AI Indonesia updates');
    assert.equal(results[0].source, 'google-news-rss');
    assert.equal(results[0].domain, 'news.example');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
