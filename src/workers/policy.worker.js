import { parentPort, threadId } from 'node:worker_threads';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function commandPolicy(plugin) {
  const caps = new Set(plugin.capabilities || []);
  let seconds = 3;
  let reason = 'lightweight';
  if (caps.has('network')) { seconds = 14; reason = 'external-network'; }
  if (caps.has('render')) { seconds = Math.max(seconds, 7); reason = 'media-rendering'; }
  if (caps.has('group-mutation')) { seconds = Math.max(seconds, 10); reason = 'group-mutation'; }
  if (caps.has('database-heavy')) { seconds = Math.max(seconds, 6); reason = 'database-heavy'; }
  if (caps.has('ai')) { seconds = Math.max(seconds, 5); reason = 'ai-compute'; }
  // Cost multiplier adds headroom under load, but policy is persisted only once per command.
  const complexity = clamp(Number(plugin.complexity || 1), 1, 5);
  seconds = clamp(Math.round(seconds * (1 + (complexity - 1) * 0.18)), 3, 60);
  return { seconds, reason, complexity, decidedAt: Date.now(), version: 1, agent: 'ocarliz-policy-worker' };
}

function energyDecision(input) {
  const { kind, text = '', capabilities = [], systemLoad = 0, freeEnergy = false } = input;
  const caps = new Set(capabilities);
  let base = kind === 'ai' ? 2.2 : (caps.size ? 0.25 : 0);
  if (caps.has('network')) base += 1.4;
  if (caps.has('render')) base += 1.2;
  if (caps.has('database-heavy')) base += 0.7;
  const complexity = caps.size || kind === 'ai' ? clamp(text.length / 900, 0, 2.5) : 0;
  const loadFactor = caps.size || kind === 'ai' ? clamp(systemLoad, 0, 1) * 1.8 : 0;
  const variation = caps.size || kind === 'ai' ? ((Math.sin(Date.now() / 17000 + text.length) + 1) / 2) * 1.1 : (Math.random() < 0.06 ? 0.1 : 0);
  const cost = freeEnergy ? 0 : clamp(Number((base + complexity + loadFactor + variation).toFixed(2)), 0, 12);
  const xpChance = kind === 'ai' ? 0.92 : (caps.has('performance') ? 0.45 : 0.12);
  const xp = Math.random() < xpChance ? Math.max(1, Math.round((kind === 'ai' ? 4 : 2) + Math.min(12, text.length / 120))) : 0;
  const closeness = kind === 'ai' ? clamp(1 + Math.floor(Math.min(6, text.length / 180)), 1, 7) : 0;
  const pointDrop = kind === 'ai' && Math.random() < 0.035;
  return { energyCost: cost, xp, closeness, pointDrop, mood: ['calm', 'curious', 'supportive', 'focused'][Math.floor(Math.random() * 4)], decidedAt: Date.now(), agent: 'ocarliz-policy-worker' };
}

function aiTurn(input) {
  const text = String(input.text || '').trim();
  const positive = /terima kasih|makasih|bagus|membantu|tolong|halo|hai/i.test(text);
  return { quality: Math.min(5, 1 + Math.floor(Math.min(text.length, 1200) / 300) + (positive ? 1 : 0)), xpBonus: positive ? 2 : 0, mood: positive ? 'warm' : 'focused', at: Date.now() };
}

parentPort.on('message', ({ id, type, payload }) => {
  try {
    let result;
    if (type === 'command-policy') result = commandPolicy(payload);
    else if (type === 'energy-decision') result = energyDecision(payload);
    else if (type === 'ai-turn') result = aiTurn(payload);
    else if (type === 'health') result = { threadId, alive: true, at: Date.now() };
    else throw new Error(`Unknown worker job: ${type}`);
    parentPort.postMessage({ id, result });
  } catch (error) {
    parentPort.postMessage({ id, error: { message: error.message, stack: error.stack } });
  }
});
