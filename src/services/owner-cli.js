import { spawn } from 'node:child_process';
import { readdir, readFile, writeFile, lstat, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_SOURCE_LENGTH = 1600;
const MAX_STEPS = 12;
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
  if (typeof branch !== 'string' || !branch || branch.includes('..')) return false;
  const parts = branch.split('/');
  return parts.every(part => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(part) && !part.endsWith('.') && !part.endsWith('.lock'));
}

const SUBSTITUTION_PREFIX = '\u0001owner-cli-sub-';
const SUBSTITUTION_SUFFIX = '\u0002';
const BLOCKED_PATH_SEGMENTS = new Set(['.git', 'node_modules', 'data', 'sessions', 'session', 'auth', 'auth_ig', 'backups', 'backup', 'secrets', 'private', 'logs']);

function safeProjectPath(value, root) {
  if (typeof value !== 'string' || !value || value.includes('\u0000')) return null;
  if (path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value) || value.includes('\\')) return null;
  const segments = value.split('/');
  if (segments.some(segment => !segment || segment === '.' || segment === '..' || segment.startsWith('.'))) return null;
  if (segments.some(segment => BLOCKED_PATH_SEGMENTS.has(segment.toLowerCase()))) return null;
  const filename = segments.at(-1).toLowerCase();
  if (filename === '.env' || filename.startsWith('.env.') || filename === 'config.local.js' || /(?:secret|credential|token|session|auth)/i.test(filename)) return null;
  const resolved = path.resolve(root, value);
  const relative = path.relative(path.resolve(root), resolved);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return null;
  return resolved;
}

function extractBacktick(source, start) {
  const marker = String.fromCharCode(96);
  let value = '';
  let escaped = false;
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index];
    if (escaped) { value += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (char === marker) {
      if (!value.trim()) return { error: 'Command substitution tidak boleh kosong.' };
      if (value.includes('\n') || value.includes('\r')) return { error: 'Command substitution harus satu baris.' };
      return { value, end: index + 1 };
    }
    value += char;
  }
  return { error: 'Backtick tidak memiliki pasangan penutup.' };
}

function extractDollarSubstitution(source, start) {
  let depth = 1, quote = null, escaped = false, value = '';
  for (let index = start + 2; index < source.length; index += 1) {
    const char = source[index];
    if (escaped) { value += char; escaped = false; continue; }
    if (char === '\\' && quote !== "'") { value += char; escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; value += char; continue; }
    if (char === "'" || char === '"') { quote = char; value += char; continue; }
    if (char === '(') { depth += 1; value += char; continue; }
    if (char === ')') {
      depth -= 1;
      if (depth === 0) {
        if (!value.trim()) return { error: 'Command substitution tidak boleh kosong.' };
        if (value.includes('\n') || value.includes('\r')) return { error: 'Command substitution harus satu baris.' };
        return { value, end: index + 1 };
      }
      value += char;
      continue;
    }
    value += char;
  }
  return { error: 'Command substitution tidak memiliki kurung penutup.' };
}

