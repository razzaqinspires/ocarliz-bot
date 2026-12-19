import test from 'node:test';
import assert from 'node:assert/strict';
import { AIService } from '../src/services/ai-service.js';

class MemoryDB {
  constructor() { this.rows = new Map(); }
  get(key, fallback) { return this.rows.has(key) ? this.rows.get(key) : fallback; }
  async set(key, value) { this.rows.set(key, structuredClone(value)); }
}

function createService(ai) {
  const dbs = new Map([
    ['ai-history', new MemoryDB()],
    ['ai-memory', new MemoryDB()],
    ['ai-provider-state', new MemoryDB()]
  ]);
  const logger = { warn() {}, info() {}, error() {} };
  const config = {
    ai: {
      provider: 'disabled',
      apiUrl: 'https://ocarliz-ai.vercel.app',
      apiToken: 'test-bearer-token',
      apiTimeoutMs: 120000,
      baseUrl: 'http://127.0.0.1:11434',
      model: 'llama3.2:3b',
      tgptEnabled: false,
      geminiApiKeys: [],
      geminiModel: 'gemini-2.5-flash',
      geminiPremiumModel: 'gemini-2.5-pro',
      timeoutMs: 1000,
      maxHistory: 12,
      ...ai
    }
  };
  return { service: new AIService(config, { get: name => dbs.get(name) }, logger), dbs };
}

test('standard chat uses the remote OCARLIZ AI API before local providers', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let request;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://ocarliz-ai.vercel.app/v1/chat');
    request = { headers: options.headers, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      ok: true,
      answer: 'Jawaban dari server AI terpisah.',
      provider: 'ollama-primary'
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const { service, dbs } = createService();
  const answer = await service.chat('user-remote-1', 'Pengguna', 'Uji koneksi AI');
  assert.equal(answer, 'Jawaban dari server AI terpisah.');
  assert.equal(request.headers.authorization, 'Bearer test-bearer-token');
  assert.equal(request.body.userId, 'user-remote-1');
  assert.equal(request.body.message, 'Uji koneksi AI');
  assert.match(request.body.systemPrompt, /Ocarliz/);
  assert.deepEqual(request.body.history, []);
  assert.equal(dbs.get('ai-history').get('user-remote-1', []).length, 2);
  assert.equal(service.providerState.active, 'ocarliz-ai');
});

test('remote API failure falls back to configured local provider chain', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes('ocarliz-ai.vercel.app')) {
      return new Response(JSON.stringify({ ok: false, error: 'upstream_unavailable' }), {
        status: 503,
        headers: { 'content-type': 'application/json' }
      });
    }
    assert.match(String(url), /generativelanguage\.googleapis\.com/);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Fallback lokal berhasil.' }] } }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const { service } = createService({ geminiApiKeys: ['fallback-key'] });
  const answer = await service.chat('user-remote-2', 'Pengguna', 'Uji fallback');
  assert.equal(answer, 'Fallback lokal berhasil.');
  assert.equal(service.providerState.active, 'gemini');
  assert.equal(urls.length, 2);
});
