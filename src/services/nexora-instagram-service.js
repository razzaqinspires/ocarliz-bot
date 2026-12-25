import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const COMMANDS = Object.freeze({
  auth: new Set(['status --local', 'diagnose', 'python-status', 'python-diagnose', 'verify --provider python']),
  doctor: new Set(['']), permission: new Set(['status', 'enable', 'disable']),
  queue: new Set(['--status']), autopilot: new Set(['--dry-run --once', '--once']), config: new Set(['show']), search: null
});

export function normalizeNexoraCommandArgs(args = []) {
  if (!Array.isArray(args) || !args.length) throw new TypeError('NEXORA command must be a non-empty array.');
  const [command, ...values] = args.map(String);
  if (!Object.hasOwn(COMMANDS, command)) throw new Error('NEXORA command not allowed by Ocarliz integration.');
  if (values.some(value => value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value))) throw new Error('NEXORA argument contains forbidden characters or is too long.');
  if (command === 'search') {
    if (values.length !== 1 || !values[0].trim() || values[0].length > 120) throw new Error('NEXORA search accepts one query up to 120 characters.');
    return [command, values[0].trim()];
  }
  if (!COMMANDS[command].has(values.join(' '))) throw new Error('NEXORA command not allowed by Ocarliz integration.');
  return [command, ...values];
}

export function isNexoraIntegrationEnabled(config = {}) {
  return config.nexoraInstagram?.enabled === true && Boolean(String(config.nexoraInstagram?.root || process.env.NEXORA_INSTAGRAM_ROOT || '').trim());
}