function tokenizeOwnerShellLine(line, { home, cwd, depth = 0 } = {}) {
  if (depth > 2) return { error: 'Command substitution dibatasi maksimal dua tingkat.' };
  const tokens = [], substitutions = [];
  let buffer = '', quote = null;
  const flush = () => { if (buffer.length) tokens.push(buffer); buffer = ''; };
  const addSubstitution = source => {
    const id = substitutions.length;
    substitutions.push({ id, source });
    buffer += SUBSTITUTION_PREFIX + id + SUBSTITUTION_SUFFIX;
  };
  const addVariable = (name, index) => {
    if (name !== 'HOME' && name !== 'PWD') return { error: 'Hanya substitusi $HOME dan $PWD yang diizinkan; variabel environment lain diblokir.' };
    buffer += name === 'HOME' ? String(home || '') : String(cwd || '');
    return { end: index + name.length + 1 };
  };

  for (let index = 0; index < line.length;) {
    const char = line[index];
    if (quote === "'") {
      if (char === "'") quote = null;
      else buffer += char;
      index += 1;
      continue;
    }
    if (quote === '"') {
      if (char === '"') { quote = null; index += 1; continue; }
      if (char === '\\' && index + 1 < line.length) { buffer += line[index + 1]; index += 2; continue; }
      if (char === String.fromCharCode(96)) {
        const parsed = extractBacktick(line, index);
        if (parsed.error) return parsed;
        addSubstitution(parsed.value); index = parsed.end; continue;
      }
      if (char === '$' && line[index + 1] === '(') {
        const parsed = extractDollarSubstitution(line, index);
        if (parsed.error) return parsed;
        addSubstitution(parsed.value); index = parsed.end; continue;
      }
      if (char === '$') {
        const match = line.slice(index + 1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
        if (match) {
          const expanded = addVariable(match[0], index);
          if (expanded.error) return expanded;
          index = expanded.end; continue;
        }
      }
      buffer += char; index += 1; continue;
    }

    if (char === "'" || char === '"') { quote = char; index += 1; continue; }
    if (char === '\\' && index + 1 < line.length) { buffer += line[index + 1]; index += 2; continue; }
    if (char === String.fromCharCode(96)) {
      const parsed = extractBacktick(line, index);
      if (parsed.error) return parsed;
      addSubstitution(parsed.value); index = parsed.end; continue;
    }
    if (char === '$' && line[index + 1] === '(') {
      const parsed = extractDollarSubstitution(line, index);
      if (parsed.error) return parsed;
      addSubstitution(parsed.value); index = parsed.end; continue;
    }
    if (char === '$') {
      const match = line.slice(index + 1).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      if (match) {
        const expanded = addVariable(match[0], index);
        if (expanded.error) return expanded;
        index = expanded.end; continue;
      }
    }
    if (/\s/.test(char)) { flush(); index += 1; continue; }

    const operators = ['2>&1', '&&', '||', '>>', '|', '>', '<', ';', '&'];
    const operator = operators.find(candidate => line.startsWith(candidate, index));
    if (operator) { flush(); tokens.push(operator); index += operator.length; continue; }
    buffer += char; index += 1;
  }
  if (quote) return { error: 'Tanda kutip tidak memiliki pasangan penutup.' };
  flush();
  return { tokens, substitutions };
}

function isAllowedGitStatusArgs(args) {
  return args[0] === 'status' && (
    args.length === 1
    || (args.length === 2 && ['--short', '-sb'].includes(args[1]))
    || (args.length === 3 && args[1] === '--short' && args[2] === '--branch')
  );
}

function validateSafeCommand(command, args, { root, hasInput = false } = {}) {
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(command)) return { error: 'Nama executable tidak valid atau tidak diizinkan.' };
  if (args.some(arg => typeof arg !== 'string' || arg.includes('\u0000') || arg.length > 1200)) return { error: 'Argumen CLI tidak valid atau terlalu panjang.' };
  const fail = message => ({ error: message });
  const run = timeoutMs => ({ timeoutMs });
  const safeFile = value => Boolean(safeProjectPath(value, root));

  if (command === 'cd') {
    if (args.length !== 1 || !['.', '~', '~/ocarliz-bot'].includes(args[0])) return fail('Sandbox hanya mengizinkan cd . atau cd ~/ocarliz-bot.');
    return run(10000);
  }
  if (command === 'pwd' || command === 'ls') {
    if (args.length) return fail(command + ' tidak menerima path atau opsi di sandbox.');
    return run(10000);
  }
  if (command === 'echo') {
    if (args[0] === '-e' || args[0] === '-E') return fail('echo hanya mendukung output literal dan opsi -n.');
    return run(10000);
  }
  if (command === 'cat') {
    if (!args.length && !hasInput) return fail('cat membutuhkan file yang diizinkan atau input dari pipe.');
    if (args.some(arg => !safeFile(arg))) return fail('cat hanya boleh membaca file biasa di dalam repository; file rahasia dan direktori runtime diblokir.');
    return run(15000);
  }
  if (command === 'grep') {
    let index = 0;
    while (index < args.length && args[index].startsWith('-') && args[index] !== '--') {
      if (!/^-[EinivcH]+$/.test(args[index])) return fail('grep hanya mendukung opsi -n, -E, -i, -v, -c, dan -H.');
      index += 1;
    }
    if (args[index] === '--') index += 1;
    if (index >= args.length) return fail('grep membutuhkan pola pencarian.');
    index += 1;
    const files = args.slice(index);
    if (files.length && files.some(file => !safeFile(file))) return fail('grep hanya boleh membaca file biasa di dalam repository; file rahasia dan direktori runtime diblokir.');
    if (!files.length && !hasInput) return fail('grep tanpa nama file hanya boleh digunakan setelah pipe atau input redirect.');
    return run(30000);
  }
  if (command === 'head' || command === 'tail') {
    let index = 0;
    if (args[0] === '-n') {
      if (!/^[1-9][0-9]{0,3}$/.test(args[1] || '') || Number(args[1]) > 1000) return fail(command + ' hanya mendukung -n 1 sampai 1000.');
      index = 2;
    }
    const files = args.slice(index);
    if (files.length && files.some(file => !safeFile(file))) return fail(command + ' hanya boleh membaca file biasa di dalam repository.');
    if (!files.length && !hasInput) return fail(command + ' tanpa file hanya boleh digunakan setelah pipe atau input redirect.');
    return run(15000);
  }
  if (command === 'wc') {
    if (args.length > 1 || (args.length === 1 && args[0] !== '-l')) return fail('wc hanya mendukung wc atau wc -l.');
    return run(15000);
  }
  if (command === 'git' && args.length === 2 && args[0] === 'fetch' && args[1] === 'origin') return run(120000);
  if (command === 'git' && args.length === 2 && args[0] === 'switch' && args[1] === 'fix/nexora-local-engine-bootstrap') return run(30000);
  if (command === 'git' && args[0] === 'log' && args[1] === '--oneline' && args.length === 4) {
    const limit = args[2], remoteRef = args[3];
    const branch = remoteRef.startsWith('origin/') ? remoteRef.slice('origin/'.length) : '';
    const safeLimit = /^-[1-9][0-9]?$/.test(limit) && Number(limit.slice(1)) <= 20;
    if (!safeLimit || !isSafeGitBranch(branch)) return fail('Format Git log ditolak. Gunakan git log --oneline -1 sampai -20 origin/<branch>.');
    return run(30000);
  }
  if (command === 'git' && args.length === 3 && args[0] === 'log' && args[1] === '-1' && args[2] === '--oneline') return run(30000);
  if (command === 'git' && isAllowedGitStatusArgs(args)) return run(30000);
  if (command === 'git' && args.length === 2 && args[0] === 'branch' && args[1] === '--show-current') return run(15000);
  if (command === 'git' && args.length === 2 && args[0] === 'rev-parse' && args[1] === 'HEAD') return run(15000);
  if (command === 'git' && args[0] === 'pull' && args[1] === '--ff-only' && args[2] === 'origin') {
    const branch = args[3] || '';
    if (args.length !== 4 || !isSafeGitBranch(branch)) return fail('Format Git pull ditolak. Gunakan git pull --ff-only origin <branch> dengan nama branch yang valid.');
    return run(120000);
  }
  if (command === 'npm' && args.length === 2 && args[0] === 'run' && args[1] === 'check') return run(90000);
  if (command === 'npm' && args.length === 1 && args[0] === 'test') return run(240000);
  if (command === 'npm' && args.length === 1 && args[0] === 'start') return run(15000);
  if (command === 'node' && args.length === 1 && args[0] === '--version') return run(15000);
  if (command === 'npm' && args.length === 1 && args[0] === '--version') return run(15000);

  return fail('Perintah tidak ada dalam allowlist sandbox: ' + [command, ...args].join(' ') + '. Gunakan $ help untuk daftar perintah yang diizinkan.');
}

