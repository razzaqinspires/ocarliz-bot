import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from './core/config.js';
import { logger } from './core/logger.js';
import { OcarlizApplication } from './core/application.js';
import { acquireInstanceLock } from './core/instance-lock.js';
import { stopOwnerCliProcesses } from './services/owner-cli.js';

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
let shutdownPromise = null;
let forceExitPromise = null;
let shutdownWatchdog = null;

function exitCodeForSignal(signal) {
  if (signal === 'SIGINT') return 130;
  if (signal === 'SIGTERM') return 143;
  if (signal === 'OWNER_RESTART') return 0;
  return 1;
}

function flushLogger() {
  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(fallback);
      resolve();
    };
    const fallback = setTimeout(finish, 500);
    try {
      if (typeof logger.flush === 'function') logger.flush(finish);
      else finish();
    } catch {
      finish();
    }
  });
}

async function forceShutdown(reason, exitCode = 1) {
  if (forceExitPromise) return forceExitPromise;
  if (shutdownWatchdog) clearTimeout(shutdownWatchdog);
  shutdownWatchdog = null;

  forceExitPromise = (async () => {
    logger.fatal({ reason, exitCode }, 'Forcing OCARLIZ shutdown after graceful cleanup did not finish');
    try {
      await stopOwnerCliProcesses({ graceMs: 200 });
    } catch (error) {
      logger.error({ err: error }, 'Could not fully stop Owner CLI child processes during forced shutdown');
    }
    try {
      await releaseLock?.();
    } catch (error) {
      logger.error({ err: error }, 'Could not release the OCARLIZ instance lock during forced shutdown');
    }
    await flushLogger();
    process.exit(exitCode);
  })();

  return forceExitPromise;
}

async function shutdown(signal) {
  const requestedExitCode = exitCodeForSignal(signal);
  if (shutdownPromise) {
    // A second interrupt means the graceful path is stuck or the operator
    // explicitly wants it to stop now. Release our lock and exit safely.
    void forceShutdown('repeated shutdown signal: ' + signal, requestedExitCode || 1);
    return shutdownPromise;
  }

  shuttingDown = true;
  logger.info({ signal }, 'Shutdown requested');
  shutdownWatchdog = setTimeout(() => {
    void forceShutdown('graceful shutdown exceeded 15 seconds', requestedExitCode || 1);
  }, 15_000);

  shutdownPromise = (async () => {
    let exitCode = requestedExitCode;

    try {
      const childReport = await stopOwnerCliProcesses({ graceMs: 2000 });
      if (childReport.remaining > 0) {
        logger.error(childReport, 'Some Owner CLI child process groups did not exit after SIGKILL');
        exitCode = 1;
      }
    } catch (error) {
      logger.error({ err: error }, 'Owner CLI child-process cleanup failed');
      exitCode = 1;
    }

    try {
      await app.close();
    } catch (error) {
      logger.error({ err: error }, 'Application shutdown completed with errors');
      exitCode = 1;
    }

    try {
      await releaseLock();
    } catch (error) {
      logger.error({ err: error }, 'Could not release the OCARLIZ instance lock');
      exitCode = 1;
    }

    if (shutdownWatchdog) clearTimeout(shutdownWatchdog);
    shutdownWatchdog = null;
    await flushLogger();
    process.exit(exitCode);
  })();

  return shutdownPromise;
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

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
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
