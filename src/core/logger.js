import pino from 'pino';
import { config } from './config.js';

const redact = {
  paths: ['*.password', '*.token', '*.apiKey', 'authState.creds', 'pairingCode'],
  censor: '[REDACTED]'
};

// Operational log preferences are maintained in config.js/config.local.js.
const usePretty = Boolean(process.stdout.isTTY) && config.logging.pretty;
const transport = usePretty
  ? pino.transport({
      target: 'pino-pretty',
      options: {
        colorize: true,
        levelFirst: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
        ignore: 'pid,hostname',
        singleLine: false,
        messageFormat: '{msg}',
        errorLikeObjectKeys: ['err', 'error']
      }
    })
  : undefined;

export const logger = pino({
  level: config.logging.level,
  redact,
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.isoTime
}, transport);
