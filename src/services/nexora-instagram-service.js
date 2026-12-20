import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_ENGINE_ROOT = path.join(PROJECT_ROOT, 'data', 'nexora', 'engine');
const CLI_PATH = path.join('src', 'cli.js');
const PYTHON_CLI = path.join('python', 'nexora_instagram_auth', 'cli.py');
const PYTHON_ENV = path.join('.venv-nexora', 'bin', 'python');
const RESULT_PREFIX = 'NEXORA_RESULT:';
const ALLOWED_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);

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

export function normalizeNexoraInstagramUrl(value, { reelOnly = false } = {}) {
  let url;
  try { url = new URL(String(value ?? '').trim()); }
  catch { throw new TypeError('Masukkan URL Instagram yang valid.'); }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())
    || url.username || url.password || url.port) {
    throw new TypeError('URL harus memakai HTTPS dan domain Instagram resmi.');
  }
  const pathMatch = url.pathname.match(/^\/(reel|p|tv)\/([A-Za-z0-9_-]{1,64})\/?$/i);
  if (!pathMatch || (reelOnly && pathMatch[1].toLowerCase() !== 'reel')) {
    throw new TypeError(reelOnly ? 'URL harus berupa Instagram Reel.' : 'URL publikasi Instagram tidak dikenali.');
  }
  return `https://www.instagram.com/${pathMatch[1].toLowerCase()}/${pathMatch[2]}/`;
}

