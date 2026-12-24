import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const NEXORA_REPOSITORY = 'razzaqinspires/nexora-instagram-cli';
export const DEFAULT_NEXORA_ENGINE_REF = '695e1898d9204712e8351bd6087b90300719f54d';
export const NEXORA_ENGINE_ROOT = './data/nexora/engine';
export const MAX_ARCHIVE_BYTES = 40 * 1024 * 1024;
export const REQUIRED_NEXORA_ENGINE_FILES = Object.freeze(['package.json', 'package-lock.json', 'src/cli.js', 'src/terminal-logger.js', 'src/python-instagram-provider.js', 'src/instagram-watermark.js', 'python/requirements.txt', 'python/auth_fallback.py', 'python/nexora_instagram_auth/cli.py', 'assets/xarvionex-lockup.png', 'assets/fonts/SpaceGrotesk-SemiBold.ttf', 'assets/fonts/SpaceGrotesk-OFL.txt', 'tests/instagram-watermark.test.js', 'tests/python-instagram-provider.test.js']);

export function validateNexoraEngineRef(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{40}$/i.test(value)) throw new TypeError('NEXORA_ENGINE_REF must be a full 40-character commit SHA.');
  return value.toLowerCase();
}
export function buildNexoraArchiveUrl(ref = DEFAULT_NEXORA_ENGINE_REF) {
  return 'https://codeload.github.com/' + NEXORA_REPOSITORY + '/tar.gz/' + validateNexoraEngineRef(ref);
}
export function validateArchiveEntries(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('NEXORA source archive is empty.');
  let prefix = '';
  for (const entry of entries) {
    if (typeof entry !== 'string' || !entry || entry.includes('\\') || entry.startsWith('/')) throw new Error('NEXORA archive contains an invalid path.');
    const normalized = entry.endsWith('/') ? entry.slice(0, -1) : entry;
    const parts = normalized.split('/');
    if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('NEXORA archive contains a path traversal entry.');
    if (!prefix) {
      prefix = parts[0];
      if (!prefix.startsWith('nexora-instagram-cli-')) throw new Error('NEXORA archive has an unexpected top-level directory.');
    } else if (parts[0] !== prefix) throw new Error('NEXORA archive contains files outside its source directory.');
    const lower = parts.join('/').toLowerCase();
    if (parts.includes('auth_ig') || parts.includes('sessions') || parts.includes('data')
      || parts.some(part => part === '.env' || (part.startsWith('.env.') && part !== '.env.example'))
      || /(?:^|\/)[^/]+\.(?:session(?:\.[^/]*)?|cookie|cookies|token|tokens|db|sqlite|sqlite3|pem|key|p12|pfx)$/i.test(lower)) {
      throw new Error('NEXORA archive contains a private session, secret, or runtime-data path.');
    }
  }
  return prefix;
}
export function isNexoraEngineComplete(root, fileExists = fs.existsSync) {
  return REQUIRED_NEXORA_ENGINE_FILES.every(relative => fileExists(path.join(root, relative)));
}
export function findExistingNexoraEngineRoot(projectRoot, fileExists = fs.existsSync, environment = process.env) {
  const candidate = findNexoraEngineCandidateRoot(projectRoot, fileExists, environment);
  return candidate && isNexoraEngineComplete(candidate, fileExists) ? candidate : null;
}

