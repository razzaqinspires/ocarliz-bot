import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_SOURCE_LENGTH = 1600;
const MAX_STEPS = 8;
// Retain substantially more of long npm test logs while keeping process memory bounded.
const MAX_OUTPUT = 64 * 1024;
const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g;

function cleanOutput(value) {
  return String(value || '')
    .replace(ANSI_PATTERN, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .slice(0, MAX_OUTPUT);
}

function writeLog(logger, level, fields, message) {
  if (typeof logger?.[level] === 'function') {
    logger[level]({ component: 'owner-cli', ...fields }, message);
  }
}

async function emitProgress(options, event, log) {
  if (typeof options?.onProgress !== 'function') return;
  try {
    await options.onProgress(event);
  } catch (error) {
    log('warn', { phase: event.phase, step: event.step || null, err: error }, 'Owner CLI progress notification failed');
  }
}

const ACTIVE_RUNS = new WeakSet();
const ACTIVE_CHILDREN = new Map();

function signalChildProcess(record, signal, killImpl = (...args) => process.kill(...args)) {
  const child = record?.child;
  if (!child || record.closed) return;
  if (child.pid && process.platform !== 'win32') {
    try {
      // Every Owner CLI child is spawned detached, so its PID is also the
      // process-group ID. This stops npm/git descendants without touching
      // unrelated processes.
      killImpl(-child.pid, signal);
      return;
    } catch (error) {
      if (error.code === 'ESRCH') return;
    }
  }
  try { child.kill?.(signal); } catch {}
}

function waitForChildClose(record, timeoutMs) {
  if (record.closed) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(resolve, timeoutMs);
    record.closedPromise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Stop only child process groups created by this Owner CLI instance.
 * This is called before application shutdown so a detached git/npm command
 * cannot survive Ctrl+C and leave work running beside the bot.
 */
export async function stopOwnerCliProcesses({ graceMs = 2500, killImpl } = {}) {
  const records = [...ACTIVE_CHILDREN.values()].filter(record => !record.closed);
  const sendSignal = (record, signal) => signalChildProcess(record, signal, killImpl);

  for (const record of records) sendSignal(record, 'SIGTERM');

  await Promise.all(records.map(async record => {
    await waitForChildClose(record, Math.max(0, graceMs));
    if (record.closed) return;
    sendSignal(record, 'SIGKILL');
    await waitForChildClose(record, 1000);
  }));

  return {
    requested: records.length,
    stopped: records.filter(record => record.closed).length,
    remaining: records.filter(record => !record.closed).length
  };
}

function isSafeGitBranch(branch) {
  if (typeof branch !== 'string' || !branch) return false;
  const parts = branch.split('/');
  return /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(branch)
    && !branch.includes('..')
    && parts.every(part => !part.endsWith('.') && !part.endsWith('.lock'));
}

export function parseOwnerCli(source, { root = PROJECT_ROOT, home = os.homedir() } = {}) {
  const raw = String(source || '').trim();
  if (!raw) return { error: 'Format CLI kosong. Gunakan $ help.' };
  if (raw.length > MAX_SOURCE_LENGTH) return { error: 'Batas panjang perintah CLI adalah 1.600 karakter.' };
  if (/[;|<>\x60\\]/.test(raw) || /\$\(|\$\{|\n\s*[^\S\n]*$/.test(raw)) {
    return { error: 'Operator shell, redirect, pipe, backtick, dan substitusi tidak diizinkan di sandbox.' };
  }

  const commandLines = raw
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.trim().replace(/^\$\s*/, ''))
    .filter(Boolean);

  // WhatsApp callers may label an explicit batch with "$ EXEC" before
  // the command lines. The marker is presentation-only and is not executed.
  if (commandLines[0]?.toUpperCase() === 'EXEC') commandLines.shift();
  if (!commandLines.length) return { error: 'Batch CLI kosong. Tambahkan minimal satu perintah setelah $ EXEC.' };

  const normalized = commandLines.join(' && ');
  const withoutChains = normalized.replace(/&&/g, '');
  if (withoutChains.includes('&') || normalized.includes('   ')) {
    return { error: 'Format chaining tidak valid. Pisahkan langkah dengan && atau baris baru.' };
  }

  const segments = normalized.split(/\s*&&\s*/);
  if (!segments.length || segments.length > MAX_STEPS || segments.some(segment => !segment.trim())) {
    return { error: 'Rangkaian harus berisi 1–8 perintah yang tidak kosong.' };
  }

  const rootPath = path.resolve(root);
  const homePath = path.resolve(home);
  const steps = [];

  for (const segment of segments) {
    const tokens = segment.trim().split(/\s+/);
    if (tokens.some(token => /[;&|<>\x60\\$]/.test(token))) {
      return { error: 'Karakter khusus shell tidak diizinkan.' };
    }

    const [command, ...args] = tokens;
    if (command === 'cd') {
      if (args.length !== 1) return { error: 'Sandbox hanya mengizinkan cd . atau cd ~/ocarliz-bot.' };
      const requested = args[0] === '.' ? rootPath : args[0] === '~' ? homePath : args[0] === '~/ocarliz-bot' ? path.resolve(homePath, 'ocarliz-bot') : null;
      if (!requested || requested !== rootPath) {
        return { error: 'Akses direktori dibatasi ke root repository OCARLIZ BOT. Gunakan cd ~/ocarliz-bot atau cd .' };
      }
      steps.push({ type: 'cd', cwd: rootPath, label: 'cd ' + args[0] });
      continue;
    }

    if (command === 'pwd' && args.length === 0) {
      steps.push({ type: 'pwd', label: 'pwd' });
      continue;
    }

    if (command === 'ls' && args.length === 0) {
      steps.push({ type: 'ls', label: 'ls' });
      continue;
    }

    if (command === 'git' && args.length === 2 && args[0] === 'fetch' && args[1] === 'origin') {
      steps.push({ type: 'run', command: 'git', args, label: 'git ' + args.join(' '), timeoutMs: 120000 });
      continue;
    }
    if (command === 'git' && args[0] === 'log' && args[1] === '--oneline' && args.length === 4) {
      const limit = args[2];
      const remoteRef = args[3];
      const branch = remoteRef.startsWith('origin/') ? remoteRef.slice('origin/'.length) : '';
      const safeLimit = /^-[1-9]\\d?$/.test(limit) && Number(limit.slice(1)) <= 20;
      if (!safeLimit || !isSafeGitBranch(branch)) {
        return { error: 'Format Git log ditolak. Gunakan git log --oneline -1 sampai -20 origin/<branch>.' };
      }
      steps.push({ type: 'run', command: 'git', args, label: 'git ' + args.join(' '), timeoutMs: 30000 });
      continue;
    }
    if (command === 'git' && args[0] === 'pull' && args[1] === '--ff-only' && args[2] === 'origin') {
      const branch = args[3] || '';
      if (args.length !== 4 || !isSafeGitBranch(branch)) {
        return { error: 'Format Git pull ditolak. Gunakan git pull --ff-only origin <branch> dengan nama branch yang valid.' };
      }
      steps.push({ type: 'run', command: 'git', args, label: 'git ' + args.join(' '), timeoutMs: 120000 });
      continue;
    }
    if (command === 'git' && args.length === 2 && args[0] === 'status' && args[1] === '--short') {
      steps.push({ type: 'run', command: 'git', args, label: 'git ' + args.join(' '), timeoutMs: 30000 });
      continue;
    }
    if (command === 'git' && args.length === 3 && args[0] === 'log' && args[1] === '-1' && args[2] === '--oneline') {
      steps.push({ type: 'run', command: 'git', args, label: 'git ' + args.join(' '), timeoutMs: 30000 });
      continue;
    }
    if (command === 'npm' && args.length === 2 && args[0] === 'run' && args[1] === 'check') {
      steps.push({ type: 'run', command: 'npm', args, label: 'npm ' + args.join(' '), timeoutMs: 90000 });
      continue;
    }
    if (command === 'npm' && args.length === 1 && args[0] === 'test') {
      steps.push({ type: 'run', command: 'npm', args, label: 'npm test', timeoutMs: 240000 });
      continue;
    }
    if (command === 'npm' && args.length === 1 && args[0] === 'start') {
      steps.push({ type: 'restart', label: 'npm start' });
      continue;
    }
    if (command === 'node' && args.length === 1 && args[0] === '--version') {
      steps.push({ type: 'run', command: 'node', args, label: 'node --version', timeoutMs: 15000 });
      continue;
    }
    if (command === 'npm' && args.length === 1 && args[0] === '--version') {
      steps.push({ type: 'run', command: 'npm', args, label: 'npm --version', timeoutMs: 15000 });
      continue;
    }

    return {
      error: 'Perintah tidak ada dalam allowlist sandbox: ' + tokens.join(' ') + '. Gunakan $ help untuk daftar perintah yang diizinkan.'
    };
  }

  const restartIndex = steps.findIndex(step => step.type === 'restart');
  if (restartIndex >= 0 && restartIndex !== steps.length - 1) {
    return { error: 'npm start hanya boleh menjadi langkah terakhir karena akan memulai ulang bot.' };
  }

  return { steps, root: rootPath };
}

function runProcess(command, args, { cwd, timeoutMs, spawnImpl = spawn, killImpl } = {}) {
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    const child = spawnImpl(command, args, {
      cwd,
      env: process.env,
      shell: false,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let resolveClosed;
    const record = {
      child,
      closed: false,
      closedPromise: new Promise(resolve => { resolveClosed = resolve; }),
      markClosed() {
        if (this.closed) return;
        this.closed = true;
        ACTIVE_CHILDREN.delete(child);
        resolveClosed();
      }
    };
    ACTIVE_CHILDREN.set(child, record);
    let killTimer = null;

    const append = (current, chunk) => (current + chunk.toString()).slice(-MAX_OUTPUT);
    child.stdout?.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr?.on('data', chunk => { stderr = append(stderr, chunk); });

    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      record.markClosed();
      resolve({
        ...result,
        stdout: cleanOutput(stdout),
        stderr: cleanOutput(stderr)
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      signalChildProcess(record, 'SIGTERM', killImpl);
      killTimer = setTimeout(() => {
        if (settled) return;
        signalChildProcess(record, 'SIGKILL', killImpl);
      }, 1500);
      killTimer.unref?.();
    }, timeoutMs);
    timer.unref?.();

    child.once('error', error => finish({ code: 127, error: error.message, timedOut: false }));
    child.once('close', (code, signal) => finish({
      code: Number.isInteger(code) ? code : 1,
      signal,
      timedOut
    }));
  });
}

export async function runOwnerCli(app, source, options = {}) {
  const canTrack = app && (typeof app === 'object' || typeof app === 'function');
  if (canTrack && ACTIVE_RUNS.has(app)) {
    return {
      ok: false,
      restartRequested: false,
      text: 'OCARLIZ OWNER CLI\nMasih ada batch CLI yang berjalan. Tunggu batch tersebut selesai sebelum mengirim perintah baru.'
    };
  }
  if (canTrack) ACTIVE_RUNS.add(app);
  try {
    return await executeOwnerCli(app, source, options);
  } finally {
    if (canTrack) ACTIVE_RUNS.delete(app);
  }
}

async function executeOwnerCli(app, source, options = {}) {
  const parsed = parseOwnerCli(source, options);
  const requestStartedAt = Date.now();
  const log = (level, fields, message) => writeLog(app?.logger, level, fields, message);
  if (parsed.error) {
    log('warn', { sourceLength: String(source || '').length, reason: parsed.error }, 'Owner CLI request rejected');
    return { ok: false, restartRequested: false, text: 'OCARLIZ OWNER CLI\n' + parsed.error };
  }

  const output = ['OCARLIZ OWNER PROJECT CLI · EXEC'];
  log('info', { stepCount: parsed.steps.length, sourceLength: String(source || '').length }, 'Owner CLI request accepted');
  await emitProgress(options, {
    phase: 'accepted',
    stepCount: parsed.steps.length,
    message: 'Batch diterima dan akan dijalankan berurutan.'
  }, log);
  let cwd = parsed.root;

  for (const [stepIndex, step] of parsed.steps.entries()) {
    const stepStartedAt = Date.now();
    const stepFields = { step: stepIndex + 1, steps: parsed.steps.length, command: step.label };
    log('info', stepFields, 'Owner CLI step started');
    output.push('\n$ ' + step.label);

    if (step.type === 'cd') {
      cwd = step.cwd;
      output.push('[OK] Direktori kerja berada di root project.');
      const durationMs = Date.now() - stepStartedAt;
      log('info', { ...stepFields, durationMs }, 'Owner CLI directory changed');
      await emitProgress(options, {
        phase: 'step-completed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, exitCode: 0, durationMs
      }, log);
      continue;
    }
    if (step.type === 'pwd') {
      output.push(cwd);
      const durationMs = Date.now() - stepStartedAt;
      log('debug', { ...stepFields, durationMs }, 'Owner CLI working directory inspected');
      await emitProgress(options, {
        phase: 'step-completed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, exitCode: 0, durationMs
      }, log);
      continue;
    }
    if (step.type === 'ls') {
      try {
        const entries = await readdir(cwd, { withFileTypes: true });
        const names = entries
          .filter(entry => !entry.name.startsWith('.'))
          .map(entry => entry.name + (entry.isDirectory() ? '/' : ''))
          .sort((a, b) => a.localeCompare(b));
        output.push(names.length ? names.join('  ') : '[EMPTY] Direktori project kosong.');
        output.push('[OK] ' + names.length + ' item.');
        const durationMs = Date.now() - stepStartedAt;
        log('info', { ...stepFields, itemCount: names.length, durationMs }, 'Owner CLI project listing completed');
        await emitProgress(options, {
          phase: 'step-completed', step: stepIndex + 1, total: parsed.steps.length,
          label: step.label, exitCode: 0, durationMs
        }, log);
      } catch (error) {
        output.push('[ERROR] Gagal membaca direktori project: ' + error.message);
        log('error', { ...stepFields, err: error }, 'Owner CLI project listing failed');
        await emitProgress(options, {
          phase: 'step-failed', step: stepIndex + 1, total: parsed.steps.length,
          label: step.label, exitCode: 1, durationMs: Date.now() - stepStartedAt
        }, log);
        return { ok: false, restartRequested: false, text: output.join('\n') };
      }
      continue;
    }
    if (step.type === 'restart') {
      if (app.config?.deployment?.isVercel) {
        output.push('[BLOCKED] Restart proses melalui WhatsApp tidak tersedia pada deployment Vercel.');
        log('warn', stepFields, 'Owner CLI restart blocked by managed deployment');
        return { ok: false, restartRequested: false, text: output.join('\n') };
      }
      output.push('[OK] Restart terkoordinasi dijadwalkan. Bot akan menutup instance ini lalu menjalankan satu instance baru.');
      log('warn', { ...stepFields, durationMs: Date.now() - requestStartedAt }, 'Owner CLI requested coordinated restart');
      await emitProgress(options, {
        phase: 'restart-requested', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label
      }, log);
      return { ok: true, restartRequested: true, text: output.join('\n') };
    }

    const result = await runProcess(step.command, step.args, {
      cwd,
      timeoutMs: step.timeoutMs,
      spawnImpl: options.spawnImpl,
      killImpl: options.killImpl
    });
    const durationMs = Date.now() - stepStartedAt;
    if (result.stdout) output.push(result.stdout.trim());
    if (result.stderr) output.push('[stderr]\n' + result.stderr.trim());
    if (result.timedOut) {
      output.push('[TIMEOUT] Langkah dihentikan setelah batas waktu tercapai.');
      log('warn', { ...stepFields, durationMs, timeoutMs: step.timeoutMs }, 'Owner CLI step timed out');
      await emitProgress(options, {
        phase: 'step-failed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, timedOut: true, durationMs
      }, log);
      return { ok: false, restartRequested: false, text: output.join('\n') };
    }
    if (result.error) {
      output.push('[ERROR] ' + result.error);
      log('error', { ...stepFields, durationMs, err: result.error }, 'Owner CLI step could not start');
      await emitProgress(options, {
        phase: 'step-failed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, exitCode: 127, durationMs
      }, log);
      return { ok: false, restartRequested: false, text: output.join('\n') };
    }
    if (result.code !== 0) {
      output.push('[FAILED] Exit code ' + result.code + '. Langkah berikutnya tidak dijalankan (aturan &&).');
      log('error', { ...stepFields, exitCode: result.code, signal: result.signal || null, durationMs }, 'Owner CLI step failed');
      await emitProgress(options, {
        phase: 'step-failed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, exitCode: result.code, durationMs
      }, log);
      return { ok: false, restartRequested: false, text: output.join('\n') };
    }
    output.push('[OK] Exit code 0.');
    log('info', { ...stepFields, exitCode: result.code, durationMs }, 'Owner CLI step completed');

    if (step.command === 'git' && step.args[0] === 'pull') {
      try {
        const report = await app.hotReloader?.reloadAll();
        if (report) {
          output.push('[HOT RELOAD] Registry plugin disinkronkan: ' + report.loaded + ' dimuat, ' + report.removed + ' dihapus.');
          log('info', { ...stepFields, loaded: report.loaded, removed: report.removed }, 'Owner CLI plugin hot reload completed');
        }
      } catch (error) {
        output.push('[HOT RELOAD WARNING] Sinkronisasi plugin gagal: ' + error.message + '. Gunakan npm start untuk restart penuh.');
        log('warn', { ...stepFields, err: error }, 'Owner CLI plugin hot reload failed');
      }
    }

    await emitProgress(options, {
      phase: 'step-completed', step: stepIndex + 1, total: parsed.steps.length,
      label: step.label, exitCode: 0, durationMs
    }, log);
  }

  const durationMs = Date.now() - requestStartedAt;
  log('info', { stepCount: parsed.steps.length, durationMs }, 'Owner CLI request completed');
  await emitProgress(options, {
    phase: 'completed', stepCount: parsed.steps.length, durationMs
  }, log);
  return { ok: true, restartRequested: false, text: output.join('\n') };
}

