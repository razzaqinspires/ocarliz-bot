import test from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from '../src/services/ai-service.js';

class MemoryDB {
  constructor() { this.rows = new Map(); }
  get(key, fallback) { return this.rows.has(key) ? this.rows.get(key) : fallback; }
  async set(key, value) { this.rows.set(key, structuredClone(value)); }
}

function makeService({ provider = 'disabled', apiKey = 'test-key' } = {}) {
  const dbs = new Map([['ai-history', new MemoryDB()], ['ai-memory', new MemoryDB()]]);
  const logger = { warn() {}, info() {}, error() {} };
  const config = { ai: {
    provider, tgptEnabled: false, baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2:3b',
    geminiApiKey: apiKey, geminiModel: 'gemini-2.5-flash', timeoutMs: 1000, maxHistory: 12
  } };
  return { service: new AIService(config, { get: name => dbs.get(name) }, logger), dbs };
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
