import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SearchEngine } from './google-toolkit/searchEngine.js';
import { QueryBuilder } from './google-toolkit/queryBuilder.js';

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
  const blocks = [...source.matchAll(/<li\b[^>]*class=["'][^"']*b_algo[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)];
  const out = [];
  for (const block of blocks) {
    const markup = block[1];
    const anchor = markup.match(/<h2\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>\s*<\/h2>/i);
    if (!anchor) continue;
    const url = cleanSearchUrl(attr('<a ' + anchor[1] + '>', 'href'));
    const title = stripSearchMarkup(anchor[2]);
    const snippetMatch = markup.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)
      || markup.match(/class=["'][^"']*b_caption[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const snippet = stripSearchMarkup(snippetMatch?.[1] || '');
    if (!url || !title || /(^|\.)bing\.com$/i.test(domainOf(url))) continue;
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

function queryFor(raw, mode = 'web') {
  const query = String(raw || '').trim();
  if (!query) throw new Error('Masukkan kata kunci pencarian.');
  if (query.length > 250) throw new Error('Kata kunci maksimal 250 karakter.');
  const builder = new QueryBuilder(query);
  if (mode === 'posts') builder.instagramPosts();
  else if (mode === 'reels') builder.instagramReels();
  else if (mode === 'profiles') builder.instagramProfiles();
  else if (mode !== 'web') throw new Error('Mode pencarian tidak dikenal: ' + mode);
  return builder.build();
}

async function fetchText(url, options, timeoutMs) {
  const response = await fetch(url, {
    ...options,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const error = new Error('HTTP ' + response.status);
    if ([403, 429, 503].includes(response.status)) error.noRetry = true;
    throw error;
  }
  return response.text();
}

export class GoogleProvider {
  name = 'google';
  async search(query, { lang = 'id', region = 'ID', limit = 10, offset = 0, timeoutMs = 10000 } = {}) {
    const params = new URLSearchParams({
      q: query,
      num: String(Math.min(30, Math.max(10, limit))),
      hl: lang,
      gl: region,
      start: String(Math.max(0, offset))
    });
    const html = await fetchText('https://www.google.com/search?' + params.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': lang + '-' + region + ',' + lang + ';q=0.9,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    }, timeoutMs);
    if (/unusual traffic|captcha|sorry\/index|automated queries/i.test(html)) {
      const error = new Error('Google meminta verifikasi CAPTCHA atau membatasi permintaan.');
      error.noRetry = true;
      throw error;
    }
    const results = parseGoogle(html).slice(0, limit);
    if (!results.length) throw new Error('Google tidak mengembalikan hasil organik yang dapat dibaca.');
    return results;
  }
}

export class DuckDuckGoProvider {
  name = 'ddg';
  async search(query, { region = 'ID', limit = 10, offset = 0, timeoutMs = 10000 } = {}) {
    const body = new URLSearchParams({
      q: query,
      kl: String(region).toLowerCase() === 'id' ? 'id-id' : 'wt-wt',
      s: String(Math.max(0, offset))
    });
    const html = await fetchText('https://html.duckduckgo.com/html/', {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html,application/xhtml+xml'
      },
      body: body.toString()
    }, timeoutMs);
    const results = parseDdg(html).slice(0, limit);
    if (!results.length) throw new Error('DuckDuckGo tidak mengembalikan hasil yang dapat dibaca.');
    return results;
  }
}

export class BingProvider {
  name = 'bing';
  async search(query, { lang = 'id', region = 'ID', limit = 10, offset = 0, timeoutMs = 10000 } = {}) {
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(30, Math.max(10, limit))),
      first: String(Math.max(1, offset + 1)),
      mkt: lang + '-' + region
    });
    const html = await fetchText('https://www.bing.com/search?' + params.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': lang + '-' + region + ',' + lang + ';q=0.9'
      }
    }, timeoutMs);
    const results = parseBing(html).slice(0, limit);
    if (!results.length) throw new Error('Bing tidak mengembalikan hasil organik yang dapat dibaca.');
    return results;
  }
}

export class GoogleNewsProvider {
  name = 'news';
  async search(query, { lang = 'id', region = 'ID', limit = 10, timeoutMs = 10000 } = {}) {
    const params = new URLSearchParams({
      q: query,
      hl: lang + '-' + region,
      gl: region.toUpperCase(),
      ceid: region.toUpperCase() + ':' + lang
    });
    const xml = await fetchText('https://news.google.com/rss/search?' + params.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OcarlizSearch/1.0)',
        Accept: 'application/rss+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    }, timeoutMs);
    return parseNews(xml).slice(0, limit);
  }
}

const searchEngine = new SearchEngine({
  providers: [
    new GoogleProvider(),
    new DuckDuckGoProvider(),
    new BingProvider(),
    new GoogleNewsProvider()
  ],
  cacheDir: CACHE_DIR,
  cacheTtlMs: CACHE_TTL,
  minDelayMs: 1200,
  jitterMs: 250,
  failureThreshold: 2,
  resetTimeoutMs: 5 * 60_000
});

export async function googleSearch(rawQuery, options = {}) {
  const query = queryFor(rawQuery, options.mode || 'web');
  return searchEngine.search(query, {
    lang: options.lang || 'id',
    region: options.region || 'ID',
    limit: options.limit || 7,
    page: options.page || 1,
    provider: options.provider || 'auto',
    useCache: options.useCache !== false,
    timeoutMs: options.timeoutMs || 10000
  });
}

export function searchProviderStatus() {
  return searchEngine.providerStatus();
}

export { queryFor };
