import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, chmod, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

const execFileAsync = promisify(execFile);
const QUICK_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i;

export function isLoopbackUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === 'localhost' || hostname.endsWith('.localhost')
      || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

export function extractQuickTunnelUrl(value) {
  return String(value || '').match(QUICK_URL)?.[0] || null;
}

async function executable(binary) {
  try {
    await execFileAsync(binary, ['--version'], { timeout: 10_000, maxBuffer: 1024 * 1024 });
    return binary;
  } catch {
    return null;
  }
}

function releaseAsset() {
  const key = process.platform + '-' + process.arch;
  const assets = {
    'linux-x64': 'cloudflared-linux-amd64',
    'linux-arm64': 'cloudflared-linux-arm64',
    'linux-arm': 'cloudflared-linux-arm',
    'win32-x64': 'cloudflared-windows-amd64.exe'
  };
  return assets[key] || null;
}

export class CloudflareTunnelService {
  constructor(app) {
    this.app = app;
    this.mode = app.config.cloudflareTunnelMode;
    this.enabled = this.mode === 'true'
      || (this.mode === 'auto' && isLoopbackUrl(app.config.publicBaseUrl) && !app.config.deployment.isVercel);
    if (this.enabled) app.publicBaseUrl = '';
    this.accessToken = null;
    this.accessPrefix = '/access/' + this.accessToken;
    this.child = null;
    this.retryTimer = null;
    this.connectionTimer = null;
    this.retryAttempt = 0;
    this.closed = false;
    this.isReady = false;
    this.state = this.enabled ? 'starting' : 'disabled';
    this.publicUrl = null;
  }

  async start() {
    if (!this.enabled) {
      this.app.logger.info({ mode: this.mode }, 'Cloudflare Quick Tunnel disabled or not required');
      return;
    }
    await this.#loadAccessToken();
    this.app.logger.info({ mode: this.mode }, 'Cloudflare Quick Tunnel background startup scheduled');
    void this.#connect();
  }

