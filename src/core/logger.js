import { Writable } from 'node:stream';
import { inspect } from 'node:util';
import pino from 'pino';
import { config } from './config.js';

const redact = {
  paths: [
    'password', '*.password', '*.*.password',
    'token', '*.token', '*.*.token',
    'apiKey', '*.apiKey', '*.*.apiKey',
    'api_key', '*.api_key', '*.*.api_key',
    'secret', '*.secret', '*.*.secret',
    'authorization', '*.authorization', '*.*.authorization',
    'cookie', '*.cookie', '*.*.cookie',
    'pairingCode', '*.pairingCode',
    'authState.creds', '*.authState.creds',
    'creds', '*.creds'
  ],
  censor: '[REDACTED]'
};

const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const CONTROL_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

const LEVELS = Object.freeze({
  10: { label: 'TRACE', color: '#8995a7' },
  20: { label: 'DEBUG', color: '#62b6ff' },
  30: { label: 'INFO ', color: '#55e3bd' },
  40: { label: 'WARN ', color: '#ffc66d' },
  50: { label: 'ERROR', color: '#ff718b' },
  60: { label: 'FATAL', color: '#ff3f65' }
});

const COMPONENTS = Object.freeze({
  startup: '#8ee5ff',
  whatsapp: '#63e6be',
  'owner-cli': '#d6a1ff',
  nexora: '#9eabff',
  database: '#7dd3fc',
  workers: '#f4bd72',
  plugins: '#80dfaa',
  ai: '#e1a0e9',
  network: '#76caff',
  system: '#a9b4c4',
  application: '#8ee5ff'
});

function ansi(hex, enabled) {
  if (!enabled) return '';
  const value = String(hex || '#d9e3ef').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return '';
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return '\u001b[38;2;' + red + ';' + green + ';' + blue + 'm';
}

function paint(value, hex, enabled) {
  if (!enabled) return String(value);
  return ansi(hex, true) + String(value) + '\u001b[0m';
}

function gradientWord(value, enabled) {
  const palette = ['#61e6ff', '#6bc6ff', '#8ca8ff', '#b18cff', '#e18bda', '#71e8cf'];
  return [...String(value)].map((character, index) => paint(character, palette[index % palette.length], enabled)).join('');
}

function formatTimestamp(epochMs, timezone) {
  const date = new Date(Number(epochMs) || Date.now());
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone || 'UTC',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return values.day + ' ' + values.month + ' ' + values.year + ' ' +
    values.hour + ':' + values.minute + ':' + values.second + '.' + values.fractionalSecond;
}

function inferComponent(entry, message) {
  const explicit = String(entry.component || entry.module || entry.subsystem || '').toLowerCase();
  if (explicit) {
    if (explicit.includes('owner') || explicit.includes('cli')) return 'owner-cli';
    if (explicit.includes('nexora') || explicit.includes('instagram')) return 'nexora';
    if (explicit.includes('whatsapp') || explicit.includes('socket') || explicit.includes('baileys')) return 'whatsapp';
    if (explicit.includes('database') || explicit.includes('db') || explicit.includes('store')) return 'database';
    if (explicit.includes('worker') || explicit.includes('policy')) return 'workers';
    if (explicit.includes('plugin') || explicit.includes('command')) return 'plugins';
    if (explicit.includes('ai') || explicit.includes('gemini') || explicit.includes('ollama')) return 'ai';
    if (explicit.includes('network') || explicit.includes('http') || explicit.includes('tunnel')) return 'network';
    return explicit.slice(0, 18);
  }

  const value = String(message || '').toLowerCase();
  if (/owner cli|owner-requested|sandbox command/.test(value)) return 'owner-cli';
  if (/nexora|instagram engine/.test(value)) return 'nexora';
  if (/whatsapp|socket|pairing|baileys|session/.test(value)) return 'whatsapp';
  if (/database|json database|sqlite|postgres|storage/.test(value)) return 'database';
  if (/worker|policy manager|thread/.test(value)) return 'workers';
  if (/plugin|command registry|hot reload/.test(value)) return 'plugins';
  if (/gemini|ollama|tgpt|ai provider|relationship/.test(value)) return 'ai';
  if (/http|server|tunnel|network|request/.test(value)) return 'network';
  if (/start|shutdown|initialized|fatal|boot/.test(value)) return 'startup';
  return 'system';
}

