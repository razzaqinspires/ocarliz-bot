import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CACHE_DIR = path.resolve(process.cwd(), 'data/cache/google-search');
const CACHE_TTL = 15 * 60 * 1000;
const cache = new Map();
const providerState = new Map();
let lastRequestAt = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function decode(value = '') {
  return String(value)
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([a-f0-9]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
export function stripSearchMarkup(value = '') {
  let decoded = decode(decode(String(value)));
  decoded = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decode(decoded).replace(/[\s\u00a0]+/g, ' ').trim();
}
function attr(tag, name) {
  const expected = String(name).toLowerCase();
  const attributes = /([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match;
  while ((match = attributes.exec(String(tag)))) {
    if (match[1].toLowerCase() === expected) return decode(match[2] ?? match[3] ?? '');
  }
  return '';
}
export function cleanSearchUrl(raw = '') {
  let value = decode(String(raw).trim());
  if (!value) return null;
  try {
    for (let depth = 0; depth < 3; depth += 1) {
      if (value.startsWith('//')) value = 'https:' + value;
      const base = value.startsWith('/l/?') ? 'https://duckduckgo.com'
        : value.startsWith('/url?') ? 'https://www.google.com'
        : undefined;
      const url = new URL(value, base);
      const host = url.hostname.toLowerCase();
      const googleRedirect = (host === 'google.com' || host.endsWith('.google.com')) && url.pathname === '/url';
      if (googleRedirect) {
        const target = url.searchParams.get('q') || url.searchParams.get('url');
        if (target) { value = target; continue; }
      }
      const ddgRedirect = (host === 'duckduckgo.com' || host === 'www.duckduckgo.com'
        || host === 'html.duckduckgo.com') && url.pathname.startsWith('/l/');
      if (ddgRedirect) {
        const target = url.searchParams.get('uddg');
        if (target) { value = target; continue; }
      }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
      for (const key of ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','igshid','gclid']) {
        url.searchParams.delete(key);
      }
      return url.toString();
    }
  } catch {}
  return null;
}
function domainOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }
function unique(items) {
  const seen = new Set();
  return items.filter(item => {
    if (!item.url) return false;
    const key = item.url.replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
function imageFromMarkup(markup) {
  const images = [...String(markup).matchAll(/<img\b[^>]*>/gi)].map(match => {
    const tag = match[0];
    return attr(tag, 'data-src') || attr(tag, 'src') || attr(tag, 'data-iurl') || attr(tag, 'data-thumburl');
  }).filter(Boolean);
  for (const raw of images) {
    try {
      const url = new URL(raw, 'https://www.google.com');
      if (url.protocol !== 'https:') continue;
      const host = url.hostname.toLowerCase();
      if (host === 'encrypted-tbn0.gstatic.com' || host.endsWith('.bing.net') || host === 'external-content.duckduckgo.com'
        || host === 'images.unsplash.com') return url.toString();
    } catch {}
  }
  return null;
}
export function googleResultContext(source, anchorIndex, anchorEnd) {
  const marker = /<div\b[^>]*class=["'][^"']*(?:MjjYud|\bg\b)[^"']*["'][^>]*>/gi;
  const before = source.slice(0, anchorIndex);
  const starts = [...before.matchAll(marker)];
  const start = starts.length ? starts[starts.length - 1].index : Math.max(0, anchorIndex - 1800);
  marker.lastIndex = anchorEnd;
  const next = marker.exec(source);
  const end = next ? next.index : Math.min(source.length, Math.max(anchorEnd + 2400, start + 3600));
  return source.slice(start, end);
}
export function parseGoogle(html) {
  const source = String(html || '');
  const out = [];
  const anchors = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchors.exec(source))) {
    const markup = match[2] || '';
    if (!/<h[23]\b/i.test(markup)) continue;
    const rawHref = attr('<a ' + match[1] + '>', 'href');
    const url = cleanSearchUrl(rawHref);
    const title = stripSearchMarkup((markup.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i) || [,''])[1]);
    if (!url || title.length < 2) continue;
    const host = domainOf(url);
    if (!host || host === 'google.com' || host.endsWith('.google.com') || host.endsWith('.gstatic.com')) continue;
    const context = googleResultContext(source, match.index, anchors.lastIndex);
    const snippetMatch = context.match(/<div[^>]+class=["'][^"']*(?:VwiC3b|yXK7lf|s3v9rd|IsZvec)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const snippet = stripSearchMarkup(snippetMatch?.[1] || '');
    out.push({ title, url, snippet, imageUrl: imageFromMarkup(context), domain: host, source: 'google' });
  }
  return unique(out);
}

export function parseBing(html) {
  const source = String(html || '');
  const blocks = [...source.matchAll(/<li\\b[^>]*class=["'][^"']*b_algo[^"']*["'][^>]*>([\\s\\S]*?)<\\/li>/gi)];
  const out = [];
  for (const block of blocks) {
    const markup = block[1];
    const anchor = markup.match(/<h2\\b[^>]*>\\s*<a\\b([^>]*)>([\\s\\S]*?)<\\/a>\\s*<\\/h2>/i);
    if (!anchor) continue;
    const url = cleanSearchUrl(attr('<a ' + anchor[1] + '>', 'href'));
    const title = stripSearchMarkup(anchor[2]);
    const snippetMatch = markup.match(/<p\\b[^>]*>([\\s\\S]*?)<\\/p>/i)
      || markup.match(/class=["'][^"']*b_caption[^"']*["'][^>]*>([\\s\\S]*?)<\\/div>/i);
    const snippet = stripSearchMarkup(snippetMatch?.[1] || '');
    if (!url || !title || /(^|\\.)bing\\.com$/i.test(domainOf(url))) continue;
    out.push({ title, url, snippet, imageUrl: imageFromMarkup(markup), domain: domainOf(url), source: 'bing' });
  }
  return unique(out);
}

function parseDdg(html) {
  const source = String(html || '');
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = re.exec(source))) {
    const tag = '<a ' + match[1] + '>';
    if (!/result__a/.test(attr(tag, 'class'))) continue;
    const url = cleanSearchUrl(attr(tag, 'href'));
    const title = stripSearchMarkup(match[2]);
    if (!url || !title) continue;
    const from = Math.max(0, match.index - 500);
    const context = source.slice(from, Math.min(source.length, re.lastIndex + 1500));
    const snippetMatch = context.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div)>/i);
    out.push({ title, url, snippet: stripSearchMarkup(snippetMatch?.[1] || ''), imageUrl: imageFromMarkup(context), domain: domainOf(url), source: 'duckduckgo' });
  }
  return unique(out);
}
function parseNews(xml) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = re.exec(xml))) {
    const item = match[1];
    const title = stripSearchMarkup((item.match(/<title>([\s\S]*?)<\/title>/i) || [,''])[1]);
    const url = cleanSearchUrl((item.match(/<link>([\s\S]*?)<\/link>/i) || [,''])[1]);
    const snippet = stripSearchMarkup((item.match(/<description>([\s\S]*?)<\/description>/i) || [,''])[1]);
    const publishedAt = stripSearchMarkup((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [,''])[1]);
    const imageUrl = cleanSearchUrl((item.match(/<media:thumbnail[^>]+url=["']([^"']+)/i) || [,''])[1])
      || cleanSearchUrl((item.match(/<enclosure[^>]+url=["']([^"']+)/i) || [,''])[1]);
    if (url && title) out.push({ title, url, snippet, publishedAt, imageUrl, domain: domainOf(url), source: 'google-news-rss' });
  }
  return unique(out);
}
function queryFor(raw, mode) {
  const q = String(raw || '').trim();
  if (!q) throw new Error('Masukkan kata kunci pencarian.');
  if (q.length > 250) throw new Error('Kata kunci maksimal 250 karakter.');
  if (mode === 'posts') return q + ' site:instagram.com/p/';
  if (mode === 'reels') return q + ' site:instagram.com/reel/';
  if (mode === 'profiles') return q + ' site:instagram.com -inurl:/p/ -inurl:/reel/';
  return q;
}
function score(items, query) {
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 1);
  return items.map((item, index) => {
    const haystack = (item.title + ' ' + item.snippet + ' ' + item.url).toLowerCase();
    return { ...item, score: Number((10 - index * .25 + terms.reduce((n, term) => n + (haystack.includes(term) ? 1.5 : 0), 0)).toFixed(2)) };
  }).sort((a,b) => b.score - a.score);
}
function state(name) {
  if (!providerState.has(name)) providerState.set(name, { failures: 0, openedAt: 0 });
  return providerState.get(name);
}
async function request(url, options, timeoutMs) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  if (!response.ok) {
    const error = new Error('HTTP ' + response.status);
    if ([403,429,503].includes(response.status)) error.noRetry = true;
    throw error;
  }
  return response.text();
}
async function providerSearch(name, query, opts) {
  const { lang, region, limit, page, offset, timeoutMs } = opts;
  if (name === 'google') {
    const params = new URLSearchParams({ q: query, num: String(Math.min(30, Math.max(10, limit))), hl: lang, gl: region, start: String(offset) });
    const html = await request('https://www.google.com/search?' + params, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36', 'Accept-Language': lang + '-' + region + ',' + lang + ';q=0.9' }
    }, timeoutMs);
    if (/unusual traffic|captcha|sorry\/index/i.test(html)) { const e = new Error('Google meminta verifikasi CAPTCHA.'); e.noRetry = true; throw e; }
    const results = parseGoogle(html);
    if (!results.length) throw new Error('Google tidak mengembalikan hasil organik yang dapat dibaca.');
    return results.slice(0, limit);
  }
  if (name === 'ddg') {
    const body = new URLSearchParams({ q: query, kl: region.toLowerCase() === 'id' ? 'id-id' : 'wt-wt', s: String(offset) });
    const html = await request('https://html.duckduckgo.com/html/', {
      method: 'POST',
      headers: { 'User-Agent': 'Mozilla/5.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }, timeoutMs);
    return parseDdg(html).slice(0, limit);
  }
  if (name === 'bing') {
    const params = new URLSearchParams({ q: query, count: String(Math.min(30, Math.max(10, limit))), first: String(offset + 1), mkt: lang + '-' + region });
    const html = await request('https://www.bing.com/search?' + params, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36', 'Accept-Language': lang + '-' + region + ',' + lang + ';q=0.9' }
    }, timeoutMs);
    const results = parseBing(html);
    if (!results.length) throw new Error('Bing tidak mengembalikan hasil organik yang dapat dibaca.');
    return results.slice(0, limit);
  }
  if (name === 'news') {
    const params = new URLSearchParams({ q: query, hl: lang + '-' + region, gl: region, ceid: region + ':' + lang });
    const xml = await request('https://news.google.com/rss/search?' + params, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OcarlizSearch/1.0)' } }, timeoutMs);
    return parseNews(xml).slice(0, limit);
  }
  throw new Error('Provider tidak didukung.');
}
export async function googleSearch(rawQuery, {
  mode = 'web', provider = 'auto', limit = 7, page = 1,
  lang = 'id', region = 'ID', timeoutMs = 10000
} = {}) {
  const query = queryFor(rawQuery, mode);
  const safeLimit = Math.max(1, Math.min(10, Number(limit) || 7));
  const safePage = Math.max(1, Math.min(20, Number(page) || 1));
  const providers = provider === 'auto' ? ['google', 'ddg', 'bing'] : [provider];
  if (providers.some(name => !['google','ddg','bing','news'].includes(name))) throw new Error('Provider harus auto, google, ddg, atau news.');
  const key = crypto.createHash('sha256').update(JSON.stringify({ query, providers, safeLimit, safePage, lang, region })).digest('hex');
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { ...cached.value, meta: { ...cached.value.meta, cacheHit: true } };
  const diskFile = path.join(CACHE_DIR, key + '.json');
  try {
    const disk = JSON.parse(fs.readFileSync(diskFile, 'utf8'));
    if (disk.expiresAt > Date.now()) { cache.set(key, disk); return { ...disk.value, meta: { ...disk.value.meta, cacheHit: true } }; }
  } catch {}
  const started = Date.now(), attempts = [];
  let results = [], providerUsed = null, hasNextPage = false;
  for (const name of providers) {
    const circuit = state(name);
    if (circuit.openedAt && Date.now() - circuit.openedAt < 5 * 60_000) { attempts.push({ provider: name, status: 'circuit_open' }); continue; }
    try {
      const delay = Math.max(0, 1200 - (Date.now() - lastRequestAt));
      if (delay) await sleep(delay + Math.floor(Math.random() * 250));
      lastRequestAt = Date.now();
      const found = await providerSearch(name, query, { lang, region, limit: safeLimit + 1, page: safePage, offset: (safePage - 1) * safeLimit, timeoutMs });
      circuit.failures = 0;
      circuit.openedAt = 0;
      attempts.push({ provider: name, status: 'ok', count: found.length });
      if (found.length) { results = found; hasNextPage = found.length > safeLimit; providerUsed = name; break; }\n      throw new Error(name.toUpperCase() + ' tidak menemukan hasil yang dapat dibaca.');
    } catch (error) {
      circuit.failures += 1;
      if (circuit.failures >= 2) circuit.openedAt = Date.now();
      attempts.push({ provider: name, status: 'error', message: error.message });
      if (error.noRetry) continue;
    }
  }
  const ranked = score(unique(results), query).slice(0, safeLimit);
  const output = {
    query, page: safePage, limit: safeLimit, results: ranked,
    meta: { providerUsed, cacheHit: false, count: ranked.length, durationMs: Date.now() - started, attempts, hasNextPage }
  };
  if (ranked.length) {
    const entry = { expiresAt: Date.now() + CACHE_TTL, value: output };
    cache.set(key, entry);
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(diskFile, JSON.stringify(entry)); } catch {}
  }
  return output;
}
export { queryFor };