function cleanOutput(value, max = 10000) {
  return String(value || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').slice(-max);
}

function validateRoot(root) {
  const resolved = path.resolve(root); const metadata = fs.lstatSync(resolved);
  if (!metadata.isDirectory() || metadata.isSymbolicLink()) throw new Error('NEXORA root must be a regular directory, not a symlink.');
  for (const relative of ['package.json', 'src/cli.js', 'src/python-instagram-provider.js', 'src/instagram-watermark.js', 'python/auth_fallback.py', 'python/nexora_instagram_auth/cli.py', 'assets/xarvionex-lockup.png', 'assets/fonts/SpaceGrotesk-SemiBold.ttf', 'assets/fonts/SpaceGrotesk-OFL.txt']) {
    const stat = fs.lstatSync(path.join(resolved, relative));
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('NEXORA installation is missing a regular file: ' + relative);
  }
  return resolved;
}

export class NexoraInstagramService {
  constructor({ config, logger }) {
    this.config = config; this.logger = logger; this.child = null; this.autopilotTimer = null;
    this.autopilotState = { enabled: false, mode: 'stopped', startedAt: null, lastRunAt: null, lastExitCode: null, lastError: null };
  }
  get configuredRoot() { return String(this.config.nexoraInstagram?.root || process.env.NEXORA_INSTAGRAM_ROOT || '').trim(); }
  getRoot() {
    if (this.config.nexoraInstagram?.enabled !== true) throw new Error('NEXORA integration is disabled. Enable it in private config.local.js first.');
    if (!this.configuredRoot) throw new Error('NEXORA root is not configured. Set nexoraInstagram.root or NEXORA_INSTAGRAM_ROOT.');
    return validateRoot(path.resolve(PROJECT_ROOT, this.configuredRoot));
  }
  async run(rawArgs, { timeoutMs = 60000, maxOutput = 10000 } = {}) {
    const args = normalizeNexoraCommandArgs(rawArgs); const root = this.getRoot();
    if (this.child) throw new Error('Another NEXORA operation is still running. Wait for it to finish.');
    const cliPath = path.join(root, 'src', 'cli.js');
    const startedAt = Date.now();
    this.logger?.info?.({
      component: 'nexora',
      operation: args[0],
      argumentCount: Math.max(0, args.length - 1),
      timeoutMs,
      rootConfigured: Boolean(this.configuredRoot)
    }, 'NEXORA operation started');
    return new Promise(resolve => {
      let stdout = '', stderr = '', settled = false;
      const child = spawn(process.execPath, [cliPath, ...args], { cwd: root, shell: false, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, NO_COLOR: '1', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
      this.child = child;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        const completed = {
          ...result,
          stdout: cleanOutput(stdout, maxOutput),
          stderr: cleanOutput(stderr, maxOutput)
        };
        const fields = {
          component: 'nexora',
          operation: args[0],
          exitCode: completed.code,
          timedOut: Boolean(completed.timedOut),
          durationMs: Date.now() - startedAt
        };
        if (!completed.ok) this.logger?.warn?.(fields, 'NEXORA operation failed');
        else this.logger?.info?.(fields, 'NEXORA operation completed');
        resolve(completed);
      };
      const timer = setTimeout(() => { try { if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM'); else child.kill('SIGTERM'); } catch {} finish({ ok: false, code: null, timedOut: true }); }, timeoutMs);
      timer.unref?.();
      child.stdout.on('data', chunk => { stdout = (stdout + chunk.toString()).slice(-maxOutput); });
      child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-maxOutput); });
      child.once('error', error => finish({ ok: false, code: 127, error: error.message, timedOut: false }));
      child.once('close', (code, signal) => finish({ ok: code === 0, code: Number.isInteger(code) ? code : 1, signal: signal || null, timedOut: false }));
    });
  }
  async status() {
    let root; try { root = this.getRoot(); } catch (error) { return { enabled: this.config.nexoraInstagram?.enabled === true, ready: false, root: this.configuredRoot || '(not configured)', error: error.message, autopilot: this.autopilotState }; }
    const auth = await this.run(['auth', 'status', '--local']).catch(error => ({ stdout: '', stderr: error.message }));
    const permission = await this.run(['permission', 'status']).catch(error => ({ stdout: '', stderr: error.message }));
    const queue = await this.run(['queue', '--status']).catch(error => ({ stdout: '', stderr: error.message }));
    return { enabled: true, ready: true, root, auth: auth.stdout || auth.stderr, permission: permission.stdout || permission.stderr, queue: queue.stdout || queue.stderr, autopilot: this.autopilotState };
  }
  doctor() { return this.run(['doctor'], { timeoutMs: 60000 }); }
  loginInstructions() { const root = this.getRoot(); return { root, command: 'cd ' + JSON.stringify(root) + ' && npm run auth:python', note: 'Complete Instagram login and security challenges in the NEXORA host terminal. Never send credentials through WhatsApp.' }; }
  permission(action = 'status') { return this.run(['permission', String(action).toLowerCase()]); }
  queue() { return this.run(['queue', '--status']); }
  async once({ dryRun = true } = {}) {
    if (!dryRun) throw new Error('LIVE Autopilot is not available through WhatsApp. Use the NEXORA host terminal.');
    this.autopilotState = { ...this.autopilotState, mode: 'dry-run-once', startedAt: Date.now(), lastError: null };
    const result = await this.run(['autopilot', '--dry-run', '--once'], { timeoutMs: 15 * 60 * 1000 });
    this.autopilotState.lastRunAt = Date.now(); this.autopilotState.lastExitCode = result.code;
    if (!result.ok) this.autopilotState.lastError = result.timedOut ? 'timeout' : cleanOutput(result.stderr || result.stdout, 1200);
    return result;
  }
  async publishOnce() {
    if (this.autopilotState.enabled) throw new Error('NEXORA Autopilot dry-run loop is active. Stop it before starting a live one-shot run.');
    this.autopilotState = { ...this.autopilotState, mode: 'live-once', startedAt: Date.now(), lastError: null };
    const result = await this.run(['autopilot', '--once'], { timeoutMs: 15 * 60 * 1000 });
    this.autopilotState.lastRunAt = Date.now();
    this.autopilotState.lastExitCode = result.code;
    if (!result.ok) this.autopilotState.lastError = result.timedOut ? 'timeout' : cleanOutput(result.stderr || result.stdout, 1200);
    return result;
  }

  async startAutopilot({ intervalMs = 15 * 60 * 1000 } = {}) {
    if (this.autopilotState.enabled) throw new Error('NEXORA Autopilot is already running.');
    if (!Number.isInteger(intervalMs) || intervalMs < 5 * 60 * 1000 || intervalMs > 24 * 60 * 60 * 1000) throw new Error('Autopilot interval must be between 5 minutes and 24 hours.');
    this.getRoot(); this.autopilotState = { ...this.autopilotState, enabled: true, mode: 'dry-run-loop', startedAt: Date.now(), lastError: null };
    const tick = async () => { if (!this.autopilotState.enabled) return; try { await this.once({ dryRun: true }); } catch (error) { this.autopilotState.lastError = error.message; this.logger.warn({ component: 'nexora', err: error }, 'NEXORA dry-run autopilot cycle failed'); } if (this.autopilotState.enabled) { this.autopilotTimer = setTimeout(tick, intervalMs); this.autopilotTimer.unref?.(); } };
    void tick(); return this.autopilotState;
  }
  stopAutopilot() { if (this.autopilotTimer) clearTimeout(this.autopilotTimer); this.autopilotTimer = null; this.autopilotState = { ...this.autopilotState, enabled: false, mode: 'stopped' }; return this.autopilotState; }
  close() { this.stopAutopilot(); if (this.child) { try { if (this.child.pid && process.platform !== 'win32') process.kill(-this.child.pid, 'SIGTERM'); else this.child.kill('SIGTERM'); } catch {} } }
}
