import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from './core/config.js';
import { logger } from './core/logger.js';
import { OcarlizApplication } from './core/application.js';
import { acquireInstanceLock } from './core/instance-lock.js';

let releaseLock;
try {
  releaseLock = await acquireInstanceLock(config.dataDir);
} catch (error) {
  logger.fatal({ err: error }, 'OCARLIZ BOT could not acquire its single-instance lock');
  process.exitCode = 1;
  throw error;
}

const app = new OcarlizApplication({ config, logger });
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutdown requested');
  try {
    await app.close();
    process.exitCode = 0;
  } catch (error) {
    logger.error({ err: error }, 'Shutdown failed');
    process.exitCode = 1;
  } finally {
    await releaseLock().catch(error => {
      logger.error({ err: error }, 'Could not release the OCARLIZ instance lock');
      process.exitCode = 1;
    });
  }
}

let restartPromise = null;

async function restartBot() {
  if (restartPromise) return restartPromise;
  restartPromise = (async () => {
    const managedRuntime = Boolean(
      process.env.pm_id ||
      process.env.PM2_HOME ||
      process.env.INVOCATION_ID ||
      process.env.SUPERVISOR_ENABLED
    );

    if (!managedRuntime && !config.deployment?.isVercel) {
      const supervisorScript = fileURLToPath(new URL('./core/restart-supervisor.js', import.meta.url));
      const supervisor = spawn(process.execPath, [
        supervisorScript,
        String(process.pid),
        process.execPath,
        process.argv[1],
        process.cwd(),
        JSON.stringify(process.argv.slice(2))
      ], {
        cwd: process.cwd(),
        env: process.env,
        detached: true,
        stdio: ['ignore', 'inherit', 'inherit']
      });
      await new Promise((resolve, reject) => {
        supervisor.once('spawn', resolve);
        supervisor.once('error', reject);
      });
      supervisor.unref();
    }

    await shutdown('OWNER_RESTART');
  })();
  return restartPromise;
}
app.requestRestart = restartBot;

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGUSR2', () => void restartBot());
process.on('unhandledRejection', error => logger.error({ err: error }, 'Unhandled promise rejection isolated'));
process.on('uncaughtException', error => {
  logger.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException');
});

try {
  await app.start();
} catch (error) {
  logger.fatal({ err: error }, 'Ocarliz BOT failed to start');
  await shutdown('startup-error');
}
