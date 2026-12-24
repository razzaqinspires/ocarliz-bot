import { Writable } from 'node:stream';
import pino from 'pino';
import { config } from './config.js';

const redact = {
  paths: ['*.password', '*.token', '*.apiKey', 'authState.creds', 'pairingCode'],
  censor: '[REDACTED]'
};
const RESET = '\x1b[0m';
const colors = {
  10: '\x1b[38;2;145;160;180m',
  20: '\x1b[38;2;90;190;245m',
  30: '\x1b[38;2;100;225;180m',
  40: '\x1b[38;2;255;190;85m',
  50: '\x1b[38;2;255;105;125m',
  60: '\x1b[1;38;2;255;65;105m'
};
const levelNames = { 10: 'TRACE', 20: 'DEBUG', 30: 'INFO ', 40: 'WARN ', 50: 'ERROR', 60: 'FATAL' };

function spectrum(value) {
  const chars = [...String(value)];
  const denominator = Math.max(chars.length - 1, 1);
  return chars.map((char, index) => {
    const hue = (index / denominator) * 300;
    const chroma = 0.92;
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const rgb = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0]
      : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma]
        : hue < 300 ? [x, 0, chroma] : [chroma, 0, x];
    const r = Math.round(rgb[0] * 255), g = Math.round(rgb[1] * 255), b = Math.round(rgb[2] * 255);
    return '\x1b[38;2;' + r + ';' + g + ';' + b + 'm' + char + RESET;
  }).join('');
}

const prettyStream = new Writable({
  write(chunk, encoding, callback) {
    try {
      const lines = chunk.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        let entry;
        try { entry = JSON.parse(line); } catch { process.stdout.write(line + '\n'); continue; }
        const level = Number(entry.level) || 30;
        const timestamp = entry.time ? new Date(entry.time).toLocaleTimeString() : new Date().toLocaleTimeString();
        const message = String(entry.msg || '')
          .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
          .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
          .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '');
        const context = { ...entry };
        delete context.level; delete context.time; delete context.msg; delete context.pid; delete context.hostname;
        const details = Object.keys(context).length
          ? ' ' + JSON.stringify(context)
            .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
            .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
            .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '')
          : '';
        const color = colors[level] || '';
        const label = spectrum('[OCARLIZ]');
        const timeColor = '\x1b[38;2;115;175;205m';
        const detailColor = '\x1b[38;2;175;190;205m';
        process.stdout.write(timeColor + timestamp + RESET + ' ' + label + ' '
          + color + (levelNames[level] || 'LOG  ') + RESET + ' ' + message
          + (details ? detailColor + details + RESET : '') + '\n');
      }
      callback();
    } catch (error) {
      callback(error);
    }
  }
});

const colorAllowed = process.env.NO_COLOR === undefined || process.env.NO_COLOR === '';
const usePretty = colorAllowed
  && (Boolean(process.stdout.isTTY) || Boolean(process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0'))
  && config.logging.pretty;

export const logger = pino({
  level: config.logging.level,
  redact,
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.isoTime
}, usePretty ? prettyStream : undefined);
