import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { safeText } from '../utils/text.js';

const execFileAsyncDefault = promisify(execFile);
const DEFAULT_SETTINGS = Object.freeze({
  autoStartOnFallback: false,
  autoInstallOnFallback: false,
  updatedAt: 0
});
const INSTALL_TIMEOUT_MS = 5 * 60 * 1000;
const STARTUP_TIMEOUT_MS = 12 * 1000;

function isTermuxEnvironment(platform, env) {
  const prefix = String(env?.PREFIX || '');
  return platform === 'android'
    || (platform === 'linux' && (
      prefix.includes('/com.termux/files/usr')
      || Boolean(env?.TERMUX_VERSION)
    ));
}

function validModelName(value) {
  return typeof value === 'string'
    && value.length <= 120
    && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value);
}

export class OllamaRuntimeManager {
  constructor({ config, databases, logger, dependencies = {} }) {
    this.config = config;
    this.db = databases.get('ai-provider-state');
    this.logger = logger;
    this.fetchImpl = dependencies.fetchImpl || globalThis.fetch;
    this.execFileAsync = dependencies.execFileAsync || execFileAsyncDefault;
    this.spawnImpl = dependencies.spawnImpl || spawn;
    this.platform = dependencies.platform || process.platform;
    this.arch = dependencies.arch || process.arch;
    this.env = dependencies.env || process.env;
    this.sleep = dependencies.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
    this.now = dependencies.now || Date.now;
    this.startupTimeoutMs = Math.max(1, Number(dependencies.startupTimeoutMs) || STARTUP_TIMEOUT_MS);
    this.startPromise = null;
    this.installPromise = null;
    this.startedChild = null;
  }

  get isTermux() {
    return isTermuxEnvironment(this.platform, this.env);
  }

