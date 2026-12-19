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
  return String(value).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
function strip(value = '') { return decode(String(value).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
export function cleanSearchUrl(raw = '') {
  let value = decode(String(raw).trim());
  try {
    if (value.startsWith('/url?')) value = new URL(value, 'https://www.google.com').searchParams.get('q') || '';
    if (value.startsWith('//')) value = 'https:' + value;
    if (value.includes('duckduckgo.com/l/?')) value = new URL(value).searchParams.get('uddg') || value;
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    for (const key of ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','igshid']) url.searchParams.delete(key);
    return url.toString();
  } catch { return null; }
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
function parseGoogle(html) {
  const out = [];
  const blocks = html.match(/<div[^>]+class="[^"]*g[^"]*"[^>]*>[\s\S]*?<\/div>\s*<\/div>/gi) || [];
  for (const block of blocks) {
    const link = block.match(/<a[^>]+href="([^"]+)"[^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/i);
    if (!link) continue;
    const url = cleanSearchUrl(link[1]), title = strip(link[2]);
    if (!url || !title || url.includes('google.com/search')) continue;
    const snippet = strip((block.match(/<div[^>]+class="[^"]*VwiC3b[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [,''])[1]);
    out.push({ title, url, snippet, domain: domainOf(url), source: 'google' });
  }
  if (!out.length) {
    const re = /<a[^>]+href="(\/url\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
    while ((m = re.exec(html))) { const url = cleanSearchUrl(m[1]), title = strip(m[2]); if (url && title.length > 2 && !url.includes('google.com')) out.push({ title, url, snippet: '', domain: domainOf(url), source: 'google' }); }
  }
  return unique(out);
}
function parseDdg(html) {
  const out = [], re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="[^"]*result__a[^"]*"|$)/gi; let m;
  while ((m = re.exec(html))) {
    const url = cleanSearchUrl(m[1]), title = strip(m[2]);
    const snippet = strip((m[3].match(/(?:class="[^"]*result__snippet[^"]*"[^>]*>)([\s\S]*?)(?:<\/(?:a|div)>)/i) || [,''])[1]);
    if (url && title) out.push({ title, url, snippet, domain: domainOf(url), source: 'duckduckgo' });
  }
  return unique(out);
}
function parseNews(xml) {
  const out = [], re = /<item>([\s\S]*?)<\/item>/gi; let m;
  while ((m = re.exec(xml))) {
    const item = m[1], title = strip((item.match(/<title>([\s\S]*?)<\/title>/i) || [,''])[1]);
    const url = cleanSearchUrl((item.match(/<link>([\s\S]*?)<\/link>/i) || [,''])[1]);
    const snippet = strip((item.match(/<description>([\s\S]*?)<\/description>/i) || [,''])[1]);
    const publishedAt = ((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [,''])[1] || '').trim();
    if (url && title) out.push({ title, url, snippet, publishedAt, domain: domainOf(url), source: 'google-news-rss' });
  }
  return unique(out);
}
function queryFor(raw, mode) {
  const q = String(raw || '').trim();
  if (!q) throw new Error('Masukkan kata kunci pencarian.');
  if (mode === 'posts') return q + ' site:instagram.com/p/';
  if (mode === 'reels') return q + ' site:instagram.com/reel/';
  if (mode === 'profiles') return q + ' site:instagram.com -inurl:/p/ -inurl:/reel/';
  return q;
}
function score(items, query) {
  const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 1);
  return items.map((item, index) => {
    const haystack = (item.title + ' ' + item.snippet + ' ' + item.url).toLowerCase();
    return { ...item, score: Number((10 - index * .35 + terms.reduce((n, term) => n + (haystack.includes(term) ? 1.5 : 0), 0)).toFixed(2)) };
  }).sort((a,b) => b.score - a.score);
}
function state(name) {
  if (!providerState.has(name)) providerState.set(name, { failures: 0, openedAt: 0 });
  return providerState.get(name);
}
async function request(url, options, timeoutMs) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const error = new Error('HTTP ' + response.status);
    if ([403,429,503].includes(response.status)) error.noRetry = true;
    throw error;
  }
  return response.text();
}
async function providerSearch(name, query, opts) {
  const { lang, region, limit, timeoutMs } = opts;
  if (name === 'google') {
    const params = new URLSearchParams({ q: query, num: String(Math.min(30, Math.max(10, limit))), hl: lang, gl: region, gbv: '1' });
    const html = await request('https://www.google.com/search?' + params, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36', 'Accept-Language': lang + '-' + region + ',' + lang + ';q=0.9' } }, timeoutMs);
    if (/unusual traffic|captcha|sorry\/index/i.test(html)) { const e = new Error('Google meminta verifikasi CAPTCHA.'); e.noRetry = true; throw e; }
    return parseGoogle(html).slice(0, limit);
  }
  if (name === 'ddg') {
    const body = new URLSearchParams({ q: query, kl: region.toLowerCase() === 'id' ? 'id-id' : 'wt-wt' });
    const html = await request('https://html.duckduckgo.com/html/', { method: 'POST', headers: { 'User-Agent': 'Mozilla/5.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() }, timeoutMs);
    return parseDdg(html).slice(0, limit);
  }
  const params = new URLSearchParams({ q: query, hl: lang + '-' + region, gl: region, ceid: region + ':' + lang });
  const xml = await request('https://news.google.com/rss/search?' + params, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OcarlizSearch/1.0)' } }, timeoutMs);
  return parseNews(xml).slice(0, limit);
}
export async function googleSearch(rawQuery, { mode = 'web', provider = 'auto', limit = 7, lang = 'id', region = 'ID', timeoutMs = 10000 } = {}) {
  const query = queryFor(rawQuery, mode);
  const safeLimit = Math.max(1, Math.min(10, Number(limit) || 7));
  const providers = provider === 'auto' ? (mode === 'web' ? ['google','ddg','news'] : ['google','ddg']) : [provider];
  if (providers.some(name => !['google','ddg','news'].includes(name))) throw new Error('Provider harus auto, google, ddg, atau news.');
  const key = crypto.createHash('sha256').update(JSON.stringify({ query, providers, safeLimit, lang, region })).digest('hex');
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return { ...cached.value, meta: { ...cached.value.meta, cacheHit: true } };
  const diskFile = path.join(CACHE_DIR, key + '.json');
  try {
    const disk = JSON.parse(fs.readFileSync(diskFile, 'utf8'));
    if (disk.expiresAt > Date.now()) { cache.set(key, disk); return { ...disk.value, meta: { ...disk.value.meta, cacheHit: true } }; }
  } catch {}
  const started = Date.now(), attempts = [];
  let results = [], providerUsed = null;
  for (const name of providers) {
    const s = state(name);
    if (s.openedAt && Date.now() - s.openedAt < 5 * 60_000) { attempts.push({ provider: name, status: 'circuit_open' }); continue; }
    try {
      const delay = Math.max(0, 1600 - (Date.now() - lastRequestAt));
      if (delay) await sleep(delay + Math.floor(Math.random() * 300));
      lastRequestAt = Date.now();
      const found = await providerSearch(name, query, { lang, region, limit: safeLimit, timeoutMs });
      s.failures = 0; s.openedAt = 0;
      attempts.push({ provider: name, status: 'ok', count: found.length });
      if (found.length) { results = found; providerUsed = name; break; }
    } catch (error) {
      s.failures += 1; if (s.failures >= 2) s.openedAt = Date.now();
      attempts.push({ provider: name, status: 'error', message: error.message });
      if (error.noRetry) continue;
    }
  }
  const ranked = score(unique(results), query).slice(0, safeLimit);
  const output = { query, results: ranked, meta: { providerUsed, cacheHit: false, count: ranked.length, durationMs: Date.now() - started, attempts } };
  if (ranked.length) {
    const entry = { expiresAt: Date.now() + CACHE_TTL, value: output };
    cache.set(key, entry);
    try { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(diskFile, JSON.stringify(entry)); } catch {}
  }
  return output;
}
export { queryFor };
