import test from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from '../src/services/ai-service.js';

class MemoryDB {
  constructor() { this.rows = new Map(); }
  get(key, fallback) { return this.rows.has(key) ? this.rows.get(key) : fallback; }
  async set(key, value) { this.rows.set(key, structuredClone(value)); }
}

function makeService({ provider = 'disabled', apiKeys = ['test-key'], tgptEnabled = false, execFileAsync, ollamaRuntime } = {}) {
  const dbs = new Map([['ai-history', new MemoryDB()], ['ai-memory', new MemoryDB()], ['ai-provider-state', new MemoryDB()]]);
  const logger = { warn() {}, info() {}, error() {} };
  const config = { ai: {
    provider, tgptEnabled, baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2:3b',
    geminiApiKeys: apiKeys, geminiModel: 'gemini-2.5-flash', geminiPremiumModel: 'gemini-2.5-pro', timeoutMs: 1000, maxHistory: 12
  } };
  return { service: new AIService(config, { get: name => dbs.get(name) }, logger, { execFileAsync, ollamaRuntime }), dbs };
}

test('uses Gemini fallback when Ollama is disabled and stores conversation history', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let payload;
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /generativelanguage\.googleapis\.com/);
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    payload = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Halo, saya Ocarliz.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service, dbs } = makeService();
  const answer = await service.chat('user-1', 'Pengguna', 'Halo');
  assert.equal(answer, 'Halo, saya Ocarliz.');
  assert.equal(payload.contents[0].parts[0].text, 'Halo');
  assert.equal(dbs.get('ai-history').get('user-1', []).length, 2);
  assert.equal(dbs.get('ai-memory').get('user-1', {}).turnCount, 1);
});

test('falls back to Gemini after Ollama connection failure', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    if (String(url).includes('127.0.0.1')) throw new Error('Ollama offline');
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Fallback aktif.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service } = makeService({ provider: 'ollama' });
  assert.equal(await service.chat('user-2', 'Pengguna', 'Tes'), 'Fallback aktif.');
  assert.equal(calls, 2);
});

test('refreshes and persists long-term memory every four user turns', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let call = 0;
  globalThis.fetch = async () => {
    call++;
    const text = call === 5 ? 'Pengguna sedang mengembangkan proyek OCARLIZ BOT.' : 'Jawaban ' + call;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service, dbs } = makeService();
  for (let i = 1; i <= 4; i++) await service.chat('user-memory', 'Pengguna', 'Pesan ' + i);
  const memory = dbs.get('ai-memory').get('user-memory', {});
  assert.equal(memory.turnCount, 4);
  assert.match(memory.summary, /OCARLIZ BOT/);
  assert.equal(dbs.get('ai-history').get('user-memory', []).length, 8);
  assert.equal(call, 5);
});


test('runs tgpt in non-interactive quiet whole-response mode after Ollama fails', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => { throw new Error('Ollama offline'); };
  let invocation;
  const { service } = makeService({
    provider: 'ollama',
    tgptEnabled: true,
    apiKeys: [],
    execFileAsync: async (...args) => {
      invocation = args;
      return { stdout: 'Jawaban dari tgpt.' };
    }
  });

  assert.equal(await service.chat('tgpt-user', 'Pengguna', 'Tes fallback'), 'Jawaban dari tgpt.');
  assert.equal(invocation[0], 'tgpt');
  assert.deepEqual(invocation[1].slice(0, 2), ['--quiet', '--whole']);
  assert.match(invocation[1][2], /Tes fallback/);
  assert.equal(service.providerState.active, 'tgpt');
});

test('tgpt exit code 130 is treated as provider failure and Gemini fallback continues', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async url => {
    if (String(url).includes('127.0.0.1')) throw new Error('Ollama offline');
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Gemini mengambil alih.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service } = makeService({
    provider: 'ollama',
    tgptEnabled: true,
    execFileAsync: async () => {
      const error = new Error('Command failed');
      error.code = 130;
      error.killed = true;
      throw error;
    }
  });

  assert.equal(await service.chat('tgpt-timeout', 'Pengguna', 'Tes'), 'Gemini mengambil alih.');
  assert.equal(service.providerState.active, 'gemini');
});


