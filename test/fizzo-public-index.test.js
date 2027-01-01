import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FizzoPublicIndexService,
  FIZZO_PUBLIC_INDEX_LIMITS,
  FIZZO_REMAKE_METADATA,
  buildSearchQuery,
  cleanTitle,
  extractBookId,
  unwrapRedirectUrl
} from '../src/providers/fizzo-novel/public-index/index.js';

const ID_A = '7715522812055230';
const ID_B = '7956362041462095102';
const SHARE_A = 'https://www.fizzo.org/page/share/?bid=' + ID_A;
const SHARE_B = 'https://www.fizzo.org/page/share/?bid=' + ID_B;

function resultPage(id = ID_A, title = 'Terikat Obsesimu') {
  return '<html><body><div class="results">' +
    '<div class="result"><div class="result__title">' +
    '<a class="result__a" href="https://www.fizzo.org/page/share/?bid=' + id + '">' + title + ' - Fizzo Novel</a>' +
    '</div><a class="result__url">fizzo.org/page/share/?bid=' + id + '</a>' +
    '<a class="result__snippet">Novel romance untuk pembaca.</a></div>' +
    '</div></body></html>';
}
function litePage(id = ID_B, title = 'Godaan Sang Pelakor') {
  return '<html><body><table><tr><td><a class="result-link" href="https://www.fizzo.org/page/share/?bid=' + id + '">' + title + '</a></td></tr>' +
    '<tr><td><span class="link-text">fizzo.org/page/share/?bid=' + id + '</span></td></tr>' +
    '<tr><td class="result-snippet">Deskripsi novel.</td></tr></table></body></html>';
}
function fakeResponse({ status = 200, body = '', headers = {}, url = '' } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    url,
    headers: { get(name) { return headers[String(name).toLowerCase()] ?? null; } },
    async text() { return body; }
  };
}

test('Book ID parser accepts only valid numeric Fizzo share URLs and unwraps DDG redirects', () => {
  assert.equal(extractBookId(ID_A), ID_A);
  assert.equal(extractBookId(SHARE_A), ID_A);
  assert.equal(extractBookId('https://example.org/page/share/?bid=' + ID_A), null);
  assert.equal(extractBookId('https://fizzo.org/reader/' + ID_A), null);
  assert.equal(extractBookId('https://www.fizzo.org/page/share/?bid=invalid'), null);
  const redirect = 'https://duckduckgo.com/l/?uddg=' + encodeURIComponent(SHARE_A);
  assert.equal(extractBookId(redirect), ID_A);
  assert.equal(unwrapRedirectUrl(redirect), SHARE_A);
  const bingRedirect = 'https://www.bing.com/ck/a?u=a1' + Buffer.from(SHARE_A).toString('base64url');
  assert.equal(extractBookId(bingRedirect), ID_A);
});

test('search query builder supports share scope, all-domain scope, and exact phrases', () => {
  assert.equal(buildSearchQuery('Terikat Obsesimu'), 'site:fizzo.org/page/share/ Terikat Obsesimu');
  assert.equal(buildSearchQuery('Terikat Obsesimu', { exact: true }), 'site:fizzo.org/page/share/ "Terikat Obsesimu"');
  assert.equal(buildSearchQuery('System Terkuat', { scope: 'all' }), 'site:fizzo.org System Terkuat');
  assert.equal(cleanTitle('Terikat Obsesimu - Fizzo Novel'), 'Terikat Obsesimu');
});

test('DDG HTML provider extracts title, Book ID, description, and canonical share URL', async () => {
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => fakeResponse({ body: resultPage(), url: String(url) }),
    sleepImpl: async () => {}
  });
  const result = await service.search('Terikat Obsesimu', { provider: 'ddg-html', pages: 1 });
  assert.equal(result.provider, 'ddg-html');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].bookId, ID_A);
  assert.equal(result.items[0].title, 'Terikat Obsesimu');
  assert.equal(result.items[0].url, SHARE_A);
  assert.match(result.items[0].description, /Novel romance/);
});

test('DDG Lite provider extracts title and Book ID', async () => {
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => fakeResponse({ body: litePage(), url: String(url) }),
    sleepImpl: async () => {}
  });
  const result = await service.search('Godaan Sang Pelakor', { provider: 'ddg-lite' });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].bookId, ID_B);
  assert.equal(result.items[0].title, 'Godaan Sang Pelakor');
  assert.equal(result.items[0].source, 'ddg-lite');
});

