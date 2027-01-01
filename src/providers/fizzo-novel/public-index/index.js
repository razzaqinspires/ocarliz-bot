import https from 'node:https';
const DDG_HTML_URL = 'https://html.duckduckgo.com/html/';
const DDG_LITE_URL = 'https://lite.duckduckgo.com/lite/';
const BING_RSS_URL = 'https://www.bing.com/search';
const MAX_ALLOWED_PAGES = 5;
const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_ITEMS = 60;
const DEFAULT_DELAY_MS = 2500;
const MIN_DELAY_MS = 1200;
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_HEADERS = Object.freeze({
  'user-agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
});
const GENERIC_TITLES = new Set([
  'fizzo', 'fizzo novel', 'start reading', 'start reading.',
  'fizzo: ignite the storyteller in you', 'cerita gratis untuk semua pembaca',
  'baca novel gratis'
]);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 60 * 60_000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, Math.min(date - now, 60 * 60_000)) : null;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
}

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, number) => {
      const code = Number(number);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([a-f0-9]+);/gi, (_, number) => {
      const code = Number.parseInt(number, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function normalizeText(value, max = 300) {
  return decodeHtml(String(value ?? '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function attributes(openTag) {
  const output = {};
  const source = String(openTag || '').replace(/^<\/?[a-z0-9:-]+/i, '').replace(/\/?\s*>$/, '');
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match;
  while ((match = pattern.exec(source))) {
    output[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return output;
}

function hasClass(openTag, className) {
  const classes = String(attributes(openTag).class || '').split(/\s+/);
  return classes.includes(className);
}

function findTagBlocks(source, tagName, className = '') {
  const html = String(source || '');
  const normalizedTag = String(tagName).toLowerCase();
  const opening = new RegExp('<' + tagName + '\\b[^>]*>', 'gi');
  const token = new RegExp('<\\/?' + tagName + '\\b[^>]*>', 'gi');
  const blocks = [];
  let open;
  while ((open = opening.exec(html))) {
    if (className && !hasClass(open[0], className)) continue;
    const start = open.index;
    if (VOID_TAGS.has(normalizedTag) || /\/\s*>$/.test(open[0])) {
      blocks.push({ html: open[0], openTag: open[0], start, end: opening.lastIndex });
      continue;
    }
    let depth = 1;
    token.lastIndex = opening.lastIndex;
    let current;
    let end = -1;
    while ((current = token.exec(html))) {
      const closing = /^<\//.test(current[0]);
      const selfClosing = /\/\s*>$/.test(current[0]);
      if (closing) depth--;
      else if (!selfClosing && !VOID_TAGS.has(normalizedTag)) depth++;
      if (depth === 0) {
        end = token.lastIndex;
        break;
      }
    }
    if (end < 0) continue;
    blocks.push({ html: html.slice(start, end), openTag: open[0], start, end });
    opening.lastIndex = end;
  }
  return blocks;
}
function firstTagBlock(source, tagName, className) {
  return findTagBlocks(source, tagName, className)[0] || null;
}

function tagText(source, tagName, className) {
  const block = firstTagBlock(source, tagName, className);
  return block ? normalizeText(block.html) : '';
}

function tagAttribute(source, tagName, selector, attribute) {
  const block = findTagBlocks(source, tagName).find(item => {
    const attrs = attributes(item.openTag);
    return !selector || hasClass(item.openTag, selector)
      || attrs.property === selector || attrs.name === selector;
  });
  return block ? String(attributes(block.openTag)[String(attribute).toLowerCase()] || '') : '';
}

function ensureHttps(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return 'https:' + raw;
  return raw;
}

export function unwrapRedirectUrl(rawHref) {
  if (!rawHref) return '';
  const trimmed = String(rawHref).trim();
  if (!trimmed) return '';
  const normalized = trimmed.startsWith('//')
    ? 'https:' + trimmed
    : trimmed.startsWith('/')
      ? 'https://duckduckgo.com' + trimmed
      : trimmed;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (['duckduckgo.com', 'www.duckduckgo.com', 'html.duckduckgo.com', 'lite.duckduckgo.com'].includes(host)) {
      const target = parsed.searchParams.get('uddg') || parsed.searchParams.get('url');
      return target ? decodeURIComponentSafe(target) : '';
    }
    if ((host === 'bing.com' || host.endsWith('.bing.com')) && parsed.pathname === '/ck/a') {
      const encoded = parsed.searchParams.get('u') || '';
      if (encoded.startsWith('a1')) {
        try {
          const target = Buffer.from(encoded.slice(2), 'base64url').toString('utf8');
          return /^https:\/\//i.test(target) ? target : '';
        } catch { return ''; }
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function decodeURIComponentSafe(value) {
  try { return decodeURIComponent(String(value)); } catch { return String(value); }
}

function isFizzoHost(value) {
  try {
    const parsed = new URL(ensureHttps(value));
    return parsed.protocol === 'https:' && ['fizzo.org', 'www.fizzo.org'].includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function extractBookId(rawInput) {
  const value = unwrapRedirectUrl(rawInput).trim();
  if (/^\d{10,30}$/.test(value)) return value;
  if (!value) return null;
  try {
    const parsed = new URL(ensureHttps(value));
    if (!isFizzoHost(parsed.toString()) || parsed.pathname !== '/page/share/') return null;
    const id = parsed.searchParams.get('bid') || parsed.searchParams.get('book_id') || '';
    return /^\d{10,30}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function cleanTitle(raw) {
  const title = normalizeText(raw, 200);
  if (!title) return null;
  const cleaned = title
    .replace(/\s*[-|–—]\s*(?:baca\s+novel(?:\s+gratis)?\s+di\s+)?fizzo(?:\s+novel)?(?:\s*[:|-].*)?$/i, '')
    .replace(/^fizzo(?:\s+novel)?\s*[-|–—:]\s*/i, '')
    .trim();
  if (!cleaned || GENERIC_TITLES.has(cleaned.toLowerCase())) return null;
  return cleaned;
}

export function buildSearchQuery(rawQuery, { exact = false, scope = 'share' } = {}) {
  const query = normalizeText(rawQuery, 120);
  if (!query) return '';
  const prefix = scope === 'all' ? 'site:fizzo.org' : 'site:fizzo.org/page/share/';
  const term = exact ? '"' + query.replace(/^["']+|["']+$/g, '') + '"' : query;
  return prefix + ' ' + term;
}

function challengeDetected(html) {
  const lower = String(html || '').toLowerCase();
  return lower.includes('unfortunately, bots use duckduckgo too')
    || lower.includes('please complete the following challenge')
    || lower.includes('select all squares containing')
    || lower.includes('anomaly-modal')
    || lower.includes('challenge-form');
}

function parseFizzoResultBlock(block, query, searchQuery, source) {
  if (/result--ad|result--no-result/i.test(block.html)) return null;
  const anchor = firstTagBlock(block.html, 'a', 'result__a');
  if (!anchor) return null;
  const href = attributes(anchor.openTag).href || '';
  const targetUrl = unwrapRedirectUrl(href);
  const displayUrl = tagText(block.html, 'a', 'result__url') || tagText(block.html, 'span', 'result__url');
  const candidate = [targetUrl, displayUrl, href].map(extractBookId).find(Boolean);
  if (!candidate) return null;
  const title = cleanTitle(anchor.html);
  if (!title) return null;
  const canonicalUrl = 'https://www.fizzo.org/page/share/?bid=' + candidate;
  const snippet = tagText(block.html, 'a', 'result__snippet')
    || tagText(block.html, 'div', 'result__snippet')
    || tagText(block.html, 'td', 'result-snippet');
  return {
    bookId: candidate,
    title,
    author: null,
    description: normalizeText(snippet, 240),
    coverUrl: null,
    url: canonicalUrl,
    status: 200,
    needsJsRendering: false,
    source,
    matchedQueries: [query],
    searchQuery,
    error: null,
    scrapedAt: new Date().toISOString()
  };
}

function parseDdgHtmlResults(html, rawQuery, searchQuery) {
  const items = [];
  let skippedNoId = 0;
  const resultBlocks = findTagBlocks(html, 'div', 'result');
  for (const block of resultBlocks) {
    if (/result--ad|result--no-result/.test(attributes(block.openTag).class || '')) continue;
    const anchor = firstTagBlock(block.html, 'a', 'result__a');
    if (!anchor) continue;
    const href = attributes(anchor.openTag).href || '';
    const target = unwrapRedirectUrl(href);
    const id = extractBookId(target) || extractBookId(tagText(block.html, 'a', 'result__url')) || extractBookId(href);
    if (!id) {
      if (isFizzoHost(target) || /fizzo\.org/i.test(href)) skippedNoId++;
      continue;
    }
    const title = cleanTitle(anchor.html);
    if (!title) continue;
    items.push({
      bookId: id,
      title,
      author: null,
      description: tagText(block.html, 'a', 'result__snippet') || tagText(block.html, 'div', 'result__snippet'),
      coverUrl: null,
      url: 'https://www.fizzo.org/page/share/?bid=' + id,
      status: 200,
      needsJsRendering: false,
      source: 'ddg-html',
      matchedQueries: [rawQuery],
      searchQuery,
      error: null,
      scrapedAt: new Date().toISOString()
    });
  }
  return { items: uniqueByBookId(items), skippedNoId };
}

function parseDdgLiteResults(html, rawQuery, searchQuery) {
  const items = [];
  let skippedNoId = 0;
  const rows = findTagBlocks(html, 'tr');
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const anchor = firstTagBlock(row.html, 'a', 'result-link');
    if (!anchor) continue;
    const href = attributes(anchor.openTag).href || '';
    const target = unwrapRedirectUrl(href);
    const id = extractBookId(target) || extractBookId(tagText(row.html, 'span', 'link-text')) || extractBookId(href);
    if (!id) {
      if (isFizzoHost(target) || /fizzo\.org/i.test(href)) skippedNoId++;
      continue;
    }
    let snippet = tagText(row.html, 'td', 'result-snippet');
    if (!snippet && rows[index + 1]) snippet = tagText(rows[index + 1].html, 'td', 'result-snippet');
    if (!snippet && rows[index + 2]) snippet = tagText(rows[index + 2].html, 'td', 'result-snippet');
    const title = cleanTitle(anchor.html);
    if (!title) continue;
    items.push({
      bookId: id,
      title,
      author: null,
      description: snippet,
      coverUrl: null,
      url: 'https://www.fizzo.org/page/share/?bid=' + id,
      status: 200,
      needsJsRendering: false,
      source: 'ddg-lite',
      matchedQueries: [rawQuery],
      searchQuery,
      error: null,
      scrapedAt: new Date().toISOString()
    });
  }
  return { items: uniqueByBookId(items), skippedNoId };
}

function uniqueByBookId(items) {
  const map = new Map();
  for (const item of items) {
    if (!map.has(item.bookId)) map.set(item.bookId, item);
    else {
      const previous = map.get(item.bookId);
      map.set(item.bookId, {
        ...previous,
        title: item.title || previous.title,
        description: item.description || previous.description,
        source: previous.source === item.source ? previous.source : previous.source + '+' + item.source,
        matchedQueries: [...new Set([...(previous.matchedQueries || []), ...(item.matchedQueries || [])])]
      });
    }
  }
  return [...map.values()].slice(0, MAX_ITEMS);
}

function extractNextPageForm(html, baseEndpoint) {
  for (const form of findTagBlocks(html, 'form')) {
    const inputMatches = [...form.html.matchAll(/<input\b[^>]*>/gi)];
    const params = new URLSearchParams();
    let offset = 0;
    let query = '';
    for (const [inputTag] of inputMatches) {
      const attrs = attributes(inputTag);
      const name = attrs.name;
      if (!name || ['submit', 'button', 'reset'].includes(String(attrs.type || '').toLowerCase())) continue;
      params.set(name, attrs.value || '');
      if (name === 's') offset = Number(attrs.value || 0);
      if (name === 'q') query = attrs.value || '';
    }
    const buttonText = normalizeText(form.html);
    if (!query || (!Number.isFinite(offset) || offset <= 0) && !/next/i.test(buttonText)) continue;
    const action = attributes(form.openTag).action || baseEndpoint;
    let url;
    try { url = new URL(action, baseEndpoint); } catch { continue; }
    if (!['duckduckgo.com', 'html.duckduckgo.com', 'lite.duckduckgo.com'].includes(url.hostname.toLowerCase())) continue;
    return { url: url.toString(), params };
  }
  return null;
}

async function fetchSearchPage(url, {
  method = 'GET',
  body = null,
  referer = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch
} = {}) {
  const headers = { ...DEFAULT_HEADERS };
  if (referer) headers.referer = referer;
  if (body) headers['content-type'] = 'application/x-www-form-urlencoded';
  const response = await fetchImpl(url, {
    method,
    headers,
    body: body ? body.toString() : undefined,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });
  const contentLength = Number(response.headers?.get?.('content-length') || 0);
  if (contentLength > MAX_RESPONSE_BYTES) throw new Error('Respons pencarian melebihi batas ukuran.');
  const html = await response.text();
  if (Buffer.byteLength(html, 'utf8') > MAX_RESPONSE_BYTES) throw new Error('Respons pencarian melebihi batas ukuran.');
  return { status: response.status, ok: response.ok, html, url: response.url || url, headers: response.headers };
}


function requestBingRss(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.hostname !== 'www.bing.com' || target.pathname !== '/search') {
    return Promise.reject(new Error('Bing RSS request target is not allowlisted.'));
  }
  return new Promise((resolve, reject) => {
    const request = https.get(target, {
      headers: {
        ...DEFAULT_HEADERS,
        accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
        referer: 'https://www.bing.com/'
      }
    }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(new Error('Bing RSS response exceeded the size limit.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const headers = response.headers || {};
        resolve({
          status: Number(response.statusCode) || 502,
          ok: Number(response.statusCode) >= 200 && Number(response.statusCode) < 300,
          url: target.toString(),
          headers: { get: name => headers[String(name).toLowerCase()] ?? null },
          async text() { return body; }
        });
      });
    });
    request.setTimeout(timeoutMs, () => {
      const error = new Error('Bing RSS request timed out.');
      error.code = 'FIZZO_BING_TIMEOUT';
      request.destroy(error);
    });
    request.on('error', reject);
  });
}

function readXmlTag(source, name) {
  const pattern = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)<\\/' + name + '>', 'i');
  const match = String(source || '').match(pattern);
  if (!match) return '';
  const content = match[1].replace(/<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>/g, '$1');
  return normalizeText(content, 500);
}

function parseBingRssResults(xml, rawQuery, searchQuery) {
  const items = [];
  const blocks = String(xml || '').match(/<item\\b[^>]*>[\\s\\S]*?<\\/item>/gi) || [];
  for (const block of blocks) {
    const title = cleanTitle(readXmlTag(block, 'title'));
    const link = readXmlTag(block, 'link');
    const description = readXmlTag(block, 'description');
    const candidates = [link, ...(description.match(/https?:\\/\\/[^\\s<>"']+/gi) || [])];
    const bookId = candidates.map(extractBookId).find(Boolean);
    if (!bookId || !title) continue;
    items.push({
      bookId, title, author: null,
      description: normalizeText(description.replace(/https?:\\/\\/[^\\s<>"']+/gi, ''), 240),
      coverUrl: null,
      url: 'https://www.fizzo.org/page/share/?bid=' + bookId,
      status: 200,
      needsJsRendering: false,
      source: 'bing-rss',
      matchedQueries: [rawQuery],
      searchQuery,
      error: null,
      scrapedAt: new Date().toISOString()
    });
  }
  return uniqueByBookId(items);
}

async function runBingRssProvider(rawQuery, options, dependencies) {
  const { bingFetchImpl, now } = dependencies;
  const searchQuery = buildSearchQuery(rawQuery, { exact: Boolean(options.exact), scope: options.scope || 'share' });
  const url = new URL(BING_RSS_URL);
  url.searchParams.set('q', searchQuery);
  url.searchParams.set('format', 'rss');
  url.searchParams.set('setlang', 'id');
  url.searchParams.set('cc', 'ID');
  url.searchParams.set('count', '20');
  try {
    const response = await bingFetchImpl(url.toString(), { timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS });
    const status = Number(response?.status) || 0;
    if ([202, 403, 429].includes(status)) {
      const retryAfter = parseRetryAfter(response.headers?.get?.('retry-after'), now());
      return {
        provider: 'bing-rss', query: rawQuery, searchQuery, items: [], skippedNoId: 0, blocked: true,
        error: 'Bing RSS membatasi permintaan (HTTP ' + status + ').'
          + (retryAfter ? ' Coba lagi setelah ' + Math.ceil(retryAfter / 1000) + ' detik.' : ''),
        fetchedPages: 1, hasNextPage: false
      };
    }
    if (!response?.ok && status !== 200) {
      return {
        provider: 'bing-rss', query: rawQuery, searchQuery, items: [], skippedNoId: 0, blocked: false,
        error: 'Bing RSS gagal (HTTP ' + (status || 'unknown') + ').', fetchedPages: 1, hasNextPage: false
      };
    }
    const xml = typeof response.text === 'function'
      ? await response.text()
      : String(response.body || response.html || '');
    if (Buffer.byteLength(xml, 'utf8') > MAX_RESPONSE_BYTES) throw new Error('Bing RSS response exceeded the size limit.');
    if (/captcha|unusual traffic|verify you are human/i.test(xml)) {
      return {
        provider: 'bing-rss', query: rawQuery, searchQuery, items: [], skippedNoId: 0, blocked: true,
        error: 'Bing RSS meminta verifikasi anti-bot. Pencarian dihentikan.',
        fetchedPages: 1, hasNextPage: false
      };
    }
    const items = parseBingRssResults(xml, rawQuery, searchQuery);
    return {
      provider: 'bing-rss', query: rawQuery, searchQuery, items, skippedNoId: 0, blocked: false,
      error: items.length ? null : 'Bing RSS tidak mengembalikan halaman share Fizzo dengan Book ID valid.',
      fetchedPages: 1, hasNextPage: false
    };
  } catch (cause) {
    const message = String(cause?.message || cause).slice(0, 180);
    const code = cause?.code || cause?.cause?.code || '';
    return {
      provider: 'bing-rss', query: rawQuery, searchQuery, items: [], skippedNoId: 0, blocked: false,
      error: code && !message.includes(code) ? message + ' (' + code + ')' : message,
      fetchedPages: 0, hasNextPage: false
    };
  }
}

async function runDdgProvider(providerName, rawQuery, options, dependencies) {
  const { fetchImpl, sleepImpl, now } = dependencies;
  const {
    pages = 1,
    delayMs = DEFAULT_DELAY_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    exact = false,
    scope = 'share'
  } = options;
  const isLite = providerName === 'ddg-lite';
  const baseEndpoint = isLite ? DDG_LITE_URL : DDG_HTML_URL;
  const searchQuery = buildSearchQuery(rawQuery, { exact, scope });
  const maxPages = Math.min(MAX_ALLOWED_PAGES, Math.max(1, Math.trunc(Number(pages) || 1)));
  const boundedDelay = Math.max(MIN_DELAY_MS, Math.min(15_000, Math.trunc(Number(delayMs) || DEFAULT_DELAY_MS)));
  const collected = [];
  let totalSkippedNoId = 0;
  let blocked = false;
  let error = null;
  let nextForm = null;
  let fetchedPages = 0;

  for (let page = 1; page <= maxPages; page++) {
    let response;
    try {
      if (page === 1) {
        const initial = new URL(baseEndpoint);
        initial.searchParams.set('q', searchQuery);
        initial.searchParams.set('kl', 'id-id');
        response = await fetchSearchPage(initial.toString(), {
          referer: baseEndpoint, timeoutMs, fetchImpl
        });
      } else if (nextForm) {
        response = await fetchSearchPage(nextForm.url, {
          method: 'POST', body: nextForm.params, referer: baseEndpoint, timeoutMs, fetchImpl
        });
      } else break;
    } catch (cause) {
      const message = String(cause?.message || cause).slice(0, 180);
      const code = cause?.code || cause?.cause?.code || '';
      error = code && !message.includes(code) ? message + ' (' + code + ')' : message;
      break;
    }

    fetchedPages++;
    if ([202, 403, 429].includes(response.status)) {
      blocked = true;
      const retryAfter = parseRetryAfter(response.headers?.get?.('retry-after'), now());
      error = providerName + ' membatasi permintaan (HTTP ' + response.status + ').'
        + (retryAfter ? ' Coba lagi setelah ' + Math.ceil(retryAfter / 1000) + ' detik.' : ' Coba lagi beberapa menit lagi.');
      break;
    }
    if (!response.ok) {
      error = providerName + ' gagal (HTTP ' + response.status + ').';
      break;
    }
    if (challengeDetected(response.html)) {
      blocked = true;
      error = providerName + ' meminta verifikasi anti-bot/CAPTCHA. Pencarian dihentikan tanpa melewati verifikasi.';
      break;
    }

    const parsed = isLite
      ? parseDdgLiteResults(response.html, rawQuery, searchQuery)
      : parseDdgHtmlResults(response.html, rawQuery, searchQuery);
    totalSkippedNoId += parsed.skippedNoId;
    collected.push(...parsed.items.slice(0, Math.max(0, MAX_ITEMS - collected.length)));
    nextForm = extractNextPageForm(response.html, baseEndpoint);
    if (collected.length >= MAX_ITEMS) break;
    if (!nextForm) break;
    if (page < maxPages) await sleepImpl(boundedDelay);
  }

  const items = uniqueByBookId(collected);
  return {
    provider: providerName,
    query: rawQuery,
    searchQuery,
    items,
    skippedNoId: totalSkippedNoId,
    blocked,
    error,
    fetchedPages,
    hasNextPage: Boolean(nextForm && fetchedPages >= maxPages)
  };
}

export class FizzoPublicIndexService {
  constructor({
    fetchImpl = globalThis.fetch,
    sleepImpl = sleep,
    now = () => Date.now(),
    timeoutMs = DEFAULT_TIMEOUT_MS,
    bingFetchImpl = requestBingRss
  } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('Node Fetch API is required.');
    if (typeof bingFetchImpl !== 'function') throw new TypeError('Bing RSS fetch implementation must be a function.');
    this.dependencies = { fetchImpl, sleepImpl, now, bingFetchImpl };
    this.timeoutMs = Math.max(1000, Math.min(30_000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS));
  }

  async search(query, options = {}) {
    const normalized = normalizeText(query, 120);
    if (normalized.length < 2) {
      return {
        provider: 'ddg-html',
        query: normalized,
        searchQuery: '',
        items: [],
        skippedNoId: 0,
        blocked: false,
        error: 'Masukkan kata kunci minimal 2 karakter.',
        fetchedPages: 0,
        hasNextPage: false
      };
    }
    const pages = Math.max(1, Math.min(MAX_ALLOWED_PAGES, Math.trunc(Number(options.pages) || 1)));
    const provider = options.provider || 'auto';
    if (!['auto', 'ddg-html', 'ddg-lite', 'bing-rss'].includes(provider)) throw new Error('Provider Fizzo tidak dikenal.');
    const config = {
      pages,
      delayMs: options.delayMs,
      timeoutMs: options.timeoutMs || this.timeoutMs,
      exact: Boolean(options.exact),
      scope: options.scope === 'all' ? 'all' : 'share'
    };
    if (provider === 'bing-rss') return runBingRssProvider(normalized, config, this.dependencies);
    if (provider !== 'auto') return runDdgProvider(provider, normalized, config, this.dependencies);

    const primary = await runDdgProvider('ddg-html', normalized, config, this.dependencies);
    // Do not switch endpoints when the source explicitly rate-limits or challenges us.
    // Fallback is reserved for ordinary upstream/network errors, not an anti-bot bypass.
    if (primary.blocked) return primary;
    if (primary.items.length > 0) return primary;
    const fallback = await runDdgProvider('ddg-lite', normalized, config, this.dependencies);
    if (fallback.blocked) {
      return { ...fallback, error: [primary.error, fallback.error].filter(Boolean).join(' | '), blocked: true };
    }
    if (fallback.items.length > 0 || !fallback.error) {
      return { ...fallback, fallbackFrom: primary.error || 'ddg-html tidak menemukan Book ID valid' };
    }
    // Bing RSS is a separate public index transport. It is used only after
    // ordinary network/empty failures; never after DDG rate limits or CAPTCHA.
    const bing = await runBingRssProvider(normalized, config, this.dependencies);
    if (bing.items.length > 0 || bing.blocked) {
      return { ...bing, fallbackFrom: [primary.error, fallback.error].filter(Boolean).join(' | ') };
    }
    return {
      ...bing,
      error: [primary.error, fallback.error, bing.error].filter(Boolean).join(' | '),
      blocked: false
    };
  }

  async verifySharePage(item, timeoutMs = this.timeoutMs) {
    const bookId = String(item?.bookId || '');
    const url = String(item?.url || '');
    if (!/^\d{10,30}$/.test(bookId) || extractBookId(url) !== bookId) {
      throw new Error('Book ID atau share URL tidak lolos validasi.');
    }
    let current = new URL(url);
    let response;
    for (let hop = 0; hop <= 3; hop++) {
      if (current.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(current.hostname.toLowerCase())) {
        throw new Error('Share verification redirect left the official Fizzo domain.');
      }
      response = await this.dependencies.fetchImpl(current.toString(), {
        headers: { ...DEFAULT_HEADERS },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers?.get?.('location');
      if (!location || hop === 3) return { ...item, status: response.status, verifyError: 'Share redirect could not be validated.' };
      current = new URL(location, current);
    }
    if (!response?.ok) {
      return { ...item, status: response?.status || 0, verifyError: 'HTTP ' + (response?.status || 0) };
    }
    const html = await response.text();
    if (Buffer.byteLength(html, 'utf8') > MAX_RESPONSE_BYTES) {
      return { ...item, status: response.status, verifyError: 'Share page response exceeded size limit.' };
    }
    const title = cleanTitle(
      tagAttribute(html, 'meta', 'og:title', 'content')
      || tagAttribute(html, 'meta', 'twitter:title', 'content')
      || tagText(html, 'h1', '')
      || tagText(html, 'title', '')
    );
    return {
      ...item,
      title: title || item.title,
      status: response.status,
      needsJsRendering: !title,
      verifyError: title ? null : 'Judul tidak tersedia pada HTML statis; pertahankan judul hasil indeks.'
    };
  }
}

export const FIZZO_PUBLIC_INDEX_LIMITS = Object.freeze({
  maxPages: MAX_ALLOWED_PAGES,
  defaultDelayMs: DEFAULT_DELAY_MS,
  minDelayMs: MIN_DELAY_MS,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  maxResponseBytes: MAX_RESPONSE_BYTES
});

export const FIZZO_REMAKE_METADATA = Object.freeze({
  source: 'by Arifi Razzaq',
  remake: 'Remake by Arifi Razzaq',
  visibility: 'internal-only'
});
