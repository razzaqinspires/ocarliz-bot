import os from 'node:os';

const cpuCount = os.availableParallelism?.() ?? os.cpus().length;

/**
 * OCARLIZ BOT operational configuration.
 *
 * Keep non-secret settings here. Private local overrides belong in
 * config.local.js (gitignored). API keys and passwords belong in .env.
 */
export default Object.freeze({
  botName: 'Ocarliz BOT',
  ownerName: 'Owner',
  // Set the real owner number in config.local.js; do not publish phone numbers.
  ownerNumbers: Object.freeze([]),
  // Optional pairing number. Leave empty to use the interactive Termux prompt.
  pairingNumber: '',

  prefixes: Object.freeze(['.', '!', '#', '/']),
  timezone: 'Asia/Jakarta',

  sessionIds: Object.freeze(['primary']),
  authDir: './sessions',

  host: '0.0.0.0',
  port: 3000,
  publicBaseUrl: 'http://localhost:3000',
  cloudflareTunnelMode: 'auto',
  cloudflaredPath: '',

  ai: Object.freeze({
    provider: 'ollama',
    apiUrl: '',
    apiTimeoutMs: 120000,
    tgptEnabled: true,
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2:3b',
    // Optional dedicated local model for Premium AI; empty uses Gemini Pro.
    premiumModel: '',
    premiumContextTokens: 32768,
    geminiModel: 'gemini-2.5-flash',
    geminiPremiumModel: 'gemini-2.5-pro',
    timeoutMs: 45000,
    maxHistory: 12
  }),

  weather: Object.freeze({
    latitude: 3.5952,
    longitude: 98.6722,
    location: 'Medan'
  }),

  dataDir: './data',
  archiveThresholdBytes: 1024 ** 3,
  workerCount: Math.max(1, Math.min(4, cpuCount)),
  checkpointEvery: 100,

  speedtestEnabled: true,
  systemInformationEnabled: true,
  autoReactionDefault: false,
  defaultGroupMuted: true,
  welcomeDefault: true,

  logging: Object.freeze({
    level: 'info',
    pretty: true,
    baileysLevel: 'silent'
  })
});
