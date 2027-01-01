import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import chokidar from 'chokidar';

const MANIFEST = 'provider.json';
const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const FEATURE_RE = /^[a-z0-9][a-z0-9._-]{1,95}$/;
const HASH_RE = /^sha256:[a-f0-9]{64}$/;
const STATES = new Set(['pending-review', 'approved', 'disabled']);

function inside(parent, target) {
  const relative = path.relative(parent, target);
  return Boolean(relative) && relative !== '..'
    && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}
function cleanError(error) {
  return String(error?.message || error || 'Unknown error').replace(/[\r\n]+/g, ' ').slice(0, 220);
}
function retryAfterMs(error) {
  const direct = Number(error?.retryAfterMs);
  if (Number.isFinite(direct) && direct > 0) return Math.min(direct, 6 * 60 * 60_000);
  const value = error?.retryAfter ?? error?.response?.headers?.get?.('retry-after') ?? error?.headers?.['retry-after'];
  if (value === undefined || value === null || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 6 * 60 * 60_000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(1000, Math.min(date - Date.now(), 6 * 60 * 60_000)) : null;
}
function classify(error) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || '').toLowerCase();
  const status = Number(error?.statusCode ?? error?.status ?? error?.response?.status ?? error?.cause?.statusCode) || 0;
  if (error?.noFallback || ['INVALID_INPUT', 'UNSUPPORTED_MEDIA'].includes(code)) {
    return { category: 'invalid_input', fallback: false, record: false };
  }
  if (error?.name === 'AbortError' || code === 'ABORT_ERR') {
    return { category: 'cancelled', fallback: false, record: false };
  }
  if (status === 429 || code.includes('RATE_LIMIT') || code.includes('QUOTA_EXCEEDED')
    || /rate.?limit|too many requests|quota exceeded|resource exhausted/.test(message)) {
    return { category: 'rate_limit', fallback: true, record: true, cooldownMs: retryAfterMs(error) || 60_000 };
  }
  if (status === 401 || code.includes('AUTH_EXPIRED') || code.includes('TOKEN_EXPIRED')
    || code.includes('INVALID_CREDENTIAL') || /token expired|credential expired|invalid api key|unauthorized/.test(message)) {
    return { category: 'auth_expired', fallback: true, record: true, cooldownMs: 30 * 60_000 };
  }
  if (status === 404 || code === 'NOT_FOUND' || code.endsWith('_NOT_FOUND')) {
    return { category: 'not_found', fallback: true, record: true, cooldownMs: 60_000 };
  }
  if (status === 403 && /key|token|credential|quota|subscription|expired/.test(message)) {
    return { category: 'auth_or_quota', fallback: true, record: true, cooldownMs: 30 * 60_000 };
  }
  if ([408, 425].includes(status) || status >= 500
    || ['PROVIDER_TIMEOUT', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH'].includes(code)
    || /timed? out|network|socket hang up|connection reset|temporarily unavailable/.test(message)) {
    return { category: 'transient', fallback: true, record: true, cooldownMs: null };
  }
  return { category: 'provider_error', fallback: true, record: true, cooldownMs: null };
}

export class FeatureProviderError extends Error {
  constructor(code, message, { feature = null, attempts = [] } = {}) {
    super(message);
    this.name = 'FeatureProviderError';
    this.code = code;
    this.feature = feature;
    this.attempts = attempts;
  }
}

export class FeatureProviderEngine {
  constructor({
    directory, databases, logger, now = () => Date.now(),
    defaultTimeoutMs = 120_000, maxTimeoutMs = 20 * 60_000,
    baseCooldownMs = 15_000, maxCooldownMs = 15 * 60_000, debounceMs = 250
  } = {}) {
    if (!directory) throw new TypeError('Provider directory is required.');
    if (!databases?.get) throw new TypeError('Provider health database is required.');
    this.directory = path.resolve(directory);
    this.health = databases.get('feature-provider-state');
    this.logger = logger || { info() {}, warn() {}, error() {} };
    this.now = now;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.maxTimeoutMs = maxTimeoutMs;
    this.baseCooldownMs = baseCooldownMs;
    this.maxCooldownMs = maxCooldownMs;
    this.debounceMs = debounceMs;
    this.providers = new Map();
    this.intake = new Map();
    this.importRevision = 0;
    this.scanQueue = Promise.resolve();
    this.reloadQueue = Promise.resolve();
    this.reloadTimer = null;
    this.watcher = null;
  }

