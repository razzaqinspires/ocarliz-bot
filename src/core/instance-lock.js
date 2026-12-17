import { open, mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function isProcessRunning(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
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
      let released = false;

      return async function releaseInstanceLock() {
        if (released) return;
        released = true;
        await handle.close().catch(() => {});
        try {
          const current = JSON.parse(await readFile(lockPath, 'utf8'));
          if (current.pid === process.pid && current.token === token) {
            await unlink(lockPath);
          }
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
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

      if (isProcessRunning(owner.pid)) {
        throw new Error(`Another OCARLIZ BOT instance is already running (PID ${owner.pid}). Stop it before starting another instance.`);
      }

      await unlink(lockPath).catch(unlinkError => {
        if (unlinkError.code !== 'ENOENT') throw unlinkError;
      });
    }
  }

  throw new Error('Unable to acquire the OCARLIZ instance lock after stale-lock recovery.');
}