function isReadOnlyCommandSpec(spec) {
  const { command, args } = spec;
  if (['echo', 'pwd', 'ls', 'cat', 'grep', 'head', 'tail', 'wc'].includes(command)) return true;
  if (command === 'node' && args.length === 1 && args[0] === '--version') return true;
  if (command === 'npm' && args.length === 1 && args[0] === '--version') return true;
  if (command !== 'git') return false;
  return (
    isAllowedGitStatusArgs(args)
    || (args.length === 2 && args[0] === 'branch' && args[1] === '--show-current')
    || (args.length === 2 && args[0] === 'rev-parse' && args[1] === 'HEAD')
    || (args.length === 3 && args[0] === 'log' && args[1] === '-1' && args[2] === '--oneline')
    || (args.length === 4 && args[0] === 'log' && args[1] === '--oneline' && /^-[1-9][0-9]?$/.test(args[2]) && args[3].startsWith('origin/') && isSafeGitBranch(args[3].slice('origin/'.length)))
  );
}

export function parseOwnerCli(source, { root = PROJECT_ROOT, home = os.homedir(), substitutionDepth = 0 } = {}) {
  const raw = String(source || '').trim();
  if (!raw) return { error: 'Format CLI kosong. Gunakan $ help.' };
  if (raw.length > MAX_SOURCE_LENGTH) return { error: 'Batas panjang perintah CLI adalah 1.600 karakter.' };
  if (substitutionDepth > 2) return { error: 'Command substitution dibatasi maksimal dua tingkat.' };

  const rootPath = path.resolve(root), homePath = path.resolve(home);
  const commandLines = raw.replace(/\r/g, '').split('\n').map(line => line.trim().replace(/^\$\s*/, '')).filter(Boolean);
  if (commandLines[0]?.toUpperCase() === 'EXEC') commandLines.shift();
  if (!commandLines.length) return { error: 'Batch CLI kosong. Tambahkan minimal satu perintah setelah $ EXEC.' };

  const steps = [];
  for (const line of commandLines) {
    const lexical = tokenizeOwnerShellLine(line, { home: homePath, cwd: rootPath, depth: substitutionDepth });
    if (lexical.error) return lexical;
    if (!lexical.tokens.length) continue;

    const segments = [];
    let current = [];
    for (const token of lexical.tokens) {
      if (token === '&&' || token === ';') {
        if (!current.length) return { error: 'Operator chaining tidak boleh berdampingan atau berada di awal/akhir perintah.' };
        segments.push(current); current = []; continue;
      }
      if (token === '||') return { error: 'Operator || belum diizinkan. Gunakan && agar langkah berikutnya hanya berjalan setelah sukses.' };
      if (token === '&') return { error: 'Proses background (&) tidak diizinkan agar bot dapat menghentikan seluruh proses CLI dengan aman.' };
      current.push(token);
    }
    if (!current.length && segments.length) return { error: 'Operator chaining tidak boleh berada di akhir perintah.' };
    if (current.length) segments.push(current);

    for (const segment of segments) {
      const pipelineTokens = [];
      let commandTokens = [];
      for (const token of segment) {
        if (token === '|') {
          if (!commandTokens.length) return { error: 'Pipe membutuhkan perintah di kedua sisinya.' };
          pipelineTokens.push(commandTokens); commandTokens = [];
        } else commandTokens.push(token);
      }
      if (!commandTokens.length) return { error: 'Pipe membutuhkan perintah di kedua sisinya.' };
      pipelineTokens.push(commandTokens);

      let stdinRedirect = null, stdoutRedirect = null, appendRedirect = false, mergeStderr = false;
      const pipeline = [];
      for (let stageIndex = 0; stageIndex < pipelineTokens.length; stageIndex += 1) {
        const tokens = pipelineTokens[stageIndex], words = [];
        let redirectStarted = false;
        for (let index = 0; index < tokens.length; index += 1) {
          const token = tokens[index];
          if (token === '2>&1') { mergeStderr = true; redirectStarted = true; continue; }
          if (token === '>' || token === '>>' || token === '<') {
            redirectStarted = true;
            const target = tokens[index + 1];
            if (!target || ['>', '>>', '<', '|', '&&', ';', '2>&1'].includes(target)) return { error: 'Target redirection tidak ditemukan.' };
            if (target.includes(SUBSTITUTION_PREFIX) || !safeProjectPath(target, rootPath)) return { error: 'Redirection hanya boleh memakai path relatif yang aman di dalam repository. File rahasia, dotfile, data, session, dan backup diblokir.' };
            if (token === '<') {
              if (stdinRedirect) return { error: 'Hanya satu input redirect yang diizinkan per batch command.' };
              stdinRedirect = target;
            } else {
              if (stdoutRedirect) return { error: 'Hanya satu output redirect yang diizinkan per batch command.' };
              stdoutRedirect = target; appendRedirect = token === '>>';
            }
            index += 1; continue;
          }
          if (redirectStarted) return { error: 'Redirection harus diletakkan setelah argumen perintah.' };
          words.push(token);
        }
        if (!words.length) return { error: 'Setiap sisi pipeline harus berisi nama perintah.' };
        const [command, ...args] = words;
        const validation = validateSafeCommand(command, args, { root: rootPath, hasInput: stageIndex > 0 || Boolean(stdinRedirect) });
        if (validation.error) return validation;
        pipeline.push({ command, args, timeoutMs: validation.timeoutMs });
      }

      const startCommand = pipeline.some(item => item.command === 'npm' && item.args.length === 1 && item.args[0] === 'start');
      if (startCommand && (pipeline.length > 1 || stdoutRedirect || stdinRedirect || mergeStderr)) {
        return { error: 'npm start hanya boleh menjadi langkah terakhir yang berdiri sendiri agar restart tetap terkoordinasi.' };
      }
      const first = pipeline[0];
      const label = segment.join(' ');
      if (pipeline.length === 1 && !stdoutRedirect && !stdinRedirect && !mergeStderr) {
        if (first.command === 'cd') {
          const requested = first.args[0] === '.' ? rootPath : first.args[0] === '~' ? homePath : first.args[0] === '~/ocarliz-bot' ? path.resolve(homePath, 'ocarliz-bot') : null;
          if (!requested || requested !== rootPath) return { error: 'Akses direktori dibatasi ke root repository OCARLIZ BOT. Gunakan cd ~/ocarliz-bot atau cd .' };
          steps.push({ type: 'cd', cwd: rootPath, label: 'cd ' + first.args[0] }); continue;
        }
        if (first.command === 'pwd') { steps.push({ type: 'pwd', label: 'pwd' }); continue; }
        if (first.command === 'ls') { steps.push({ type: 'ls', label: 'ls' }); continue; }
        if (first.command === 'npm' && first.args[0] === 'start') { steps.push({ type: 'restart', label: 'npm start' }); continue; }
      }

      steps.push({
        type: 'run', command: first.command, args: first.args, pipeline,
        stdinRedirect, stdoutRedirect, appendRedirect, mergeStderr,
        substitutions: lexical.substitutions,
        timeoutMs: Math.max(...pipeline.map(item => item.timeoutMs)),
        label
      });
    }
  }

  if (!steps.length) return { error: 'Batch CLI kosong. Tambahkan minimal satu perintah.' };
  if (steps.length > MAX_STEPS) return { error: 'Rangkaian maksimal ' + MAX_STEPS + ' langkah per batch.' };
  const restartIndex = steps.findIndex(step => step.type === 'restart');
  if (restartIndex >= 0 && restartIndex !== steps.length - 1) return { error: 'npm start hanya boleh menjadi langkah terakhir karena akan memulai ulang bot.' };
  return { steps, root: rootPath, home: homePath };
}

