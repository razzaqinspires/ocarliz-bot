import { TtlCache } from './cache.js';
import { CircuitBreaker } from './circuitBreaker.js';
import { RateLimiter, retryWithBackoff } from './rateLimiter.js';

export function scoreResults(results = [], query = '') {
  const terms = String(query)
    .toLowerCase()
    .replace(/\\b(site|inurl|intitle|filetype|after|before):\\S+/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter(term => term.length > 1);

  return results.map((item, index) => {
    const title = String(item.title || '').toLowerCase();
    const snippet = String(item.snippet || '').toLowerCase();
    const url = String(item.url || '').toLowerCase();
    let score = Math.max(0, 10 - index * 0.4);
    for (const term of terms) {
      if (title.includes(term)) score += 3;
      if (snippet.includes(term)) score += 1.5;
      if (url.includes(term)) score += 1;
    }
    return { ...item, score: Number(score.toFixed(2)) };
  }).sort((a, b) => b.score - a.score);
}

export class SearchEngine {
  constructor({
    providers = [],
    cacheDir = null,
    cacheTtlMs = 15 * 60_000,
    minDelayMs = 1200,
    jitterMs = 300,
    failureThreshold = 2,
    resetTimeoutMs = 5 * 60_000
  } = {}) {
    this.providers = providers;
    this.cache = new TtlCache({ ttlMs: cacheTtlMs, diskDir: cacheDir });
    this.limiter = new RateLimiter({ minDelayMs, jitterMs });
    this.breaker = new CircuitBreaker({ failureThreshold, resetTimeoutMs });
  }

  selectProviders(provider, { includeNewsFallback = true } = {}) {
    if (provider === 'auto') return includeNewsFallback ? this.providers : this.providers.filter(item => item.name !== 'news');
    const found = this.providers.find(item => item.name === provider);
    if (!found) {
      throw new Error('Provider tidak dikenal: ' + provider + '. Gunakan auto, google, ddg, bing, atau news.');
    }
    return [found];
  }

  async search(query, options = {}) {
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) throw new Error('Query pencarian tidak boleh kosong.');

    const lang = String(options.lang || 'id');
    const region = String(options.region || 'ID');
    const limit = Math.max(1, Math.min(20, Math.trunc(Number(options.limit) || 10)));
    const page = Math.max(1, Math.min(20, Math.trunc(Number(options.page) || 1)));
    const provider = String(options.provider || 'auto').toLowerCase();
    const timeoutMs = Math.max(1500, Math.min(30_000, Number(options.timeoutMs) || 10_000));
    const useCache = options.useCache !== false;
    const includeNewsFallback = options.includeNewsFallback !== false;
    const key = JSON.stringify({ q: cleanQuery, lang, region, limit, page, provider, includeNewsFallback });
    const startedAt = Date.now();

    if (useCache) {
      const cached = this.cache.get(key);
      if (cached) return {
        ...cached,
        meta: { ...cached.meta, cacheHit: true, durationMs: Date.now() - startedAt }
      };
    }

    const attempts = [];
    let rawResults = [];
    let providerUsed = null;
    for (const item of this.selectProviders(provider, { includeNewsFallback })) {
      if (!this.breaker.canRequest(item.name)) {
        attempts.push({ provider: item.name, status: 'skipped_circuit_open' });
        continue;
      }
      try {
        await this.limiter.wait();
        const found = await retryWithBackoff(
          () => item.search(cleanQuery, {
            lang, region, limit: limit + 1, page,
            offset: (page - 1) * limit, timeoutMs
          }),
          { retries: 1, baseDelayMs: 500 }
        );
        const list = Array.isArray(found) ? found : [];
        this.breaker.recordSuccess(item.name);
        if (!list.length) {
          attempts.push({ provider: item.name, status: 'empty', count: 0 });
          continue;
        }
        rawResults = list;
        providerUsed = item.name;
        attempts.push({ provider: item.name, status: 'ok', count: list.length });
        break;
      } catch (error) {
        this.breaker.recordFailure(item.name);
        attempts.push({
          provider: item.name,
          status: 'error',
          message: String(error?.message || error).slice(0, 260)
        });
      }
    }

    const seen = new Set();
    const results = [];
    for (const entry of rawResults) {
      if (!entry?.url) continue;
      const normalized = String(entry.url).replace(/\/$/, '').toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      results.push(entry);
    }
    const ranked = scoreResults(results, cleanQuery);
    const hasNextPage = ranked.length > limit;
    const visible = ranked.slice(0, limit);
    const response = {
      query: cleanQuery,
      page,
      limit,
      results: visible,
      meta: {
        providerUsed,
        cacheHit: false,
        count: visible.length,
        hasNextPage,
        durationMs: Date.now() - startedAt,
        attempts
      }
    };

    if (useCache && visible.length) this.cache.set(key, response);
    return response;
  }

  providerStatus() {
    return this.providers.map(provider => ({
      name: provider.name,
      circuit: this.breaker.snapshot(provider.name)
    }));
  }
}