test('auto provider falls back from DDG HTML failure to DDG Lite', async () => {
  const calls = [];
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls.push(String(url));
      return String(url).includes('html.duckduckgo.com')
        ? fakeResponse({ status: 502, body: 'Bad Gateway' })
        : fakeResponse({ body: litePage(), url: String(url) });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('Godaan Sang Pelakor', { provider: 'auto' });
  assert.equal(result.items[0].bookId, ID_B);
  assert.equal(result.provider, 'ddg-lite');
  assert.ok(result.fallbackFrom);
  assert.equal(calls.length, 2);
});

test('rate limits honor Retry-After and stop at the bounded request instead of retrying', async () => {
  let calls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls++;
      return fakeResponse({ status: 429, headers: { 'retry-after': '3' }, url: String(url) });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('novel', { provider: 'ddg-html' });
  assert.equal(calls, 1);
  assert.equal(result.blocked, true);
  assert.match(result.error, /3 detik/);
});

test('anti-bot CAPTCHA challenge is detected and never bypassed', async () => {
  let calls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls++;
      return fakeResponse({ status: 200, body: '<html>Unfortunately, bots use DuckDuckGo too</html>', url: String(url) });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('novel', { provider: 'ddg-html' });
  assert.equal(calls, 1);
  assert.equal(result.blocked, true);
  assert.match(result.error, /challenge|CAPTCHA/i);
  assert.equal(result.items.length, 0);
});

test('pages are capped at five and the minimum delay remains bounded', async () => {
  let calls = 0;
  const delays = [];
  const html = '<div class="result"><a class="result__a" href="' + SHARE_A + '">Terikat Obsesimu</a></div>' +
    '<form action="https://html.duckduckgo.com/html/"><input type="hidden" name="q" value="novel">' +
    '<input type="hidden" name="s" value="30"><button type="submit">Next</button></form>';
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls++;
      return fakeResponse({ body: html, url: String(url) });
    },
    sleepImpl: async ms => { delays.push(ms); }
  });
  const result = await service.search('novel', { provider: 'ddg-html', pages: 9, delayMs: 100 });
  assert.equal(calls, 5);
  assert.equal(result.fetchedPages, 5);
  assert.equal(result.hasNextPage, true);
  assert.equal(delays.length, 4);
  assert.ok(delays.every(value => value >= FIZZO_PUBLIC_INDEX_LIMITS.minDelayMs));
});

test('share verification does not follow redirects outside the official Fizzo domain', async () => {
  let calls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async () => {
      calls++;
      return fakeResponse({ status: 302, headers: { location: 'https://evil.example/steal' } });
    }
  });
  await assert.rejects(
    () => service.verifySharePage({ bookId: ID_A, url: SHARE_A }),
    /left the official Fizzo domain/
  );
  assert.equal(calls, 1);
});

test('share verification reads safe meta title tags from official pages', async () => {
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => fakeResponse({
      body: '<html><head><meta property="og:title" content="Terikat Obsesimu - Fizzo Novel"></head></html>',
      url: String(url)
    })
  });
  const result = await service.verifySharePage({ bookId: ID_A, url: SHARE_A, title: 'Old title' });
  assert.equal(result.title, 'Terikat Obsesimu');
  assert.equal(result.verifyError, null);
});

test('auto provider does not switch to DDG Lite after a rate limit', async () => {
  let calls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls++;
      return fakeResponse({
        status: 429,
        headers: { 'retry-after': '5' },
        url: String(url),
        body: 'Too many requests'
      });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('novel', { provider: 'auto' });
  assert.equal(calls, 1);
  assert.equal(result.provider, 'ddg-html');
  assert.equal(result.blocked, true);
  assert.match(result.error, /5 detik/);
});

test('auto provider does not switch to DDG Lite after an anti-bot challenge', async () => {
  let calls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls++;
      return fakeResponse({
        status: 200,
        body: '<html>Unfortunately, bots use DuckDuckGo too</html>',
        url: String(url)
      });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('novel', { provider: 'auto' });
  assert.equal(calls, 1);
  assert.equal(result.provider, 'ddg-html');
  assert.equal(result.blocked, true);
  assert.match(result.error, /CAPTCHA/i);
});