function safeValue(value) {
  if (typeof value === 'string') {
    const clean = value.replace(ANSI_PATTERN, '').replace(CONTROL_PATTERN, ' ');
    return JSON.stringify(clean.length > 240 ? clean.slice(0, 237) + '…' : clean);
  }
  return inspect(value, {
    colors: false,
    depth: 2,
    compact: true,
    breakLength: Infinity,
    maxArrayLength: 12,
    maxStringLength: 240,
    getters: false
  }).replace(ANSI_PATTERN, '').replace(CONTROL_PATTERN, ' ');
}

function fieldText(key, value, enabled) {
  const label = paint(key, '#8fa4ba', enabled);
  const rendered = safeValue(value);
  const valueColor = typeof value === 'number' ? '#8dd9ff'
    : typeof value === 'boolean' ? '#9be6b1'
      : '#c3cfdd';
  return label + '=' + paint(rendered, valueColor, enabled);
}

export function formatPrettyLine(entry, { color = false, timezone = 'UTC' } = {}) {
  const level = Number(entry.level) || 30;
  const levelStyle = LEVELS[level] || { label: 'LOG  ', color: '#c3cfdd' };
  const message = String(entry.msg || 'Log event').replace(ANSI_PATTERN, '').replace(CONTROL_PATTERN, ' ');
  const component = inferComponent(entry, message);
  const componentColor = COMPONENTS[component] || '#b6c3d5';
  const timestamp = paint(formatTimestamp(entry.time, timezone), '#7f91a7', color);
  const app = gradientWord('OCARLIZ', color);
  const levelLabel = paint(levelStyle.label, levelStyle.color, color);
  const componentLabel = paint(component.toUpperCase().replace(/-/g, ' '), componentColor, color);
  const messageColor = level >= 50 ? '#ff9cab' : level === 40 ? '#ffd68b' : '#e6edf5';
  const messageText = paint(message, messageColor, color);

  const ignored = new Set(['level', 'time', 'msg', 'pid', 'hostname', 'app', 'component', 'module', 'subsystem', 'err']);
  const fields = Object.entries(entry)
    .filter(([key, value]) => !ignored.has(key) && value !== undefined && value !== null)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => fieldText(key, value, color));

  const head = timestamp + '  ' + app + '  ' + levelLabel + '  ' + componentLabel + '  ' + messageText;
  const output = [head + (fields.length ? '  ' + fields.join('  ') : '')];

  if (entry.err && typeof entry.err === 'object') {
    const errorName = String(entry.err.type || entry.err.name || 'Error');
    const errorMessage = String(entry.err.message || entry.err.msg || '').replace(ANSI_PATTERN, '').replace(CONTROL_PATTERN, ' ');
    output.push('  ' + paint('↳ ' + errorName + ': ' + errorMessage, levelStyle.color, color));
    if (level >= 50 && entry.err.stack) {
      const stack = String(entry.err.stack).replace(ANSI_PATTERN, '').split('\n').slice(1, 7);
      for (const line of stack) output.push('    ' + paint(line.trim(), '#7f91a7', color));
    }
  }

  return output.join('\n');
}

const forceColor = ['1', '2', '3'].includes(process.env.FORCE_COLOR);
const usePretty = Boolean(config.logging.pretty) && (Boolean(process.stdout.isTTY) || forceColor);
const colorEnabled = !process.env.NO_COLOR && process.env.FORCE_COLOR !== '0' &&
  (Boolean(process.stdout.isTTY) || forceColor);
const timezone = config.timezone || 'UTC';

const prettyStream = new Writable({
  write(chunk, encoding, callback) {
    try {
      const lines = chunk.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        let entry;
        try { entry = JSON.parse(line); }
        catch {
          process.stdout.write(paint(line, '#c3cfdd', colorEnabled) + '\n');
          continue;
        }
        process.stdout.write(formatPrettyLine(entry, { color: colorEnabled, timezone }) + '\n');
      }
      callback();
    } catch (error) {
      callback(error);
    }
  }
});

export const logger = pino({
  level: config.logging.level,
  redact,
  base: { app: 'ocarliz-bot' },
  timestamp: pino.stdTimeFunctions.epochTime,
  serializers: { err: pino.stdSerializers.err }
}, usePretty ? prettyStream : undefined);
