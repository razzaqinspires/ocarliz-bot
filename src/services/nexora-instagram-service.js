import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BRIDGE_PATH = path.join(PROJECT_ROOT, 'python', 'nexora_bridge.py');
const SESSION_PATH = path.join(PROJECT_ROOT, 'data', 'nexora', 'auth_ig', 'instagrapi-settings.json');
const RESULT_PREFIX = 'NEXORA_RESULT:';

export function normalizeNexoraHashtags(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 20) {
    throw new TypeError('Masukkan 1–20 hashtag.');
  }
  const result = [];
  for (const raw of values) {
    const value = String(raw ?? '').trim().replace(/^#+/, '');
    if (!/^[\p{L}\p{N}_]{1,100}$/u.test(value)) {
      throw new TypeError('Format hashtag tidak valid: ' + String(raw).slice(0, 40));
    }
    if (!result.some(item => item.toLowerCase() === value.toLowerCase())) result.push(value);
  }
  return result;
}

function parseResult(stdout) {
  const line = String(stdout).split(/\r?\n/).reverse().find(value => value.startsWith(RESULT_PREFIX));
  if (!line) return null;
  try { return JSON.parse(line.slice(RESULT_PREFIX.length)); }
  catch { return null; }
}

function cleanOutput(value, max = 6000) {
  return String(value || '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .slice(-max);
}

export class NexoraInstagramService {
  constructor({ config, logger, pythonBin = process.env.PYTHON_BIN || process.env.PYTHON || (fs.existsSync(path.join(PROJECT_ROOT, '.venv-nexora', 'bin', 'python')) ? path.join(PROJECT_ROOT, '.venv-nexora', 'bin', 'python') : 'python') }) {
    this.config = config;
    this.logger = logger;
    this.pythonBin = pythonBin;
    this.child = null;
  }

  get sessionPath() { return SESSION_PATH; }

  async run(args, { timeoutMs = 90000, maxOutput = 6000 } = {}) {
    if (!Array.isArray(args) || args.some(value => typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value))) {
      throw new TypeError('Invalid NEXORA command arguments.');
    }
    if (this.child) throw new Error('NEXORA is processing another request. Wait for it to finish.');
    if (!fs.existsSync(BRIDGE_PATH)) throw new Error('NEXORA bridge file is missing: ' + BRIDGE_PATH);

    return new Promise(resolve => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      const child = spawn(this.pythonBin, [BRIDGE_PATH, ...args], {
        cwd: PROJECT_ROOT,
        shell: false,
        windowsHide: true,
        env: { ...process.env, PYTHONUNBUFFERED: '1', NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe']
      });
      this.child = child;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        const output = cleanOutput(stdout, maxOutput);
        resolve({ ...result, stdout: output, stderr: cleanOutput(stderr, maxOutput), data: parseResult(output) });
      };
      const timer = setTimeout(() => {
        try { child.kill('SIGTERM'); } catch {}
        finish({ ok: false, code: null, timedOut: true, error: 'NEXORA operation timed out.' });
      }, timeoutMs);
      timer.unref?.();
      child.stdout.on('data', chunk => { stdout = (stdout + chunk.toString()).slice(-maxOutput); });
      child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-maxOutput); });
      child.once('error', error => finish({ ok: false, code: 127, timedOut: false, error: error.message }));
      child.once('close', (code, signal) => finish({
        ok: code === 0,
        code: Number.isInteger(code) ? code : 1,
        signal: signal || null,
        timedOut: false
      }));
    });
  }

  async status() {
    const result = await this.run(['status'], { timeoutMs: 15000 });
    return {
      enabled: true,
      ready: Boolean(result.ok && result.data?.ok),
      root: this.sessionPath,
      session: result.data?.session || 'unavailable',
      sessionBytes: result.data?.sessionBytes ?? null,
      permissions: result.data?.permissions ?? null,
      error: result.data?.error || result.error || (result.ok ? '' : 'Python bridge status failed.'),
    };
  }

  async doctor() {
    const result = await this.run(['doctor'], { timeoutMs: 15000 });
    return { ...result.data, ok: Boolean(result.ok && result.data?.ok), stderr: result.stderr };
  }

  loginInstructions() {
    return {
      path: this.sessionPath,
      note: 'Copy the instagrapi settings file from the NEXORA device to this exact path. Do not paste its contents into WhatsApp or commit it to GitHub.'
    };
  }

  async searchHashtagReels(values, { limit = 8, delayMs = 5000 } = {}) {
    const hashtags = normalizeNexoraHashtags(values);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new TypeError('Limit must be between 1 and 50.');
    if (!Number.isInteger(delayMs) || delayMs < 1000 || delayMs > 60000) throw new TypeError('Delay must be between 1000 and 60000 ms.');
    const result = await this.run([
      'search-hashtag-reels',
      '--hashtags', ...hashtags.map(value => '#' + value),
      '--limit', String(limit),
      '--delay-ms', String(delayMs)
    ], { timeoutMs: Math.max(90000, hashtags.length * delayMs + 60000), maxOutput: 24000 });
    if (!result.ok || !result.data) {
      throw new Error(result.data?.error || result.error || result.stderr || 'NEXORA Instagram search failed.');
    }
    return result.data;
  }

  close() {
    if (this.child) {
      try { this.child.kill('SIGTERM'); } catch {}
      this.child = null;
    }
  }
}
