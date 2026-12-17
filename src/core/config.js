import 'dotenv/config';
import { z } from 'zod';
import os from 'node:os';
import path from 'node:path';
import appSettings from '../../config.js';

const envSchema = z.object({
  BOT_NAME: z.string().default('Ocarliz BOT'),
  OWNER_NAME: z.string().default('Arifi Razzaq'),
  OWNER_NUMBERS: z.string().default('6283193905842'),
  TIMEZONE: z.string().default('Asia/Jakarta'),
  PAIRING_NUMBER: z.string().default(''),
  VERCEL: z.string().default('false'),
  DEPLOYMENT_TARGET: z.string().default(''),
  SESSION_IDS: z.string().default('primary'),
  AUTH_DIR: z.string().default('./sessions'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3000'),
  CLOUDFLARE_TUNNEL: z.enum(['auto', 'true', 'false']).default('auto'),
  CLOUDFLARED_PATH: z.string().default(''),
  AI_PROVIDER: z.enum(['ollama', 'disabled']).default('ollama'),
  OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().default('llama3.2:3b'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(45000),
  AI_MAX_HISTORY: z.coerce.number().int().min(2).max(40).default(12),
  WEATHER_LATITUDE: z.coerce.number().min(-90).max(90).default(3.5952),
  WEATHER_LONGITUDE: z.coerce.number().min(-180).max(180).default(98.6722),
  WEATHER_LOCATION: z.string().default('Medan'),
  DATA_DIR: z.string().default('./data'),
  ARCHIVE_THRESHOLD_BYTES: z.coerce.number().int().min(1024 * 1024).default(1024 ** 3),
  WORKER_COUNT: z.coerce.number().int().min(1).max(16).default(Math.max(1, Math.min(4, os.availableParallelism?.() ?? os.cpus().length))),
  CHECKPOINT_EVERY: z.coerce.number().int().min(10).max(10000).default(100),
  ENABLE_SPEEDTEST: z.string().default('true'),
  ENABLE_SYSTEMINFORMATION: z.string().default('true'),
  AUTO_REACTION: z.string().default('false'),
  DEFAULT_GROUP_MUTED: z.string().default('true'),
  WELCOME_DEFAULT: z.string().default('true')
}).passthrough();

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error('Invalid environment configuration: ' + parsed.error.issues.map(x => x.path.join('.') + ': ' + x.message).join('; '));
}
const raw = parsed.data;
const isVercel =
  ['1', 'true'].includes(String(raw.VERCEL ?? process.env.VERCEL ?? '').toLowerCase())
  || String(raw.DEPLOYMENT_TARGET ?? '').toLowerCase() === 'vercel';
const configuredPairingNumber = String(raw.PAIRING_NUMBER || '').replace(/\D/g, '');
if (configuredPairingNumber && !/^\d{8,15}$/.test(configuredPairingNumber)) throw new Error('PAIRING_NUMBER must contain 8–15 digits in international format.');
const bool = value => String(value).toLowerCase() === 'true';
const resolve = value => path.resolve(value);

export const config = Object.freeze({
  botName: raw.BOT_NAME,
  ownerName: raw.OWNER_NAME,
  ownerNumbers: raw.OWNER_NUMBERS.split(',').map(x => x.replace(/\D/g, '')).filter(Boolean),
  prefix: appSettings.prefixes[0],
  prefixes: appSettings.prefixes,
  timezone: raw.TIMEZONE,
  deployment: { isVercel },
  pairingNumber: configuredPairingNumber,
  sessionIds: [...new Set(raw.SESSION_IDS.split(',').map(x => x.trim()).filter(Boolean))],
  authDir: resolve(raw.AUTH_DIR),
  host: raw.HOST,
  port: raw.PORT,
  publicBaseUrl: raw.PUBLIC_BASE_URL.replace(/\/$/, ''),
  cloudflareTunnelMode: raw.CLOUDFLARE_TUNNEL,
  cloudflaredPath: raw.CLOUDFLARED_PATH.trim(),
  ai: { provider: raw.AI_PROVIDER, baseUrl: raw.OLLAMA_BASE_URL.replace(/\/$/, ''), model: raw.OLLAMA_MODEL, geminiApiKey: raw.GEMINI_API_KEY.trim(), geminiModel: raw.GEMINI_MODEL.trim(), timeoutMs: raw.AI_TIMEOUT_MS, maxHistory: raw.AI_MAX_HISTORY },
  weather: { latitude: raw.WEATHER_LATITUDE, longitude: raw.WEATHER_LONGITUDE, location: raw.WEATHER_LOCATION },
  dataDir: resolve(raw.DATA_DIR),
  archiveThresholdBytes: raw.ARCHIVE_THRESHOLD_BYTES,
  workerCount: raw.WORKER_COUNT,
  checkpointEvery: raw.CHECKPOINT_EVERY,
  speedtestEnabled: bool(raw.ENABLE_SPEEDTEST),
  systemInformationEnabled: bool(raw.ENABLE_SYSTEMINFORMATION),
  autoReactionDefault: bool(raw.AUTO_REACTION),
  defaultGroupMuted: bool(raw.DEFAULT_GROUP_MUTED),
  welcomeDefault: bool(raw.WELCOME_DEFAULT)
});