  async #manifestFiles(directory = this.directory) {
    const result = [];
    let entries;
    try { entries = await fs.readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return result; throw error; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) result.push(...await this.#manifestFiles(full));
      else if (entry.isFile() && entry.name === MANIFEST) result.push(full);
    }
    return result;
  }

  #validateManifest(raw, manifestPath) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('provider.json must contain a JSON object.');
    const state = String(raw.state || 'pending-review').toLowerCase();
    if (!STATES.has(state)) throw new Error('Provider state is invalid.');
    if (!ID_RE.test(String(raw.id || ''))) throw new Error('Provider id is invalid.');
    if (!FEATURE_RE.test(String(raw.feature || ''))) throw new Error('Feature key is invalid.');
    if (!String(raw.name || '').trim() || String(raw.name).length > 100) throw new Error('Provider name is required (max 100 characters).');
    if (!String(raw.team || '').trim() || String(raw.team).length > 100) throw new Error('Provider team is required (max 100 characters).');
    if (!String(raw.version || '').trim() || String(raw.version).length > 40) throw new Error('Provider version is required.');
    const versionTag = String(raw.versionTag || 'v1').toLowerCase();
    if (!/^v[1-9][0-9]*$/.test(versionTag)) throw new Error('versionTag must be v1, v2, v3, ...');
    const priority = Number(raw.priority ?? 100);
    if (!Number.isFinite(priority) || priority < 0 || priority > 10_000) throw new Error('Provider priority must be between 0 and 10000.');
    const timeoutMs = Math.max(1000, Math.min(this.maxTimeoutMs, Number(raw.timeoutMs) || this.defaultTimeoutMs));
    const manifest = {
      id: String(raw.id), feature: String(raw.feature), name: String(raw.name).trim(),
      team: String(raw.team).trim(), version: String(raw.version).trim(), versionTag,
      priority, state, enabled: raw.enabled === true, timeoutMs,
      entry: raw.entry ? String(raw.entry) : null,
      integrity: raw.integrity ? String(raw.integrity).toLowerCase() : null,
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : null,
      baseUrl: raw.baseUrl ? String(raw.baseUrl) : null,
      watermarkPolicy: raw.watermarkPolicy ? String(raw.watermarkPolicy) : null,
      readmeRequired: raw.readmeRequired === true, manifestPath
    };
    if (state === 'approved' && manifest.enabled) {
      if (!manifest.entry || !manifest.entry.endsWith('.js') || path.isAbsolute(manifest.entry)) {
        throw new Error('Approved provider needs a relative .js entry.');
      }
      if (!HASH_RE.test(manifest.integrity || '')) throw new Error('Approved provider needs a SHA-256 integrity value.');
    }
    return manifest;
  }

  #describe(provider) {
    return {
      id: provider.id, feature: provider.feature, name: provider.name,
      team: provider.team, version: provider.version, versionTag: provider.versionTag
    };
  }

  #previous(manifestPath) {
    return [...this.providers.values()].find(item => item.manifestPath === manifestPath) || null;
  }

  async #load(manifest) {
    const folder = path.dirname(manifest.manifestPath);
    const entryPath = path.resolve(folder, manifest.entry);
    if (!inside(folder, entryPath)) throw new Error('Provider entry cannot escape its own folder.');
    const stat = await fs.lstat(entryPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Provider entry must be a regular file.');
    const source = await fs.readFile(entryPath);
    const digest = 'sha256:' + createHash('sha256').update(source).digest('hex');
    if (digest !== manifest.integrity) {
      const error = new Error('Provider source hash does not match provider.json.');
      error.code = 'INTEGRITY_MISMATCH';
      throw error;
    }
    const url = pathToFileURL(entryPath);
    url.searchParams.set('revision', String(++this.importRevision));
    const module = await import(url.href);
    const implementation = module.default;
    if (!implementation || typeof implementation !== 'object') throw new Error('Provider must export a default object.');
    if (implementation.id !== manifest.id || implementation.feature !== manifest.feature
      || implementation.version !== manifest.version) throw new Error('Provider export does not match provider.json.');
    if (typeof implementation.execute !== 'function') throw new Error('Provider must export execute(input, context).');
    return { ...manifest, implementation, entryPath, loadedAt: this.now() };
  }

  async #scan() {
    await fs.mkdir(this.directory, { recursive: true });
    const files = await this.#manifestFiles();
    const knownFiles = new Set(files);
    const nextProviders = new Map();
    const nextIntake = new Map();
    let rejected = 0;
    for (const file of files) {
      const previous = this.#previous(file);
      let manifest;
      try { manifest = this.#validateManifest(JSON.parse(await fs.readFile(file, 'utf8')), file); }
      catch (error) {
        rejected++;
        const id = previous?.id || path.basename(path.dirname(file));
        nextIntake.set(id, {
          id, name: previous?.name || id, team: previous?.team || 'Unknown',
          feature: previous?.feature || 'unknown', state: 'invalid-manifest', reason: cleanError(error)
        });
        if (previous && !nextProviders.has(previous.id)) nextProviders.set(previous.id, previous);
        continue;
      }

      if (manifest.state !== 'approved' || !manifest.enabled) {
        nextIntake.set(manifest.id, {
          id: manifest.id, feature: manifest.feature, name: manifest.name,
          team: manifest.team, state: manifest.state === 'approved' ? 'disabled' : manifest.state,
          sourceUrl: manifest.sourceUrl, watermarkPolicy: manifest.watermarkPolicy
        });
        continue;
      }
      if (nextProviders.has(manifest.id)) {
        rejected++;
        nextIntake.set(manifest.id, { id: manifest.id, feature: manifest.feature, name: manifest.name, team: manifest.team, state: 'duplicate-id', reason: 'Duplicate provider id.' });
        if (previous && !nextProviders.has(previous.id)) nextProviders.set(previous.id, previous);
        continue;
      }
      try { nextProviders.set(manifest.id, await this.#load(manifest)); }
      catch (error) {
        rejected++;
        nextIntake.set(manifest.id, {
          id: manifest.id, feature: manifest.feature, name: manifest.name, team: manifest.team,
          state: error.code === 'INTEGRITY_MISMATCH' ? 'integrity-mismatch' : 'rejected',
          reason: cleanError(error)
        });
        if (previous && !nextProviders.has(previous.id)) nextProviders.set(previous.id, previous);
      }
    }

    let removed = 0;
    for (const provider of this.providers.values()) {
      if (!knownFiles.has(provider.manifestPath) || !nextProviders.has(provider.id)) removed++;
    }
    this.providers = nextProviders;
    this.intake = nextIntake;
    const report = {
      loaded: this.providers.size,
      pending: [...this.intake.values()].filter(item => item.state === 'pending-review').length,
      rejected, removed
    };
    this.logger.info({ directory: this.directory, ...report }, 'Feature provider registry synchronized');
    return report;
  }

  loadAll() {
    const task = this.scanQueue.catch(() => {}).then(() => this.#scan());
    this.scanQueue = task.catch(() => {});
    return task;
  }
  reloadAll() { return this.loadAll(); }

  startWatcher() {
    if (this.watcher) return this;
    this.watcher = chokidar.watch(this.directory, {
      ignoreInitial: true, persistent: true,
      awaitWriteFinish: { stabilityThreshold: 350, pollInterval: 75 }
    });
    const schedule = file => {
      const target = String(file || '');
      if (path.basename(target) !== MANIFEST && path.extname(target).toLowerCase() !== '.js') return;
      clearTimeout(this.reloadTimer);
      this.reloadTimer = setTimeout(() => {
        this.reloadTimer = null;
        const task = this.reloadQueue.catch(() => {}).then(() => this.loadAll());
        this.reloadQueue = task.catch(error => this.logger.error({ err: error }, 'Provider reload failed'));
      }, this.debounceMs);
    };
    this.watcher.on('add', schedule);
    this.watcher.on('change', schedule);
    this.watcher.on('unlink', schedule);
    this.watcher.on('error', error => this.logger.error({ err: error }, 'Feature provider watcher error'));
    this.watcher.on('ready', () => this.logger.info({ directory: this.directory }, 'Feature provider watcher ready'));
    return this;
  }

  #health(id) {
    const value = this.health.get(id, {});
    return value && typeof value === 'object' ? value : {};
  }
  async #success(id) {
    const at = this.now();
    await this.health.update(id, previous => ({
      ...previous, status: 'healthy', failureCount: 0, cooldownUntil: 0,
      lastAttemptAt: at, lastSuccessAt: at, lastErrorCategory: null, updatedAt: at
    }), {});
  }
  async #failure(id, classification) {
    const at = this.now();
    let updated;
    await this.health.update(id, previous => {
      const failures = Math.min(20, Math.max(0, Number(previous.failureCount) || 0) + 1);
      const exponential = Math.min(this.maxCooldownMs, this.baseCooldownMs * (2 ** Math.min(failures - 1, 10)));
      updated = {
        ...previous, status: classification.category, failureCount: failures,
        cooldownUntil: at + Math.max(1000, classification.cooldownMs ?? exponential),
        lastAttemptAt: at, lastSuccessAt: Number(previous.lastSuccessAt) || 0,
        lastErrorCategory: classification.category, updatedAt: at
      };
      return updated;
    }, {});
    return updated;
  }

  async #invoke(provider, input, options) {
    if (options.signal?.aborted) {
      const error = new Error('Provider execution cancelled.');
      error.code = 'ABORT_ERR';
      throw error;
    }
    const controller = new AbortController();
    let timer;
    let onAbort;
    const execution = Promise.resolve().then(() => provider.implementation.execute(
      structuredClone(input),
      { signal: controller.signal, provider: this.#describe(provider), logger: this.logger }
    ));
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error('Provider timed out after ' + options.timeoutMs + 'ms.');
        error.code = 'PROVIDER_TIMEOUT';
        controller.abort(error);
        reject(error);
      }, options.timeoutMs);
      timer.unref?.();
    });
    const cancelled = options.signal ? new Promise((_, reject) => {
      onAbort = () => {
        const error = new Error('Provider execution cancelled.');
        error.code = 'ABORT_ERR';
        error.noFallback = true;
        controller.abort(error);
        reject(error);
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
    }) : new Promise(() => {});
    try {
      const result = await Promise.race([execution, timeout, cancelled]);
      if (result === undefined || result === null) throw new Error('Provider returned an empty result.');
      return result;
    } finally {
      clearTimeout(timer);
      if (onAbort) options.signal.removeEventListener('abort', onAbort);
    }
  }

  async execute(feature, input, options = {}) {
    const featureName = String(feature || '').trim().toLowerCase();
    if (!FEATURE_RE.test(featureName)) throw new TypeError('Invalid feature key.');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Provider input must be an object.');
    if (options.providerId && options.versionTag) throw new FeatureProviderError('INVALID_PROVIDER_SELECTOR', 'Choose --v2 or --provider, not both.', { feature: featureName });

    const all = [...this.providers.values()]
      .filter(provider => provider.feature === featureName)
      .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
    let selected = all;
    if (options.providerId) selected = all.filter(provider => provider.id === String(options.providerId));
    else if (options.versionTag) selected = all.filter(provider => provider.versionTag === String(options.versionTag).toLowerCase());
    if (!selected.length) {
      const code = options.providerId ? 'PROVIDER_NOT_FOUND'
        : options.versionTag ? 'PROVIDER_VERSION_NOT_FOUND' : 'NO_PROVIDER_REGISTERED';
      const message = options.providerId
        ? 'Provider ' + options.providerId + ' is not active for ' + featureName + '.'
        : options.versionTag
          ? 'Version ' + options.versionTag + ' is not registered for ' + featureName + '.'
          : 'No approved provider is registered for ' + featureName + '.';
      throw new FeatureProviderError(code, message, { feature: featureName });
    }

    const attempts = [];
    for (const provider of selected) {
      const state = this.#health(provider.id);
      const cooldownUntil = Number(state.cooldownUntil) || 0;
      if (cooldownUntil > this.now()) {
        attempts.push({ providerId: provider.id, status: 'cooldown', category: state.lastErrorCategory || state.status, cooldownUntil });
        continue;
      }
      const timeoutMs = Math.max(1000, Math.min(this.maxTimeoutMs, Number(options.timeoutMs) || provider.timeoutMs || this.defaultTimeoutMs));
      try {
        const result = await this.#invoke(provider, input, { signal: options.signal, timeoutMs });
        if (typeof options.validateResult === 'function') await options.validateResult(result, this.#describe(provider));
        await this.#success(provider.id);
        attempts.push({ providerId: provider.id, status: 'success' });
        this.logger.info({ feature: featureName, providerId: provider.id, attempts: attempts.length }, 'Feature provider succeeded');
        return { result, provider: this.#describe(provider), attempts };
      } catch (error) {
        if (options.signal?.aborted) throw new FeatureProviderError('EXECUTION_CANCELLED', 'Provider execution cancelled.', { feature: featureName, attempts });
        const state = classify(error);
        let failure = null;
        if (state.record) failure = await this.#failure(provider.id, state);
        attempts.push({ providerId: provider.id, status: 'failed', category: state.category, cooldownUntil: failure?.cooldownUntil || 0 });
        this.logger.warn({
          feature: featureName, providerId: provider.id, category: state.category,
          cooldownUntil: failure?.cooldownUntil || 0, error: cleanError(error)
        }, 'Provider failed; checking fallback');
        if (!state.fallback) {
          throw new FeatureProviderError('PROVIDER_REJECTED_INPUT',
            'Provider rejected the request: ' + cleanError(error), { feature: featureName, attempts });
        }
      }
    }
    const onlyCooling = attempts.length > 0 && attempts.every(item => item.status === 'cooldown');
    throw new FeatureProviderError('PROVIDERS_UNAVAILABLE',
      onlyCooling
        ? 'All providers for ' + featureName + ' are cooling down. Check .providers status.'
        : 'All providers for ' + featureName + ' failed or are cooling down. Check .providers status.',
      { feature: featureName, attempts });
  }

  async getStatus() {
    const active = [...this.providers.values()]
      .sort((a, b) => a.feature.localeCompare(b.feature) || a.priority - b.priority)
      .map(provider => {
        const health = this.#health(provider.id);
        const intake = this.intake.get(provider.id);
        return {
          ...this.#describe(provider), priority: provider.priority,
          state: Number(health.cooldownUntil) > this.now() ? 'cooldown' : 'active',
          staleValidatedCode: ['integrity-mismatch', 'invalid-manifest', 'rejected'].includes(intake?.state),
          failureCount: Number(health.failureCount) || 0,
          cooldownUntil: Number(health.cooldownUntil) || 0,
          lastSuccessAt: Number(health.lastSuccessAt) || 0,
          lastErrorCategory: health.lastErrorCategory || null
        };
      });
    return {
      watching: Boolean(this.watcher),
      active,
      intake: [...this.intake.values()].sort((a, b) => String(a.feature).localeCompare(String(b.feature)) || String(a.id).localeCompare(String(b.id)))
    };
  }

  async resetHealth(providerId) {
    const id = String(providerId || '');
    if (!this.providers.has(id)) return false;
    await this.health.delete(id);
    return true;
  }

  async close() {
    clearTimeout(this.reloadTimer);
    this.reloadTimer = null;
    const watcher = this.watcher;
    this.watcher = null;
    await watcher?.close();
    await this.reloadQueue.catch(() => {});
    await this.scanQueue.catch(() => {});
  }
}
