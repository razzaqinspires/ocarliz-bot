import pino from 'pino';

const level = process.env.LOG_LEVEL || 'info';
const redact = {
  paths: ['*.password', '*.token', '*.apiKey', 'authState.creds', 'pairingCode'],
  censor: '[REDACTED]'
};

// Pretty, readable ANSI output for interactive terminals; structured JSON in hosted logs.
const usePretty = Boolean(process.stdout.isTTY) && process.env.LOG_PRETTY !== 'false';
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
  level,
  redact,
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.isoTime
}, transport);
