import 'dotenv/config';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { z } from 'zod';
import appSettings from '../../config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NEXORA_MARKERS = ['package.json', 'src/cli.js', 'python/nexora_instagram_auth/cli.py'];
const isNexoraInstall = candidate => {
  if (!candidate || typeof candidate !== 'string') return false;
  const resolved = path.resolve(candidate);
  return NEXORA_MARKERS.every(relative => existsSync(path.join(resolved, relative)));
};
const localConfigUrl = new URL('../../config.local.js', import.meta.url);

let privateSettings = {};
if (existsSync(fileURLToPath(localConfigUrl))) {
  const localModule = await import(localConfigUrl.href);
  privateSettings = localModule.default ?? {};
}

const settings = {
  ...appSettings,
  ...privateSettings,
  ai: { ...appSettings.ai, ...(privateSettings.ai ?? {}) },
  weather: { ...appSettings.weather, ...(privateSettings.weather ?? {}) },
  nexoraInstagram: (() => {
    const privateRoot = String(privateSettings.nexoraInstagram?.root ?? '').trim();
    const environmentRoot = String(process.env.NEXORA_INSTAGRAM_ROOT ?? '').trim();
    const candidates = [
      privateRoot,
      environmentRoot,
      path.resolve(ROOT, '../nexora-instagram-cli'),
      path.join(os.homedir(), 'nexora-instagram-cli')
    ].filter(Boolean);
    const detectedRoot = candidates.find(isNexoraInstall) || '';
    const explicitlyEnabled = privateSettings.nexoraInstagram?.enabled === true;
    const explicitlyDisabled = privateSettings.nexoraInstagram?.disabled === true;
    return {
      // A legacy enabled:false does not block discovery. Use disabled:true to opt out.
      enabled: !explicitlyDisabled && (Boolean(detectedRoot) || explicitlyEnabled),
      root: detectedRoot || privateRoot || environmentRoot
    };
  })(),
  logging: { ...appSettings.logging, ...(privateSettings.logging ?? {}) }
};

const settingsSchema = z.object({
  botName: z.string().min(1),
  ownerName: z.string().min(1),
  ownerNumbers: z.array(z.string().regex(/^\d{8,15}$/)).default([]),
  pairingNumber: z.string().default(''),
  prefixes: z.array(z.string().min(1)).min(1),
  timezone: z.string().min(1),
  sessionIds: z.array(z.string().min(1)).min(1),
  authDir: z.string().min(1),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  publicBaseUrl: z.string().url(),
  cloudflareTunnelMode: z.enum(['auto', 'true', 'false']),
  cloudflaredPath: z.string(),
  ai: z.object({
    provider: z.enum(['ollama', 'disabled']),
    apiUrl: z.string().url().or(z.literal('')).default(''),
    apiTimeoutMs: z.number().int().min(1000).max(180000).default(120000),
    tgptEnabled: z.boolean().default(true),
    baseUrl: z.string().url(),
    model: z.string().min(1),
    premiumModel: z.string().default(''),
    premiumContextTokens: z.number().int().min(4096).max(131072).default(32768),
    geminiModel: z.string().min(1),
    geminiPremiumModel: z.string().min(1).default('gemini-2.5-pro'),
    timeoutMs: z.number().int().min(1000).max(180000),
    maxHistory: z.number().int().min(2).max(40)
  }),
  weather: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    location: z.string().min(1)
  }),
  dataDir: z.string().min(1),
  archiveThresholdBytes: z.number().int().min(1024 * 1024),
  workerCount: z.number().int().min(1).max(16),
  checkpointEvery: z.number().int().min(10).max(10000),
  speedtestEnabled: z.boolean(),
  systemInformationEnabled: z.boolean(),
  autoReactionDefault: z.boolean(),
  defaultGroupMuted: z.boolean(),
  welcomeDefault: z.boolean(),
  nexoraInstagram: z.object({ enabled: z.boolean().default(false), root: z.string().default('') }).default({ enabled: false, root: '' }),
  logging: z.object({
    level: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
    pretty: z.boolean(),
    baileysLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  })
});