test('auto provider falls back to DDG Lite when HTML returns an ordinary empty result page', async () => {
  const calls = [];
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => {
      calls.push(String(url));
      if (String(url).includes('html.duckduckgo.com')) {
        return fakeResponse({ body: '<html><body><div class="no-results">No results</div></body></html>', url: String(url) });
      }
      return fakeResponse({ body: litePage(), url: String(url) });
    },
    sleepImpl: async () => {}
  });
  const result = await service.search('novel tidak ditemukan', { provider: 'auto' });
  assert.equal(result.provider, 'ddg-lite');
  assert.equal(result.items[0].bookId, ID_B);
  assert.ok(result.fallbackFrom);
  assert.equal(calls.length, 2);
});

test('public index output is capped at sixty unique Book IDs', async () => {
  const cards = Array.from({ length: 80 }, (_, index) =>
    '<div class="result"><a class="result__a" href="https://www.fizzo.org/page/share/?bid='
    + String(7000000000000000000n + BigInt(index)) + '">Novel ' + index + ' - Fizzo Novel</a></div>'
  ).join('');
  const service = new FizzoPublicIndexService({
    fetchImpl: async url => fakeResponse({ body: '<html><body>' + cards + '</body></html>', url: String(url) }),
    sleepImpl: async () => {}
  });
  const result = await service.search('novel', { provider: 'ddg-html', pages: 1 });
  assert.equal(result.items.length, 60);
});


test('remake attribution metadata remains internal and explicitly non-displayable', () => {
  assert.equal(FIZZO_REMAKE_METADATA.source, 'by Arifi Razzaq');
  assert.equal(FIZZO_REMAKE_METADATA.remake, 'Remake by Arifi Razzaq');
  assert.equal(FIZZO_REMAKE_METADATA.visibility, 'internal-only');
});


test('Bing RSS provider parses indexed Fizzo share links and Book IDs', async () => {
  const xml = '<rss><channel><item><title><![CDATA[Romance Fantasi - Fizzo Novel]]></title>'
    + '<link><![CDATA[' + SHARE_A + ']]></link><description><![CDATA[Novel romance fantasy.]]></description>'
    + '</item></channel></rss>';
  const service = new FizzoPublicIndexService({
    fetchImpl: async () => { throw new Error('fetch failed'); },
    sleepImpl: async () => {},
    bingFetchImpl: async url => ({ status: 200, ok: true, url: String(url), async text() { return xml; } })
  });
  const result = await service.search('romance fantasy', { provider: 'bing-rss' });
  assert.equal(result.provider, 'bing-rss');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].bookId, ID_A);
  assert.equal(result.items[0].title, 'Romance Fantasi');
  assert.equal(result.items[0].source, 'bing-rss');
});

test('auto provider falls back to native Bing RSS after ordinary DDG fetch failures', async () => {
  let bingCalls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async () => { throw new Error('fetch failed'); },
    sleepImpl: async () => {},
    bingFetchImpl: async url => ({
      status: 200, ok: true, url: String(url),
      async text() {
        return '<rss><channel><item><title>Terikat Obsesimu - Fizzo Novel</title>'
          + '<link>' + SHARE_A + '</link><description>Novel romance.</description></item></channel></rss>';
      }
    })
  });
  const result = await service.search('romance fantasy', { provider: 'auto' });
  assert.equal(result.provider, 'bing-rss');
  assert.equal(result.items[0].bookId, ID_A);
  assert.match(result.fallbackFrom, /fetch failed/);
});

test('auto provider does not switch to Bing RSS after a DDG rate limit or CAPTCHA', async () => {
  let bingCalls = 0;
  const service = new FizzoPublicIndexService({
    fetchImpl: async () => fakeResponse({ status: 429, headers: { 'retry-after': '4' } }),
    sleepImpl: async () => {},
    bingFetchImpl: async () => { bingCalls++; return fakeResponse({ body: '' }); }
  });
  const result = await service.search('romance fantasy', { provider: 'auto' });
  assert.equal(result.blocked, true);
  assert.equal(bingCalls, 0);
});