async function readSafeProjectFile(root, relativePath) {
  const absolute = safeProjectPath(relativePath, root);
  if (!absolute) throw new Error('Path file berada di luar area baca Owner CLI.');
  const fileInfo = await lstat(absolute);
  if (fileInfo.isSymbolicLink() || !fileInfo.isFile()) throw new Error('Owner CLI hanya boleh membaca file biasa, bukan symlink atau direktori.');
  const realRoot = await realpath(root), realFile = await realpath(absolute);
  const relative = path.relative(realRoot, realFile);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Resolusi file keluar dari root repository.');
  return readFile(realFile);
}

async function writeSafeProjectFile(root, relativePath, value, append = false) {
  const absolute = safeProjectPath(relativePath, root);
  if (!absolute) throw new Error('Path output berada di luar area tulis Owner CLI.');
  const realRoot = await realpath(root), parent = await realpath(path.dirname(absolute));
  const parentRelative = path.relative(realRoot, parent);
  if (parentRelative === '..' || parentRelative.startsWith('..' + path.sep) || path.isAbsolute(parentRelative)) throw new Error('Folder output keluar dari root repository.');
  try {
    const info = await lstat(absolute);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Output menolak symlink atau target yang bukan file biasa.');
    if (!append) throw new Error('Output redirect > tidak menimpa file yang sudah ada. Gunakan >> untuk menambah isi.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await writeFile(absolute, value, { encoding: 'utf8', flag: append ? 'a' : 'wx' });
}

async function runShellCommand(spec, { cwd, root, spawnImpl, killImpl, stdinData } = {}) {
  const { command, args } = spec;
  if (command === 'echo') {
    const noNewline = args[0] === '-n';
    const values = noNewline ? args.slice(1) : args;
    return { code: 0, stdout: values.join(' ') + (noNewline ? '' : '\n'), stderr: '', timedOut: false };
  }
  if (command === 'pwd') return { code: 0, stdout: cwd + '\n', stderr: '', timedOut: false };
  if (command === 'ls') {
    const entries = await readdir(cwd, { withFileTypes: true });
    const names = entries.filter(entry => !entry.name.startsWith('.')).map(entry => entry.name + (entry.isDirectory() ? '/' : '')).sort((a, b) => a.localeCompare(b));
    return { code: 0, stdout: names.join('  ') + '\n', stderr: '', timedOut: false };
  }
  if (command === 'cat') {
    if (!args.length) return { code: 0, stdout: String(stdinData || ''), stderr: '', timedOut: false };
    const chunks = [];
    for (const file of args) chunks.push(await readSafeProjectFile(root, file));
    return { code: 0, stdout: Buffer.concat(chunks).toString('utf8'), stderr: '', timedOut: false };
  }
  return runProcess(command, args, { cwd, timeoutMs: spec.timeoutMs, spawnImpl, killImpl, stdinData });
}

async function runOwnerCliPipeline(step, { cwd, root, spawnImpl, killImpl } = {}) {
  let input;
  if (step.stdinRedirect) input = (await readSafeProjectFile(root, step.stdinRedirect)).toString('utf8');
  let stdout = '', stderr = '';
  for (let index = 0; index < step.pipeline.length; index += 1) {
    const result = await runShellCommand(step.pipeline[index], {
      cwd, root, spawnImpl, killImpl,
      stdinData: index > 0 || input !== undefined ? (input === undefined ? stdout : input) : undefined
    });
    if (result.stdout) stdout = cleanOutput(result.stdout);
    if (result.stderr) {
      stderr = cleanOutput(stderr + result.stderr);
      if (step.mergeStderr) stdout = cleanOutput(stdout + result.stderr);
    }
    if (result.error || result.timedOut || result.code !== 0) return { ...result, code: Number.isInteger(result.code) ? result.code : 1, stdout, stderr };
    input = undefined;
  }
  let redirectedTo = null;
  if (step.stdoutRedirect) {
    await writeSafeProjectFile(root, step.stdoutRedirect, stdout, step.appendRedirect);
    redirectedTo = step.stdoutRedirect + (step.appendRedirect ? ' (append)' : '');
    stdout = '';
  }
  return { code: 0, stdout, stderr, timedOut: false, redirectedTo };
}

async function resolveOwnerCliSubstitutions(step, { root, home, cwd, spawnImpl, killImpl, depth = 0 } = {}) {
  if (!step.substitutions?.length) return step;
  if (depth >= 2) throw new Error('Command substitution dibatasi maksimal dua tingkat.');

  const markerPattern = /\u0001owner-cli-sub-([0-9]+)\u0002/g;
  const referencedIds = new Set();
  for (const spec of step.pipeline || []) {
    for (const arg of spec.args || []) {
      for (const match of String(arg).matchAll(markerPattern)) referencedIds.add(Number(match[1]));
    }
  }
  const substitutions = step.substitutions.filter(item => referencedIds.has(item.id));
  if (!substitutions.length) return { ...step, substitutions: [] };

  const replacements = new Map();
  for (const substitution of substitutions) {
    const nested = parseOwnerCli(substitution.source, { root, home, substitutionDepth: depth + 1 });
    if (nested.error || nested.steps.length !== 1) throw new Error(nested.error || 'Command substitution hanya boleh berisi satu perintah baca.');
    const nestedStep = nested.steps[0], nestedCommands = nestedStep.pipeline || [];
    if (
      nestedStep.type === 'cd' || nestedStep.type === 'restart'
      || nestedStep.stdoutRedirect || nestedStep.stdinRedirect || nestedStep.mergeStderr
      || (nestedCommands.length && nestedCommands.some(item => !isReadOnlyCommandSpec(item)))
      || (!nestedCommands.length && !['pwd', 'ls'].includes(nestedStep.type))
    ) throw new Error('Command substitution hanya mengizinkan perintah baca yang ada dalam allowlist.');

    let nestedOutput = '';
    if (nestedStep.type === 'pwd') nestedOutput = cwd;
    else if (nestedStep.type === 'ls') {
      const entries = await readdir(cwd, { withFileTypes: true });
      nestedOutput = entries.filter(entry => !entry.name.startsWith('.'))
        .map(entry => entry.name + (entry.isDirectory() ? '/' : '')).sort().join('  ');
    } else {
      const expandedNested = await resolveOwnerCliSubstitutions(nestedStep, { root, home, cwd, spawnImpl, killImpl, depth: depth + 1 });
      const result = await runOwnerCliPipeline(expandedNested, { cwd, root, spawnImpl, killImpl });
      if (result.error || result.timedOut || result.code !== 0) {
        throw new Error('Command substitution gagal: ' + (result.error || result.stderr || 'exit code ' + result.code).slice(0, 240));
      }
      nestedOutput = result.stdout;
    }
    replacements.set(substitution.id, String(nestedOutput).replace(/[\r\n]+/g, ' ').trim());
  }

  const pipeline = step.pipeline.map(spec => ({
    ...spec,
    args: spec.args.map(arg => String(arg).replace(markerPattern, (marker, rawId) => {
      const value = replacements.get(Number(rawId));
      return value === undefined ? marker : value;
    }))
  }));
  for (let index = 0; index < pipeline.length; index += 1) {
    const spec = pipeline[index];
    const validation = validateSafeCommand(spec.command, spec.args, {
      root,
      hasInput: index > 0 || Boolean(step.stdinRedirect)
    });
    if (validation.error) throw new Error(validation.error);
    spec.timeoutMs = validation.timeoutMs;
  }
  return {
    ...step,
    pipeline,
    command: pipeline[0].command,
    args: pipeline[0].args,
    timeoutMs: Math.max(...pipeline.map(item => item.timeoutMs))
  };
}

function runProcess(command, args, { cwd, timeoutMs, spawnImpl = spawn, killImpl, stdinData } = {}) {
  return new Promise(resolve => {
    let stdout = '', stderr = '', settled = false, timedOut = false, child;
    try {
      child = spawnImpl(command, args, {
        cwd, env: process.env, shell: false, windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: [stdinData === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe']
      });
    } catch (error) {
      resolve({ code: 127, error: error.message, stdout: '', stderr: '', timedOut: false });
      return;
    }
    let resolveClosed;
    const record = {
      child, closed: false,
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
      resolve({ ...result, stdout: cleanOutput(stdout), stderr: cleanOutput(stderr) });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      signalChildProcess(record, 'SIGTERM', killImpl);
      killTimer = setTimeout(() => {
        if (!settled) signalChildProcess(record, 'SIGKILL', killImpl);
      }, 1500);
      killTimer.unref?.();
    }, timeoutMs);
    timer.unref?.();
    child.once('error', error => finish({ code: 127, error: error.message, timedOut: false }));
    child.once('close', (code, signal) => finish({ code: Number.isInteger(code) ? code : 1, signal, timedOut }));
    if (stdinData !== undefined) child.stdin?.end(String(stdinData));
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

    let executableStep = step;
    try {
      executableStep = await resolveOwnerCliSubstitutions(step, {
        root: parsed.root,
        home: parsed.home,
        cwd,
        spawnImpl: options.spawnImpl,
        killImpl: options.killImpl
      });
    } catch (error) {
      output.push('[ERROR] Command substitution ditolak: ' + String(error.message || error));
      log('warn', { ...stepFields, err: error }, 'Owner CLI command substitution rejected');
      await emitProgress(options, {
        phase: 'step-failed', step: stepIndex + 1, total: parsed.steps.length,
        label: step.label, exitCode: 2, durationMs: Date.now() - stepStartedAt
      }, log);
      return { ok: false, restartRequested: false, text: output.join('\n') };
    }

    let result;
    try {
      result = await runOwnerCliPipeline(executableStep, {
        cwd, root: parsed.root, spawnImpl: options.spawnImpl, killImpl: options.killImpl
      });
    } catch (error) {
      result = { code: 1, error: error.message, stdout: '', stderr: '', timedOut: false };
    }
    const durationMs = Date.now() - stepStartedAt;
    if (result.stdout) output.push(result.stdout.trim());
    if (result.redirectedTo) output.push('[REDIRECT] Output disimpan ke ' + result.redirectedTo + '.');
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

    if (executableStep.command === 'git' && executableStep.args[0] === 'pull') {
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