  async #loadAccessToken() {
    const tokenPath = path.join(this.app.config.dataDir, '.dashboard-access-token');
    await mkdir(this.app.config.dataDir, { recursive: true });
    try {
      const existing = (await readFile(tokenPath, 'utf8')).trim();
      if (/^[a-f0-9]{48}$/.test(existing)) {
        this.accessToken = existing;
        this.accessPrefix = '/access/' + existing;
        return;
      }
      this.app.logger.warn('Dashboard access token file is invalid; replacing it with a valid private token');
      await unlink(tokenPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const token = randomBytes(24).toString('hex');
    await writeFile(tokenPath, token + '\n', { mode: 0o600, flag: 'wx' }).catch(async error => {
      if (error.code !== 'EEXIST') throw error;
      const raced = (await readFile(tokenPath, 'utf8')).trim();
      if (!/^[a-f0-9]{48}$/.test(raced)) throw new Error('Dashboard access token file could not be safely initialized.');
      this.accessToken = raced;
      this.accessPrefix = '/access/' + raced;
    });
    this.accessToken ||= token;
    this.accessPrefix = '/access/' + this.accessToken;
  }

  async #ensureBinary() {
    const configured = this.app.config.cloudflaredPath;
    if (configured) {
      const resolved = await executable(configured);
      if (resolved) return resolved;
      this.app.logger.warn('Configured CLOUDFLARED_PATH is not executable; checking system PATH');
    }

    const existing = await executable('cloudflared');
    if (existing) return existing;

    const isTermux = process.platform === 'android'
      || Boolean(process.env.PREFIX && process.env.PREFIX.includes('/com.termux'))
      || Boolean(process.env.TERMUX_VERSION);
    if (isTermux) {
      this.app.logger.info('cloudflared not found; attempting installation from the Termux package repository');
      await execFileAsync('pkg', ['install', '-y', 'cloudflared'], {
        timeout: 300_000,
        maxBuffer: 8 * 1024 * 1024
      });
      const installed = await executable('cloudflared');
      if (installed) return installed;
      throw new Error('Termux package installation completed but cloudflared is still unavailable in PATH.');
    }

    const asset = releaseAsset();
    if (!asset) throw new Error('No automatic cloudflared installer for ' + process.platform + '/' + process.arch + '. Set CLOUDFLARED_PATH.');
    const destinationDir = path.join(this.app.config.dataDir, 'bin');
    const destination = path.join(destinationDir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
    await mkdir(destinationDir, { recursive: true });
    const cached = await executable(destination);
    if (cached) return cached;

    this.app.logger.info({ asset }, 'Resolving cloudflared release metadata from Cloudflare');
    const releaseResponse = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest', {
      headers: { accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(30_000)
    });
    if (!releaseResponse.ok) throw new Error('Cloudflare release metadata request failed with HTTP ' + releaseResponse.status);
    const release = await releaseResponse.json();
    const releaseAsset = release.assets?.find(item => item.name === asset && item.digest?.startsWith('sha256:'));
    if (!releaseAsset?.browser_download_url) throw new Error('Official Cloudflare release has no verified asset for ' + asset);

    this.app.logger.info({ asset, version: release.tag_name }, 'Downloading cloudflared from official Cloudflare release');
    const response = await fetch(releaseAsset.browser_download_url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(120_000)
    });
    if (!response.ok) throw new Error('cloudflared download failed with HTTP ' + response.status);
    const binary = Buffer.from(await response.arrayBuffer());
    if (binary.length < 1024 * 1024) throw new Error('Downloaded cloudflared file is unexpectedly small.');
    const expectedDigest = releaseAsset.digest.slice('sha256:'.length).toLowerCase();
    const actualDigest = createHash('sha256').update(binary).digest('hex');
    if (actualDigest !== expectedDigest) throw new Error('cloudflared SHA-256 verification failed; binary was not installed.');
    await writeFile(destination, binary, { mode: 0o700 });
    await chmod(destination, 0o700);
    const installed = await executable(destination);
    if (!installed) throw new Error('Downloaded cloudflared binary failed its --version check.');
    return installed;
  }

  async #connect() {
    if (this.closed || !this.enabled || this.child) return;
    this.state = 'checking';
    try {
      const binary = await this.#ensureBinary();
      if (this.closed) return;
      const origin = 'http://127.0.0.1:' + this.app.config.port;
      this.state = 'connecting';
      const child = spawn(binary, ['tunnel', '--no-autoupdate', '--url', origin], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
      this.child = child;
      this.connectionTimer = setTimeout(() => {
        if (!this.isReady && this.child === child) {
          this.app.logger.warn('Cloudflare Quick Tunnel did not publish a URL within 60 seconds');
          child.kill('SIGTERM');
        }
      }, 60_000);
      this.connectionTimer.unref?.();
      let output = '';
      let finished = false;

      const consume = chunk => {
        output = (output + chunk.toString()).slice(-16_384);
        const url = extractQuickTunnelUrl(output);
        if (url) this.#publish(url);
      };
      child.stdout?.on('data', consume);
      child.stderr?.on('data', consume);

      const finish = reason => {
        if (finished) return;
        finished = true;
        if (this.child === child) this.child = null;
        this.#clearPublicUrl();
        if (!this.closed) {
          this.app.logger.warn({ reason: reason?.message || reason || 'process exited' }, 'Cloudflare Quick Tunnel stopped');
          this.#scheduleRetry();
        }
      };
      child.once('error', error => finish(error));
      child.once('close', (code, signal) => finish('exit code ' + code + (signal ? ', signal ' + signal : '')));
    } catch (error) {
      this.state = 'retrying';
      this.app.logger.warn({ err: error }, 'Cloudflare Quick Tunnel could not start');
      this.#scheduleRetry();
    }
  }

  #publish(url) {
    if (this.isReady && this.publicUrl === url) return;
    if (this.connectionTimer) clearTimeout(this.connectionTimer);
    this.connectionTimer = null;
    this.publicUrl = url;
    this.isReady = true;
    this.state = 'online';
    this.retryAttempt = 0;
    this.app.publicBaseUrl = url + this.accessPrefix;
    this.app.logger.info({ tunnelUrl: url, accessGate: 'enabled' }, 'Cloudflare Quick Tunnel is ready');
  }

  #clearPublicUrl() {
    if (this.connectionTimer) clearTimeout(this.connectionTimer);
    this.connectionTimer = null;
    this.isReady = false;
    this.publicUrl = null;
    this.state = this.closed ? 'stopped' : 'retrying';
    this.app.publicBaseUrl = this.enabled ? '' : this.app.config.publicBaseUrl;
  }

  #scheduleRetry() {
    if (this.closed || this.retryTimer) return;
    const delay = Math.min(60_000, 5_000 * (2 ** Math.min(this.retryAttempt, 4)));
    this.retryAttempt++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.#connect();
    }, delay);
    this.retryTimer.unref?.();
  }

  async close() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.connectionTimer) clearTimeout(this.connectionTimer);
    this.retryTimer = null;
    this.connectionTimer = null;
    const child = this.child;
    this.#clearPublicUrl();
    if (!child) return;
    await new Promise(resolve => {
      const timeout = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 2_500);
      child.once('close', () => {
        clearTimeout(timeout);
        resolve();
      });
      child.kill('SIGTERM');
    });
  }
}