  #settings() {
    return { ...DEFAULT_SETTINGS, ...(this.db.get('ollama-runtime-settings', DEFAULT_SETTINGS) || {}) };
  }

  async setRecovery(enabled) {
    const settings = {
      ...this.#settings(),
      autoStartOnFallback: Boolean(enabled),
      autoInstallOnFallback: Boolean(enabled),
      updatedAt: Date.now()
    };
    await this.db.set('ollama-runtime-settings', settings);
    return settings;
  }

  async getSettings() {
    return { ...this.#settings() };
  }

  async #probe() {
    try {
      const response = await this.fetchImpl(this.config.ai.baseUrl + '/api/tags', {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(1800)
      });
      if (!response.ok) return { reachable: false, statusCode: response.status, models: [], error: 'HTTP ' + response.status };
      const payload = await response.json().catch(() => ({}));
      const models = Array.isArray(payload.models)
        ? payload.models.map(item => String(item?.name || '').trim()).filter(Boolean)
        : [];
      return {
        reachable: true,
        statusCode: response.status,
        models,
        modelInstalled: models.includes(this.config.ai.model)
      };
    } catch (error) {
      return { reachable: false, statusCode: null, models: [], error: safeText(error.message, 160) };
    }
  }

  async #detectInstalled() {
    try {
      const result = await this.execFileAsync('ollama', ['--version'], {
        timeout: 5000,
        maxBuffer: 16384,
        windowsHide: true,
        env: this.env
      });
      const version = safeText((result.stdout || result.stderr || '').trim(), 100);
      return { installed: true, version: version || 'installed' };
    } catch {
      return { installed: false, version: null };
    }
  }

  async getStatus() {
    const [probe, binary, settings] = await Promise.all([
      this.#probe(),
      this.#detectInstalled(),
      Promise.resolve(this.#settings())
    ]);
    return {
      platform: this.isTermux ? 'termux' : this.platform,
      architecture: this.arch,
      termuxSupportedByOfficialInstaller: false,
      installed: binary.installed,
      version: binary.version,
      running: probe.reachable,
      baseUrl: this.config.ai.baseUrl,
      model: this.config.ai.model,
      modelInstalled: probe.modelInstalled === true,
      models: probe.models,
      autoStartOnFallback: settings.autoStartOnFallback === true,
      autoInstallOnFallback: settings.autoInstallOnFallback === true,
      lastProbeStatus: probe.statusCode,
      error: probe.error || null
    };
  }

  async #runInstallerCommand(command, args) {
    try {
      await this.execFileAsync(command, args, {
        timeout: INSTALL_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env: this.env
      });
    } catch (error) {
      const reason = safeText(error?.stderr || error?.message || 'package manager failed', 200);
      throw new Error('Pemasangan Ollama gagal pada perintah ' + command + ' (' + reason + ').');
    }
  }

  async #install() {
    if (!this.isTermux) {
      throw new Error('Auto-install belum tersedia pada platform ' + this.platform + '/' + this.arch + '. Pada Linux gunakan installer resmi Ollama; Termux memakai paket TUR dan jalur khusus.');
    }
    if (this.installPromise) return this.installPromise;
    this.installPromise = (async () => {
      this.logger?.info?.({ component: 'ollama-runtime', platform: 'termux' }, 'Installing Ollama from Termux User Repository');
      await this.#runInstallerCommand('pkg', ['install', '-y', 'tur-repo']);
      await this.#runInstallerCommand('pkg', ['install', '-y', 'ollama']);
      const binary = await this.#detectInstalled();
      if (!binary.installed) throw new Error('Paket selesai dipasang tetapi executable ollama belum tersedia di PATH.');
      this.logger?.info?.({ component: 'ollama-runtime', version: binary.version }, 'Ollama package installed');
      return binary;
    })().finally(() => { this.installPromise = null; });
    return this.installPromise;
  }

  async #waitUntilReady(timeoutMs = this.startupTimeoutMs) {
    const deadline = this.now() + timeoutMs;
    let last = null;
    while (this.now() < deadline) {
      last = await this.#probe();
      if (last.reachable) return last;
      await this.sleep(400);
    }
    throw new Error('Ollama daemon tidak merespons di ' + this.config.ai.baseUrl + ' setelah start. ' + (last?.error || 'startup timeout'));
  }

  async #start() {
    const existing = await this.#probe();
    if (existing.reachable) return existing;
    if (this.startedChild && !this.startedChild.killed) {
      return this.#waitUntilReady();
    }
    const url = new URL(this.config.ai.baseUrl);
    const child = this.spawnImpl('ollama', ['serve'], {
      shell: false,
      detached: this.platform !== 'win32',
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...this.env,
        OLLAMA_HOST: url.host
      }
    });
    this.startedChild = child;
    child?.once?.('error', error => {
      if (this.startedChild === child) this.startedChild = null;
      this.logger?.warn?.({ component: 'ollama-runtime', err: error }, 'Background Ollama process could not start');
    });
    const clearChild = () => {
      if (this.startedChild === child) this.startedChild = null;
    };
    child?.once?.('exit', clearChild);
    child?.once?.('close', clearChild);
    child?.unref?.();
    this.logger?.info?.({ component: 'ollama-runtime', host: url.host }, 'Ollama serve launched in background');
    return this.#waitUntilReady();
  }

  async ensureAvailable({ forceAutoInstall = false, forceStart = false } = {}) {
    if (this.startPromise) return this.startPromise;
    this.startPromise = (async () => {
      try {
        const current = await this.#probe();
        if (current.reachable) return { ready: true, started: false, installed: true, ...current };
        const settings = this.#settings();
        const mayInstall = forceAutoInstall || settings.autoInstallOnFallback === true;
        const mayStart = forceStart || settings.autoStartOnFallback === true;
        let binary = await this.#detectInstalled();
        if (!binary.installed) {
          if (!mayInstall) {
            return {
              ready: false,
              installed: false,
              started: false,
              reason: 'Ollama belum terpasang. Jalankan .flow ai bootstrap dari chat owner untuk instalasi otomatis.'
            };
          }
          try {
            binary = await this.#install();
          } catch (error) {
            return {
              ready: false,
              installed: false,
              started: false,
              reason: safeText(error.message || 'Pemasangan Ollama gagal.', 260)
            };
          }
        }
        if (!mayStart && !forceStart) {
          return { ready: false, installed: true, started: false, version: binary.version, reason: 'Ollama terpasang tetapi auto-start belum diaktifkan.' };
        }
        try {
          const probe = await this.#start();
          return { ready: true, installed: true, started: true, version: binary.version, ...probe };
        } catch (error) {
          return {
            ready: false,
            installed: true,
            started: false,
            version: binary.version,
            reason: safeText(error.message || 'Ollama daemon gagal dimulai.', 260)
          };
        }
      } catch (error) {
        return { ready: false, installed: false, started: false, reason: safeText(error.message || 'Ollama runtime gagal diperiksa.', 260) };
      }
    })().finally(() => { this.startPromise = null; });
    return this.startPromise;
  }

  async bootstrap() {
    const result = await this.ensureAvailable({ forceAutoInstall: true, forceStart: true });
    if (result.ready) await this.setRecovery(true);
    return result;
  }

  async pullModel(modelValue) {
    const model = String(modelValue || '').trim();
    if (!validModelName(model)) throw new Error('Nama model tidak valid.');
    const ready = await this.ensureAvailable();
    if (!ready.ready) throw new Error(ready.reason);
    try {
      const result = await this.execFileAsync('ollama', ['pull', model], {
        timeout: 30 * 60 * 1000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        env: this.env
      });
      return { model, output: safeText(result.stdout || '', 800).trim() };
    } catch (error) {
      throw new Error('Download model ' + model + ' gagal: ' + safeText(error?.stderr || error?.message || 'unknown error', 200));
    }
  }
}
