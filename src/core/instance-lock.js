import { open, mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * On Android, kill(pid, 0) can return EPERM for PIDs hidden from Termux.
 * In that case, inspect the PID through the same `ps` view as the shell.
 */
export async function isProcessRunning(pid, startedAt) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code !== 'EPERM') throw error;

    let stdout;
    try {
      ({ stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'etimes=,comm='], {
        timeout: 3000,
        maxBuffer: 1024
      }));
    } catch (probeError) {
      if (typeof probeError.stdout === 'string') stdout = probeError.stdout;
      else throw new Error('Cannot safely verify process PID ' + pid + ': ' + probeError.message);
    }

    const fields = String(stdout || '').trim().split(/\s+/);
    if (fields.length < 2) return false;
    const elapsedSeconds = Number(fields[0]);
    const command = fields[1].split('/').pop();
    const lockStartedAt = Date.parse(startedAt);
    if (!Number.isFinite(elapsedSeconds) || !Number.isFinite(lockStartedAt)) return false;
    const lockAgeSeconds = Math.max(0, (Date.now() - lockStartedAt) / 1000);
    const sameProcessLifetime = Math.abs(elapsedSeconds - lockAgeSeconds) <= 120;
    return sameProcessLifetime && (command === 'node' || command === 'nodejs');
  }
}

/**
 * Acquire an atomic per-data-directory process lock.
 * Stale locks are reclaimed only when their recorded PID is no longer alive.
 */
export async function acquireInstanceLock(dataDir) {
  await mkdir(dataDir, { recursive: true });
  const lockPath = path.join(dataDir, '.ocarliz.lock');
  const token = randomUUID();

  for (let attempt = 0; attempt < 3; attempt++) {
    let handle;
    try {
      handle = await open(lockPath, 'wx', 0o600);
      await handle.writeFile(JSON.stringify({
        pid: process.pid,
        token,
        startedAt: new Date().toISOString()
      }));
      await handle.sync();
      let releasePromise = null;

      return function releaseInstanceLock() {
        // Concurrent shutdown paths (normal close and watchdog) must await
        // the same cleanup operation rather than letting the second caller
        // exit before the lock file has actually been removed.
        if (releasePromise) return releasePromise;
        releasePromise = (async () => {
          await handle.close().catch(() => {});
          try {
            const current = JSON.parse(await readFile(lockPath, 'utf8'));
            if (current.pid === process.pid && current.token === token) {
              await unlink(lockPath);
            }
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
        })();
        return releasePromise;
      };
    } catch (error) {
      await handle?.close().catch(() => {});
      if (error.code !== 'EEXIST') throw error;

      let owner;
      try {
        owner = JSON.parse(await readFile(lockPath, 'utf8'));
      } catch {
        throw new Error('OCARLIZ instance lock exists but is unreadable. Verify no bot process is running before removing data/.ocarliz.lock.');
      }

      if (await isProcessRunning(owner.pid, owner.startedAt)) {
        throw new Error(`Another OCARLIZ BOT instance is already running (PID ${owner.pid}). Stop it before starting another instance.`);
      }

      await unlink(lockPath).catch(unlinkError => {
        if (unlinkError.code !== 'ENOENT') throw unlinkError;
      });
    }
  }

  throw new Error('Unable to acquire the OCARLIZ instance lock after stale-lock recovery.');
}