export function findNexoraEngineCandidateRoot(projectRoot, fileExists = fs.existsSync, environment = process.env) {
  const configuredRoot = String(environment.NEXORA_INSTAGRAM_ROOT ?? '').trim();
  if (configuredRoot) return path.isAbsolute(configuredRoot) ? configuredRoot : path.resolve(projectRoot, configuredRoot);
  const candidates = [...new Set([
    path.resolve(projectRoot, NEXORA_ENGINE_ROOT),
    path.resolve(projectRoot, '../nexora-instagram-cli')
  ])];
  const existing = candidates.filter(root => (
    fileExists(path.join(root, 'package.json')) ||
    fileExists(path.join(root, 'auth_ig', 'instagrapi-settings.json'))
  ));
  const withSession = existing.find(root => fileExists(path.join(root, 'auth_ig', 'instagrapi-settings.json')));
  return withSession || existing[0] || null;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: options.cwd, env: process.env, encoding: 'utf8', stdio: 'inherit', timeout: options.timeout || 600000, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed with exit code ' + (result.status ?? 'unknown') + '.');
}
function findPython() {
  const configured = String(process.env.NEXORA_PYTHON ?? '').trim();
  const candidates = configured ? [configured] : (process.platform === 'win32' ? ['py', 'python'] : ['python3.13', 'python3.12', 'python3.11', 'python3', 'python']);
  for (const command of candidates) {
    const prefix = command === 'py' ? ['-3'] : [];
    const result = spawnSync(command, [...prefix, '-c', 'import sys; print(sys.version_info[:2])'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
    if (result.status !== 0) continue;
    const match = String(result.stdout ?? '').match(/\((\d+),\s*(\d+)\)/);
    if (match && (Number(match[1]) > 3 || (Number(match[1]) === 3 && Number(match[2]) >= 11))) return { command, prefix };
  }
  throw new Error('Python 3.11+ is required. Install it or set NEXORA_PYTHON to its executable.');
}
async function assertNoSymlink(target, label) {
  try {
    const stat = await fsp.lstat(target);
    if (stat.isSymbolicLink()) throw new Error(label + ' must not be a symbolic link.');
    return stat;
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function downloadArchive(url, destination, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Node.js fetch is unavailable; use Node.js 22 or newer.');
  const response = await fetchImpl(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'ocarliz-nexora-engine-installer' }, signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error('NEXORA source download failed with HTTP ' + response.status + '.');
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_ARCHIVE_BYTES) throw new Error('NEXORA source archive exceeds the 40 MiB safety limit.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_ARCHIVE_BYTES) throw new Error('NEXORA source archive is empty or exceeds the 40 MiB safety limit.');
  await fsp.writeFile(destination, bytes, { flag: 'wx', mode: 0o600 });
}
function inspectArchive(archivePath, extractionPath) {
  const listing = spawnSync('tar', ['-tzf', archivePath], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  if (listing.error) throw new Error('The tar utility is required to extract the NEXORA source archive.');
  if (listing.status !== 0) throw new Error('NEXORA source archive could not be read.');
  validateArchiveEntries(listing.stdout.split(/\r?\n/).filter(Boolean));
  const verbose = spawnSync('tar', ['-tvzf', archivePath], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  if (verbose.status !== 0) throw new Error('NEXORA source archive metadata could not be inspected.');
  if (verbose.stdout.split(/\r?\n/).some(line => /^[lh]/.test(line))) throw new Error('NEXORA source archive contains a link entry; refusing extraction.');
  run('tar', ['-xzf', archivePath, '-C', extractionPath, '--strip-components=1', '--no-same-owner', '--no-same-permissions'], { timeout: 120000 });
}
async function ensureSafeDirectoryChain(root, relativeDirectory) {
  let current = root;
  for (const segment of relativeDirectory.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      const stat = await fsp.lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('NEXORA source directory contains a non-directory or symbolic link.');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await fsp.mkdir(current, { mode: 0o700 });
    }
  }
}

export async function installMissingEngineFiles(targetRoot, sourceRoot) {
  const rootStat = await assertNoSymlink(targetRoot, 'NEXORA engine directory');
  if (!rootStat?.isDirectory()) throw new Error('NEXORA engine directory must exist before repairing missing files.');
  let copied = 0;
  for (const relative of REQUIRED_NEXORA_ENGINE_FILES) {
    const source = path.join(sourceRoot, relative);
    const sourceStat = await fsp.lstat(source).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!sourceStat?.isFile() || sourceStat.isSymbolicLink()) throw new Error('Verified NEXORA archive is missing a required regular file: ' + relative);
    const destination = path.join(targetRoot, relative);
    const parent = path.dirname(destination);
    await ensureSafeDirectoryChain(targetRoot, path.relative(targetRoot, parent));
    try {
      const destinationStat = await fsp.lstat(destination);
      if (!destinationStat.isFile() || destinationStat.isSymbolicLink()) throw new Error('Existing NEXORA path is not a regular file: ' + relative);
      continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await fsp.copyFile(source, destination, fs.constants.COPYFILE_EXCL);
    copied += 1;
  }
  return copied;
}


export const MANAGED_NEXORA_ENGINE_FILES = Object.freeze(['src/cli.js', 'src/terminal-logger.js']);

export async function updateManagedEngineFiles(targetRoot, sourceRoot) {
  const rootStat = await assertNoSymlink(targetRoot, 'NEXORA engine directory');
  if (!rootStat?.isDirectory()) throw new Error('NEXORA engine directory must exist before updating managed source files.');
  const updated = [];
  const backups = [];
  for (const relative of MANAGED_NEXORA_ENGINE_FILES) {
    const source = path.join(sourceRoot, relative);
    const sourceStat = await fsp.lstat(source).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (!sourceStat?.isFile() || sourceStat.isSymbolicLink()) throw new Error('Trusted NEXORA archive is missing a managed regular source file: ' + relative);
    const destination = path.join(targetRoot, relative);
    await ensureSafeDirectoryChain(targetRoot, path.relative(targetRoot, path.dirname(destination)));
    const destinationStat = await fsp.lstat(destination).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    if (destinationStat && (!destinationStat.isFile() || destinationStat.isSymbolicLink())) {
      throw new Error('Refusing to update a non-regular NEXORA managed path: ' + relative);
    }
    if (!destinationStat) {
      await fsp.copyFile(source, destination, fs.constants.COPYFILE_EXCL);
      updated.push(relative);
      continue;
    }
    const [oldBytes, newBytes] = await Promise.all([fsp.readFile(destination), fsp.readFile(source)]);
    if (oldBytes.equals(newBytes)) continue;
    const backup = destination + '.backup-before-nexora-' + Date.now() + '-' + process.pid;
    await fsp.copyFile(destination, backup, fs.constants.COPYFILE_EXCL);
    backups.push(backup);
    const temporary = destination + '.tmp-' + process.pid + '-' + Date.now();
    try {
      await fsp.copyFile(source, temporary, fs.constants.COPYFILE_EXCL);
      await fsp.rename(temporary, destination);
    } catch (error) {
      await fsp.rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
    updated.push(relative);
  }
  return { updated, backups };
}

async function ensureEngineSource(projectRoot, target, ref, fetchImpl) {
  const targetStat = await assertNoSymlink(target, 'NEXORA engine directory');
  if (targetStat && !targetStat.isDirectory()) throw new Error('NEXORA engine path exists but is not a directory; it was not changed.');
  const updateManagedSource = process.env.NEXORA_UPDATE_MANAGED_SOURCE === '1';
  if (targetStat && isNexoraEngineComplete(target) && !updateManagedSource) {
    console.log('[NEXORA] Existing complete engine detected; source files and user data were left untouched.');
    console.log('[NEXORA] Set NEXORA_UPDATE_MANAGED_SOURCE=1 to refresh managed CLI source files; existing files will be backed up first.');
    return;
  }
  const parent = path.dirname(target);
  await fsp.mkdir(parent, { recursive: true });
  const parentStat = await fsp.lstat(parent);
  if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) throw new Error('NEXORA data directory must be a regular directory.');
  const staging = await fsp.mkdtemp(path.join(parent, '.nexora-engine-setup-'));
  const extraction = path.join(staging, 'source');
  const archive = path.join(staging, 'source.tar.gz');
  try {
    await fsp.mkdir(extraction);
    console.log('[NEXORA] Fetching source snapshot ' + ref + ' (without .git history).');
    await downloadArchive(buildNexoraArchiveUrl(ref), archive, fetchImpl);
    inspectArchive(archive, extraction);
    if (!isNexoraEngineComplete(extraction)) throw new Error('Downloaded NEXORA source is missing required engine files.');
    if (targetStat) {
      const copied = await installMissingEngineFiles(target, extraction);
      if (updateManagedSource) {
        const refreshed = await updateManagedEngineFiles(target, extraction);
        console.log('[NEXORA] Managed CLI source refreshed: ' + (refreshed.updated.join(', ') || 'already current') + '. Backups: ' + (refreshed.backups.length ? refreshed.backups.join(', ') : 'none needed') + '.');
      }
      if (!isNexoraEngineComplete(target)) throw new Error('NEXORA engine repair did not produce a complete source tree.');
      console.log('[NEXORA] Existing engine repaired/updated. Missing files added: ' + copied + '. User configuration, session, queue, media, and runtime data were not changed.');
    } else {
      await fsp.rename(extraction, target);
      console.log('[NEXORA] Source installed at ' + path.relative(projectRoot, target) + '.');
    }
  } finally { await fsp.rm(staging, { recursive: true, force: true }); }
}
async function installRuntimeDependencies(engineRoot) {
  console.log('[NEXORA] Installing pinned Node.js dependencies.');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: engineRoot });
  const python = findPython();
  const venvRoot = path.join(engineRoot, '.venv');
  const venvStat = await assertNoSymlink(venvRoot, 'NEXORA Python virtual environment');
  if (venvStat && !venvStat.isDirectory()) throw new Error('NEXORA .venv path exists but is not a directory.');
  const venvPython = process.platform === 'win32' ? path.join(venvRoot, 'Scripts', 'python.exe') : path.join(venvRoot, 'bin', 'python');
  if (!fs.existsSync(venvPython)) run(python.command, [...python.prefix, '-m', 'venv', venvRoot], { cwd: engineRoot });
  console.log('[NEXORA] Installing pinned Python requirements (instagrapi 3.2.26).');
  run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '-r', path.join(engineRoot, 'python', 'requirements.txt')], { cwd: engineRoot });
}
export async function setupNexoraEngine({ projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ref = process.env.NEXORA_ENGINE_REF || DEFAULT_NEXORA_ENGINE_REF, fetchImpl = globalThis.fetch } = {}) {
  const commit = validateNexoraEngineRef(ref);
  const configuredRoot = String(process.env.NEXORA_INSTAGRAM_ROOT ?? '').trim();
  const existingRoot = findExistingNexoraEngineRoot(projectRoot);
  const candidateRoot = findNexoraEngineCandidateRoot(projectRoot);
  const engineRoot = existingRoot || candidateRoot || (configuredRoot
    ? (path.isAbsolute(configuredRoot) ? configuredRoot : path.resolve(projectRoot, configuredRoot))
    : path.resolve(projectRoot, NEXORA_ENGINE_ROOT));
  if (existingRoot) console.log('[NEXORA] Reusing complete local engine at ' + engineRoot + '.');
  else if (candidateRoot) console.log('[NEXORA] Existing engine is incomplete; preserving its session and adding only missing source files.');
  await ensureEngineSource(projectRoot, engineRoot, commit, fetchImpl);
  if (process.env.NEXORA_SKIP_RUNTIME_INSTALL === '1') {
    console.log('[NEXORA] Runtime dependency installation skipped by explicit owner setting.');
  } else {
    await installRuntimeDependencies(engineRoot);
  }
  console.log('[NEXORA] Setup completed. No Instagram login, queue operation, download, or publication was started.');
  return engineRoot;
}
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  setupNexoraEngine().catch(error => { console.error('[NEXORA SETUP ERROR]', error.message || error); process.exitCode = 1; });
}
