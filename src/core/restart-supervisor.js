import { spawn } from 'node:child_process';

const [parentPidValue, nodeBinary, entryFile, cwd, argsJson] = process.argv.slice(2);
const parentPid = Number(parentPidValue);

if (!Number.isInteger(parentPid) || parentPid <= 0 || !nodeBinary || !entryFile || !cwd) {
  process.stderr.write('[OCARLIZ RESTART] Invalid supervisor arguments.\n');
  process.exit(2);
}

let args;
try {
  args = JSON.parse(argsJson || '[]');
  if (!Array.isArray(args) || args.some(value => typeof value !== 'string')) {
    throw new Error('Restart arguments must be an array of strings.');
  }
} catch (error) {
  process.stderr.write('[OCARLIZ RESTART] ' + error.message + '\n');
  process.exit(2);
}

const startedAt = Date.now();
const timer = setInterval(() => {
  if (Date.now() - startedAt > 120000) {
    clearInterval(timer);
    process.stderr.write('[OCARLIZ RESTART] Timed out waiting for the previous instance.\n');
    process.exit(1);
  }

  try {
    process.kill(parentPid, 0);
  } catch (error) {
    if (error.code !== 'ESRCH') return;
    clearInterval(timer);
    const child = spawn(nodeBinary, [entryFile, ...args], {
      cwd,
      env: process.env,
      detached: true,
      stdio: ['ignore', 'inherit', 'inherit']
    });
    child.once('error', startError => {
      process.stderr.write('[OCARLIZ RESTART] ' + startError.message + '\n');
    });
    child.unref();
  }
}, 300);
