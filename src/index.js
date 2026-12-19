import { spawn } from 'node:child_process';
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
      const entry = process.argv[1];
      const args = process.argv.slice(2);
      const supervisorSource = [
        "const { spawn } = require('node:child_process');",
        "const [pidText, nodeBinary, entryFile, cwd, argsJson] = process.argv.slice(1);",
        "const parentPid = Number(pidText);",
        "const startedAt = Date.now();",
        "const timer = setInterval(() => {",
        "  if (Date.now() - startedAt > 120000) { clearInterval(timer); process.exit(1); }",
        "  try { process.kill(parentPid, 0); }",
        "  catch (error) {",
        "    if (error.code !== 'ESRCH') return;",
        "    clearInterval(timer);",
        "    const args = JSON.parse(argsJson);",
        "    const child = spawn(nodeBinary, [entryFile, ...args], { cwd, env: process.env, detached: true, stdio: ['ignore', 'inherit', 'inherit'] });",
        "    child.once('error', startError => process.stderr.write('[OCARLIZ RESTART] ' + startError.message + '\\n'));",
        "    child.unref();",
        "  }",
        "}, 300);"
      ].join('\\n');

      const supervisor = spawn(process.execPath, [
        '-e',
        supervisorSource,
        String(process.pid),
        process.execPath,
        entry,
        process.cwd(),
        JSON.stringify(args)
      ], {
        cwd: process.cwd(),
        env: process.env,
        detached: true,
        stdio: ['ignore', 'inherit', 'inherit']
      });
      supervisor.once('error', error => logger.error({ err: error }, 'Could not start restart supervisor'));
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