function cleanOutput(value, max = 24000) {
  return String(value || '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .slice(-max)
    .trim();
}

function outputOf(result) {
  return [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
}

export function buildNexoraCliArgs(action, values = []) {
  switch (action) {
    case 'search': {
      const queryValues = [...values];
      let type = 'all';
      const typeIndex = queryValues.indexOf('--type');
      if (typeIndex >= 0) {
        type = String(queryValues[typeIndex + 1] || '').toLowerCase();
        if (!['all', 'reel', 'post', 'profile'].includes(type) || queryValues.indexOf('--type', typeIndex + 1) >= 0) {
          throw new TypeError('Tipe pencarian harus all, reel, post, atau profile.');
        }
        queryValues.splice(typeIndex, 2);
      }
      const query = queryValues.join(' ').trim();
      if (!query || query.length > 240 || [...query].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
        throw new TypeError('Masukkan kata kunci pencarian (maksimal 240 karakter).');
      }
      return ['search', query, '--type', type];
    }
    case 'download':
      if (values.length !== 1) throw new TypeError('Gunakan: download <instagram-reel-url>.');
      return ['download', normalizeNexoraInstagramUrl(values[0], { reelOnly: true }), '--no-upload'];
    case 'pipeline':
      if (values.length !== 1) throw new TypeError('Gunakan: pipeline <instagram-reel-url>.');
      return ['pipeline', normalizeNexoraInstagramUrl(values[0], { reelOnly: true })];
    case 'permission-status': return ['permission', 'status'];
    case 'permission-enable': return ['permission', 'enable'];
    case 'permission-disable': return ['permission', 'disable'];
    case 'queue-status': return ['queue'];
    case 'autopilot-status': return ['autopilot', '--status'];
    case 'autopilot-start': return ['autopilot', '--dry-run'];
    case 'autopilot-once': return ['autopilot', '--dry-run', '--once'];
    default: throw new TypeError('NEXORA action is not allowlisted: ' + action);
  }
}

function extractStructuredOutput(stdout) {
  const line = String(stdout || '').split(/\r?\n/).reverse().find(item => item.startsWith(RESULT_PREFIX));
  if (!line) return null;
  try { return JSON.parse(line.slice(RESULT_PREFIX.length)); }
  catch { return null; }
}

export function buildNexoraPythonArgs(action, values = []) {
  if (action === 'search-users') {
    const query = values.join(' ').trim();
    if (!query || query.length > 120 || [...query].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
      throw new TypeError('Masukkan kata kunci pencarian akun (maksimal 120 karakter).');
    }
    return ['search-users', '--query', query, '--limit', '10'];
  }
  throw new TypeError('NEXORA Python action is not allowlisted: ' + action);
}

export function formatNexoraPythonOutput(stdout, stderr = '') {
  const payload = extractStructuredOutput(stdout);
  if (payload) return JSON.stringify(payload, null, 2).slice(-12000);
  return cleanOutput([stdout, stderr].filter(Boolean).join('\n'), 12000) || 'NEXORA tidak mengembalikan hasil.';
}

export class NexoraInstagramService {
  constructor({ config, logger, engineRoot = process.env.NEXORA_ENGINE_ROOT || config?.nexoraInstagram?.root || DEFAULT_ENGINE_ROOT, spawnImpl = spawn } = {}) {
    this.config = config || {};
    this.logger = logger || { info() {}, warn() {}, error() {} };
    this.engineRoot = path.resolve(engineRoot);
    this.pythonBin = process.env.NEXORA_PYTHON || path.join(this.engineRoot, PYTHON_ENV);
    this.spawnImpl = spawnImpl;
    this.commandChild = null;
    this.autopilotChild = null;
    this.autopilotLogTail = '';
  }

  get sessionPath() {
    return path.join(this.engineRoot, 'auth_ig', 'instagrapi-settings.json');
  }

  get isAutopilotRunning() {
    return Boolean(this.autopilotChild && this.autopilotChild.exitCode === null && this.autopilotChild.signalCode === null);
  }

  assertEngineReady() {
    if (this.config?.nexoraInstagram?.enabled === false) {
      throw new Error('Integrasi NEXORA dinonaktifkan pada konfigurasi OCarliz. Aktifkan nexoraInstagram.enabled dan restart bot.');
    }
    const required = [path.join(this.engineRoot, 'package.json'), path.join(this.engineRoot, CLI_PATH), path.join(this.engineRoot, PYTHON_CLI)];
    const missing = required.filter(file => !fs.existsSync(file));
    if (missing.length) {
      throw new Error('NEXORA engine belum terpasang. Jalankan: bash scripts/setup-nexora-engine.sh');
    }
  }

  async runProcess(command, args, { timeoutMs = 90000, maxOutput = 24000, python = false } = {}) {
    this.assertEngineReady();
    if (this.commandChild) throw new Error('NEXORA sedang menjalankan perintah lain. Tunggu hingga selesai.');
    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      let timer;
      let child;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.commandChild === child) this.commandChild = null;
        resolve({
          ...result,
          stdout: cleanOutput(stdout, maxOutput),
          stderr: cleanOutput(stderr, maxOutput)
        });
      };
      try {
        child = this.spawnImpl(command, args, {
          cwd: this.engineRoot,
          shell: false,
          windowsHide: true,
          env: {
            ...process.env,
            NEXORA_PYTHON: this.pythonBin,
            PYTHONUNBUFFERED: '1',
            PYTHONPATH: path.join(this.engineRoot, 'python'),
            PYTHONNOUSERSITE: '1',
            NO_COLOR: '1'
          },
          stdio: ['ignore', 'pipe', 'pipe']
        });
      } catch (error) {
        reject(error);
        return;
      }
      this.commandChild = child;
      timer = setTimeout(() => {
        try { child.kill('SIGTERM'); } catch {}
        finish({ code: null, timedOut: true, error: 'NEXORA operation timed out.' });
      }, timeoutMs);
      timer.unref?.();
      child.stdout?.on('data', chunk => { stdout = (stdout + chunk.toString()).slice(-maxOutput); });
      child.stderr?.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-maxOutput); });
      child.once('error', error => finish({ code: 127, timedOut: false, error: error.message }));
      child.once('close', (code, signal) => finish({
        code: Number.isInteger(code) ? code : 1,
        signal: signal || null,
        timedOut: false
      }));
    });
  }

  async runCli(args, options = {}) {
    const result = await this.runProcess(process.execPath, [CLI_PATH, ...args], options);
    const text = outputOf(result);
    if (result.code !== 0) {
      throw new Error(cleanOutput(text || result.error || 'Perintah NEXORA gagal.', 1600));
    }
    return text || 'Perintah NEXORA selesai tanpa keluaran.';
  }

  async runPython(args, options = {}) {
    const result = await this.runProcess(this.pythonBin, ['-u', '-m', 'nexora_instagram_auth.cli', ...args], { ...options, python: true });
    const text = formatNexoraPythonOutput(result.stdout, result.stderr);
    if (result.code !== 0) throw new Error(cleanOutput(text || 'Operasi Python NEXORA gagal.', 1600));
    return text;
  }

  async status() {
    return this.runCli(['auth', 'status', '--local'], { timeoutMs: 30000 });
  }

  async doctor() {
    return this.runCli(['doctor'], { timeoutMs: 45000 });
  }

  loginInstructions() {
    return {
      path: this.sessionPath,
      note: 'Session harus berada di folder engine ini. Setup script menyalin session lama secara aman bila tersedia. Login/password tetap dilakukan dari terminal, bukan WhatsApp.'
    };
  }

  async search(values) {
    // Force non-interactive search behavior: the WhatsApp command must never download results.
    await this.runCli(['config', 'set', 'target.downloadSelectedResults', 'false']);
    return this.runCli(buildNexoraCliArgs('search', values), { timeoutMs: 150000 });
  }

  async searchUsers(values) {
    return this.runPython(buildNexoraPythonArgs('search-users', values), { timeoutMs: 90000, maxOutput: 16000 });
  }

  async searchReels(values) {
    const hashtags = normalizeNexoraHashtags(values);
    return this.runPython([
      'search-hashtag-reels', '--hashtags', ...hashtags.map(tag => '#' + tag),
      '--limit', '8', '--delay-ms', '5000'
    ], { timeoutMs: Math.max(90000, hashtags.length * 6000 + 60000), maxOutput: 24000 });
  }

  async discover(values) {
    const hashtags = normalizeNexoraHashtags(values);
    return this.runPython([
      'discover-recent-hashtag-reels', '--hashtags', ...hashtags.map(tag => '#' + tag),
      '--limit', '8', '--max-age-days', '30', '--delay-ms', '5000', '--detail-delay-ms', '1000'
    ], { timeoutMs: Math.max(120000, hashtags.length * 10000 + 90000), maxOutput: 24000 });
  }

  async savedReels(limit = 20) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new TypeError('Limit Saved Reels harus 1 sampai 50.');
    return this.runPython(['list-saved-reels', '--limit', String(limit)], { timeoutMs: 90000, maxOutput: 24000 });
  }

  async profile(username) {
    const value = String(username || '').replace(/^@/, '').trim();
    if (!/^[A-Za-z0-9._]{1,30}$/.test(value)) throw new TypeError('Username Instagram tidak valid.');
    return this.runPython(['profile', value], { timeoutMs: 90000, maxOutput: 12000 });
  }

  async caption(rawUrl) {
    const url = normalizeNexoraInstagramUrl(rawUrl);
    return this.runPython(['caption', '--url', url], { timeoutMs: 90000, maxOutput: 12000 });
  }

  async permission(action, values = []) {
    const normalized = String(action || 'status').toLowerCase();
    if (normalized === 'status') return this.runCli(buildNexoraCliArgs('permission-status'));
    if (['enable', 'on'].includes(normalized)) {
      await this.stopAutopilot();
      return this.runCli(buildNexoraCliArgs('permission-enable'));
    }
    if (['disable', 'off'].includes(normalized)) {
      await this.stopAutopilot();
      return this.runCli(buildNexoraCliArgs('permission-disable'));
    }
    if (normalized === 'approve') {
      const [rawUrl, ...flags] = values;
      const url = normalizeNexoraInstagramUrl(rawUrl, { reelOnly: true });
      const evidenceIndex = flags.indexOf('--evidence');
      const byIndex = flags.indexOf('--by');
      const evidence = evidenceIndex >= 0 ? flags[evidenceIndex + 1] : '';
      const approvedBy = byIndex >= 0 ? flags[byIndex + 1] : '';
      if (flags.length !== 4 || evidenceIndex < 0 || byIndex < 0 || !evidence || !approvedBy) {
        throw new TypeError('Gunakan: permission approve <reel-url> --evidence <referensi> --by <owner>.');
      }
      await this.stopAutopilot();
      return this.runCli(['permission', 'approve', url, '--evidence', evidence, '--by', approvedBy]);
    }
    if (normalized === 'revoke') {
      if (values.length !== 1) throw new TypeError('Gunakan: permission revoke <reel-url>.');
      const url = normalizeNexoraInstagramUrl(values[0], { reelOnly: true });
      await this.stopAutopilot();
      return this.runCli(['permission', 'revoke', url]);
    }
    throw new TypeError('Permission action tidak dikenal. Gunakan status, enable, disable, approve, atau revoke.');
  }

  async queue(action = 'status', values = []) {
    const normalized = String(action || 'status').toLowerCase();
    if (normalized === 'status' || normalized === 'list') {
      return this.runCli(buildNexoraCliArgs('queue-status'));
    }
    if (['approve', 'reject'].includes(normalized)) {
      const id = String(values[0] || '');
      if (values.length !== 1 || !/^[a-f0-9-]{16,64}$/i.test(id)) throw new TypeError('Masukkan full job ID yang valid.');
      await this.stopAutopilot();
      return this.runCli(['queue', normalized, id]);
    }
    throw new TypeError('Queue action tidak dikenal. Gunakan status, approve, atau reject.');
  }

  async assertPermissionGateEnabled() {
    const status = await this.runCli(buildNexoraCliArgs('permission-status'));
    if (!/^\[PERMISSION GATE\]\s+ENABLED\b/m.test(status)) {
      throw new Error('Permission Gate tidak aktif. Aktifkan dengan .nexoraig permission enable sebelum memproses media.');
    }
  }

  async download(rawUrl) {
    if (this.isAutopilotRunning) throw new Error('Hentikan Autopilot terlebih dahulu sebelum menjalankan download manual.');
    await this.assertPermissionGateEnabled();
    return this.runCli(buildNexoraCliArgs('download', [rawUrl]), { timeoutMs: 900000, maxOutput: 24000 });
  }

  async pipeline(rawUrl) {
    if (this.isAutopilotRunning) throw new Error('Hentikan Autopilot terlebih dahulu sebelum menjalankan pipeline manual.');
    await this.assertPermissionGateEnabled();
    return this.runCli(buildNexoraCliArgs('pipeline', [rawUrl]), { timeoutMs: 900000, maxOutput: 24000 });
  }

  async autopilot(action = 'status') {
    const normalized = String(action || 'status').toLowerCase();
    if (normalized === 'status') {
      const queue = await this.runCli(buildNexoraCliArgs('autopilot-status'));
      return `Autopilot mode: ${this.isAutopilotRunning ? 'DRY-RUN RUNNING' : 'STOPPED'}\n\n${queue}`;
    }
    if (normalized === 'start') {
      if (this.isAutopilotRunning) return 'Autopilot dry-run sudah berjalan.';
      if (this.commandChild) throw new Error('Perintah NEXORA lain sedang berjalan. Tunggu hingga selesai.');
      await this.assertPermissionGateEnabled();
      this.assertEngineReady();
      const child = this.spawnImpl(process.execPath, [CLI_PATH, ...buildNexoraCliArgs('autopilot-start')], {
        cwd: this.engineRoot,
        shell: false,
        windowsHide: true,
        env: {
          ...process.env,
          NEXORA_PYTHON: this.pythonBin,
          PYTHONUNBUFFERED: '1',
          PYTHONPATH: path.join(this.engineRoot, 'python'),
          PYTHONNOUSERSITE: '1',
          NO_COLOR: '1'
        },
        stdio: ['ignore', 'pipe', 'pipe']
      });
      this.autopilotChild = child;
      let settled = false;
      return new Promise((resolve, reject) => {
        const finishStart = error => {
          if (settled) return;
          settled = true;
          if (error) {
            if (this.autopilotChild === child) this.autopilotChild = null;
            reject(error);
          } else {
            resolve('Autopilot berjalan dalam mode DRY-RUN. Discovery dan persiapan lokal aktif; publikasi Instagram dinonaktifkan.');
          }
        };
        const capture = chunk => {
          this.autopilotLogTail = cleanOutput((this.autopilotLogTail + chunk.toString()).slice(-6000), 6000);
          for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) {
            this.logger.info?.({ component: 'nexora-autopilot', line: cleanOutput(line, 500) }, 'NEXORA Autopilot');
          }
        };
        child.stdout?.on('data', capture);
        child.stderr?.on('data', capture);
        child.once('spawn', () => finishStart());
        child.once('error', error => finishStart(error));
        child.once('close', (code, signal) => {
          if (this.autopilotChild === child) this.autopilotChild = null;
          this.logger.info?.({ component: 'nexora-autopilot', code, signal }, 'NEXORA Autopilot stopped');
          finishStart(code === 0 ? new Error('Autopilot berhenti sebelum siap.') : new Error('Autopilot gagal dijalankan. Periksa log OCarliz.'));
        });
      });
    }
    if (normalized === 'once') {
      if (this.isAutopilotRunning) throw new Error('Hentikan Autopilot yang sedang berjalan sebelum menjalankan siklus sekali.');
      await this.assertPermissionGateEnabled();
      return this.runCli(buildNexoraCliArgs('autopilot-once'), { timeoutMs: 1800000, maxOutput: 24000 });
    }
    if (normalized === 'stop') {
      await this.stopAutopilot();
      return 'Permintaan penghentian Autopilot dikirim. Proses akan menyelesaikan langkah aktif dan mempertahankan antrean.';
    }
    throw new TypeError('Autopilot action tidak dikenal. Gunakan status, start, once, atau stop.');
  }

  async stopAutopilot() {
    const child = this.autopilotChild;
    if (!child) return false;
    try { child.kill('SIGTERM'); } catch {}
    await new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
        finish();
      }, 8000);
      timer.unref?.();
      child.once('close', finish);
    });
    if (this.autopilotChild === child) this.autopilotChild = null;
    return true;
  }

  close() {
    try { this.commandChild?.kill('SIGTERM'); } catch {}
    try { this.autopilotChild?.kill('SIGTERM'); } catch {}
    this.commandChild = null;
    this.autopilotChild = null;
  }
}
