import { config } from './core/config.js';
import { logger } from './core/logger.js';
import { OcarlizApplication } from './core/application.js';

const app = new OcarlizApplication({ config, logger });
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutdown requested');
  try { await app.close(); process.exitCode = 0; }
  catch (error) { logger.error({ err: error }, 'Shutdown failed'); process.exitCode = 1; }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', error => logger.error({ err: error }, 'Unhandled promise rejection isolated'));
process.on('uncaughtException', error => { logger.fatal({ err: error }, 'Uncaught exception'); void shutdown('uncaughtException'); });

try {
  await app.start();
} catch (error) {
  logger.fatal({ err: error }, 'Ocarliz BOT failed to start');
  await shutdown('startup-error');
}
