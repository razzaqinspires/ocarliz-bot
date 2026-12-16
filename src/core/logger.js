import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: ['*.password', '*.token', '*.apiKey', 'authState.creds', 'pairingCode'],
    censor: '[REDACTED]'
  },
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.isoTime
});