test('rotates to the next Gemini API key when the current key reaches quota', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const used = [];
  globalThis.fetch = async (url, options) => {
    used.push(options.headers['x-goog-api-key']);
    if (used.length === 1) {
      return new Response(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'quota exceeded' } }), {
        status: 429, headers: { 'content-type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Berhasil dengan kunci kedua.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service, dbs } = makeService({ apiKeys: ['key-one', 'key-two'] });
  assert.equal(await service.chat('rotation-user', 'Pengguna', 'Tes rotasi'), 'Berhasil dengan kunci kedua.');
  assert.deepEqual(used, ['key-one', 'key-two']);
  const checkpoint = dbs.get('ai-provider-state').get('gemini-key-rotation', {});
  assert.ok(Object.values(checkpoint.keys).some(item => item.cooldownUntil > Date.now()));
});

test('persists user prompt before provider generation so interrupted turns can resume from history', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { status: 'UNAVAILABLE', message: 'provider offline' }
  }), { status: 503, headers: { 'content-type': 'application/json' } });
  const { service, dbs } = makeService({ apiKeys: ['key-one'] });
  await assert.rejects(service.chat('checkpoint-user', 'Pengguna', 'Simpan checkpoint ini'));
  const history = dbs.get('ai-history').get('checkpoint-user', []);
  assert.equal(history.at(-1).role, 'user');
  assert.equal(history.at(-1).content, 'Simpan checkpoint ini');
});

test('premium reasoning uses four advanced stages, Gemini Pro routing, and persists final transcript', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), body: JSON.parse(options.body) });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Stage result ' + requests.length }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service, dbs } = makeService({ provider: 'disabled', apiKeys: ['premium-key'] });
  const answer = await service.chatPremium('premium-user', 'Pengguna', 'Rancang pabrik sensor modular');
  assert.equal(answer, 'Stage result 4');
  assert.equal(requests.length, 4);
  assert.ok(requests.every(item => item.url.includes('/gemini-2.5-pro:generateContent')));
  assert.equal(requests[0].body.generationConfig.thinkingConfig.thinkingBudget, 16384);
  assert.equal(requests[0].body.generationConfig.maxOutputTokens, 12288);
  assert.match(requests[0].body.systemInstruction.parts[0].text, /SYSTEM DECOMPOSITION/);
  assert.match(requests[1].body.systemInstruction.parts[0].text, /ENGINEERING DESIGN/);
  assert.match(requests[2].body.systemInstruction.parts[0].text, /RED TEAM/);
  assert.match(requests[3].body.systemInstruction.parts[0].text, /VERIFIED SYNTHESIS/);
  assert.deepEqual(dbs.get('ai-history').get('premium-user', []).map(item => item.role), ['user', 'assistant']);
  assert.equal(dbs.get('ai-memory').get('premium-user', {}).turnCount, 1);
  assert.equal(service.providerState.premiumStages, 4);
});


test('AIService starts the managed Ollama runtime before using the local model', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let ensureCalls = 0;
  globalThis.fetch = async url => {
    assert.match(String(url), /127\.0\.0\.1:11434\/api\/chat/);
    return new Response(JSON.stringify({ message: { content: 'Jawaban dari Ollama.' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const { service } = makeService({
    provider: 'ollama',
    apiKeys: [],
    ollamaRuntime: {
      async ensureAvailable() { ensureCalls += 1; return { ready: true }; }
    }
  });
  assert.equal(await service.chat('ollama-user', 'Pengguna', 'Tes local runtime'), 'Jawaban dari Ollama.');
  assert.equal(ensureCalls, 1);
  assert.equal(service.providerState.active, 'ollama');
});

test('AIService continues its existing fallback chain when managed Ollama startup is unavailable', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async url => {
    if (String(url).includes('127.0.0.1')) throw new Error('Ollama offline');
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Gemini fallback after runtime failure.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { service } = makeService({
    provider: 'ollama',
    apiKeys: ['fallback-key'],
    ollamaRuntime: {
      async ensureAvailable() { return { ready: false, reason: 'daemon startup timed out' }; }
    }
  });
  assert.equal(await service.chat('ollama-fallback', 'Pengguna', 'Tes fallback chain'), 'Gemini fallback after runtime failure.');
  assert.equal(service.providerState.active, 'gemini');
});