const parsed = settingsSchema.safeParse(settings);
if (!parsed.success) {
  throw new Error('Invalid config.js/config.local.js: ' + parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; '));
}

const raw = parsed.data;
const pairingNumber = String(raw.pairingNumber || '').replace(/\D/g, '');
if (pairingNumber && !/^\d{8,15}$/.test(pairingNumber)) {
  throw new Error('pairingNumber in config.local.js must contain 8–15 international digits.');
}

const isVercel =
  ['1', 'true'].includes(String(process.env.VERCEL ?? '').toLowerCase())
  || String(process.env.DEPLOYMENT_TARGET ?? '').toLowerCase() === 'vercel';
const resolve = value => path.resolve(ROOT, value);
const freeze = value => Object.freeze(value);

export const config = freeze({
  botName: raw.botName,
  ownerName: raw.ownerName,
  ownerNumbers: freeze(raw.ownerNumbers.map(value => value.replace(/\D/g, ''))),
  prefix: raw.prefixes[0],
  prefixes: freeze([...new Set(raw.prefixes)]),
  timezone: raw.timezone,
  deployment: freeze({ isVercel }),
  pairingNumber,
  sessionIds: freeze([...new Set(raw.sessionIds.map(value => value.trim()).filter(Boolean))]),
  authDir: resolve(raw.authDir),
  host: raw.host,
  port: raw.port,
  publicBaseUrl: raw.publicBaseUrl.replace(/\/$/, ''),
  cloudflareTunnelMode: raw.cloudflareTunnelMode,
  cloudflaredPath: raw.cloudflaredPath.trim(),
  ai: freeze({
    provider: raw.ai.provider,
    apiUrl: String(process.env.OCARLIZ_AI_URL ?? raw.ai.apiUrl).trim().replace(/[/]+$/, ''),
    apiToken: String(process.env.OCARLIZ_AI_TOKEN ?? '').trim(),
    apiTimeoutMs: raw.ai.apiTimeoutMs,
    tgptEnabled: raw.ai.tgptEnabled,
    baseUrl: raw.ai.baseUrl.replace(/\/$/, ''),
    model: raw.ai.model,
    premiumModel: raw.ai.premiumModel.trim(),
    premiumContextTokens: raw.ai.premiumContextTokens,
    // API keys are credentials; read only from GEMINI_API_KEYS / host secrets.
    geminiApiKeys: [...new Set(String(process.env.GEMINI_API_KEYS ?? '').split(/[\s,;]+/).map(value => value.trim()).filter(Boolean))],
    geminiModel: raw.ai.geminiModel,
    geminiPremiumModel: raw.ai.geminiPremiumModel,
    timeoutMs: raw.ai.timeoutMs,
    maxHistory: raw.ai.maxHistory
  }),
  weather: freeze({ ...raw.weather }),
  nexoraInstagram: freeze({ enabled: raw.nexoraInstagram.enabled, root: raw.nexoraInstagram.root.trim() }),
  dataDir: resolve(raw.dataDir),
  archiveThresholdBytes: raw.archiveThresholdBytes,
  workerCount: raw.workerCount,
  checkpointEvery: raw.checkpointEvery,
  speedtestEnabled: raw.speedtestEnabled,
  systemInformationEnabled: raw.systemInformationEnabled,
  autoReactionDefault: raw.autoReactionDefault,
  defaultGroupMuted: raw.defaultGroupMuted,
  welcomeDefault: raw.welcomeDefault,
  logging: freeze({ ...raw.logging })
});

if (!config.ownerNumbers.length) {
  // A missing local owner number should not prevent the dashboard from starting.
  console.warn('[CONFIG] ownerNumbers is empty. Set it in config.local.js before using owner-only commands.');
}
