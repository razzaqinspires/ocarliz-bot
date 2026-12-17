import { Writable } from 'node:stream';
import pino from 'pino';
import { config } from './config.js';

const redact = {
  paths: ['*.password', '*.token', '*.apiKey', 'authState.creds', 'pairingCode'],
  censor: '[REDACTED]'
};

const colors = {
  10: '\x1b[90m',
  20: '\x1b[34m',
  30: '\x1b[32m',
  40: '\x1b[33m',
  50: '\x1b[31m',
  60: '\x1b[1;31m'
};
const levelNames = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO ',
  40: 'WARN ',
  50: 'ERROR',
  60: 'FATAL'
};

// Small built-in TTY formatter: no pino-pretty dependency or lockfile drift.
const prettyStream = new Writable({
  write(chunk, encoding, callback) {
    try {
      const lines = chunk.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        let entry;
        try { entry = JSON.parse(line); } catch { process.stdout.write(line + '\n'); continue; }
        const level = Number(entry.level) || 30;
        const timestamp = entry.time ? new Date(entry.time).toLocaleTimeString() : new Date().toLocaleTimeString();
        const message = String(entry.msg || '');
        const context = { ...entry };
        delete context.level;
        delete context.time;
        delete context.msg;
        delete context.pid;
        delete context.hostname;
        const details = Object.keys(context).length ? ' ' + JSON.stringify(context) : '';
        const color = colors[level] || '';
        const reset = color ? '\x1b[0m' : '';
        process.stdout.write(`${color}${timestamp} ${levelNames[level] || 'LOG  '} ${message}${details}${reset}\n`);
      }
      callback();
    } catch (error) {
      callback(error);
    }
  }
});

const usePretty = Boolean(process.stdout.isTTY) && config.logging.pretty;
export const logger = pino({
  level: config.logging.level,
  redact,
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.isoTime
}, usePretty ? prettyStream : undefined);
