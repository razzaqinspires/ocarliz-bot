import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSearchUrl, queryFor, parseGoogle, parseBing, googleSearch, stripSearchMarkup } from '../src/services/google-search.js';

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

test('escaped Google News HTML is stripped before carousel text is rendered', () => {
  const snippet = '&lt;a href=&quot;https://news.google.com/rss/articles/ABC?oc=5&quot;&gt;Film Halo diumumkan&lt;/a&gt;&nbsp;&nbsp;&lt;font color=&quot;#6f6f6f&quot;&gt;Meteora Web&lt;/font&gt;';
  const clean = stripSearchMarkup(snippet);
  assert.equal(clean, 'Film Halo diumumkan Meteora Web');
  assert.doesNotMatch(clean, /https?:\/\/|<a|&nbsp;|oc=5/i);
});

test('Google result parser keeps thumbnails scoped to their matching result block', () => {
  const results = parseGoogle([
    '<div class="MjjYud"><a href="https://one.example/story"><h3>One result</h3></a>',
    '<img src="https://encrypted-tbn0.gstatic.com/images?q=thumb-one">',
    '<div class="VwiC3b">Description one</div></div>',
    '<div class="MjjYud"><a href="https://two.example/story"><h3>Two result</h3></a>',
    '<img src="https://encrypted-tbn0.gstatic.com/images?q=thumb-two">',
    '<div class="VwiC3b">Description two</div></div>'
  ].join(''));
  assert.equal(results.length, 2);
  assert.match(results[0].imageUrl, /thumb-one/);
  assert.match(results[1].imageUrl, /thumb-two/);
  assert.match(results[0].snippet, /Description one/);
  assert.match(results[1].snippet, /Description two/);
});

test('Google and DuckDuckGo redirect URLs are unwrapped to canonical result URLs', () => {
  assert.equal(
    cleanSearchUrl('/url?q=https%3A%2F%2Fexample.com%2Fhalo%3Futm_source%3Dgoogle'),
    'https://example.com/halo'
  );
  assert.equal(
    cleanSearchUrl('https://www.google.com/url?sa=t&url=https%3A%2F%2Fexample.com%2Fstory'),
    'https://example.com/story'
  );
  assert.equal(
    cleanSearchUrl('https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpost%3Ffbclid%3Dx'),
    'https://example.com/post'
  );
});


test('Bing organic parser extracts title, canonical URL, and description', () => {
  const results = parseBing('<ol><li class="b_algo"><h2><a href="https://example.com/man-ana">Man Ana <strong>lyrics</strong></a></h2><div class="b_caption"><p>Meaning and lyrics of the song.</p></div></li></ol>');
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Man Ana lyrics');
  assert.equal(results[0].url, 'https://example.com/man-ana');
  assert.equal(results[0].snippet, 'Meaning and lyrics of the song.');
  assert.equal(results[0].source, 'bing');
});

test('automatic search falls through to Bing when Google and DuckDuckGo have no parseable results', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({
    ok: true, status: 200,
    async text() {
      if (String(url).includes('bing.com/search')) return '<li class="b_algo"><h2><a href="https://example.com/man-ana"><strong>Man Ana</strong> lyrics</a></h2><p>Lyrics and meaning explained.</p></li>';
      return '<html><body>search page without organic result cards</body></html>';
    }
  });
  try {
    const result = await googleSearch('man-ana-bing-fallback-' + Date.now(), { provider: 'auto', limit: 5 });
    assert.equal(result.meta.providerUsed, 'bing');
    assert.match(result.results[0].title, /Man Ana/);
    assert.match(result.results[0].snippet, /Lyrics and meaning/);
  } finally { globalThis.fetch = originalFetch; }
});
