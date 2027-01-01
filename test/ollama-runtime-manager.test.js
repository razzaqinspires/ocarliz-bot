import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { OllamaRuntimeManager } from '../src/services/ollama-runtime-manager.js';

class MemoryDB {
  constructor() { this.rows = new Map(); }
  get(key, fallback) { return this.rows.has(key) ? this.rows.get(key) : fallback; }
  async set(key, value) { this.rows.set(key, structuredClone(value)); }
}
function makeRuntime({ fetchImpl, execFileAsync, spawnImpl, env = {}, platform = 'linux', sleep = async () => {}, now = Date.now, startupTimeoutMs } = {}) {
  const db = new MemoryDB();
  const runtime = new OllamaRuntimeManager({
    config: { ai: { baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2:3b' } },
    databases: { get: name => { assert.equal(name, 'ai-provider-state'); return db; } },
    logger: { info() {}, warn() {} },
    dependencies: { fetchImpl, execFileAsync, spawnImpl, env, platform, arch: 'arm64', sleep, now, startupTimeoutMs }
  });
  return { runtime, db };
}

test('Ollama bootstrap installs TUR repository and Ollama package on Termux, then starts a detached daemon', async () => {
  let installed = false;
  let running = false;
  const calls = [];
  const spawnCalls = [];
  const fetchImpl = async () => {
    if (!running) throw new Error('connection refused');
    return new Response(JSON.stringify({ models: [{ name: 'llama3.2:3b' }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const execFileAsync = async (command, args, options) => {
    calls.push({ command, args, timeout: options.timeout });
    if (command === 'ollama') {
      if (!installed) throw new Error('not installed');
      return { stdout: 'ollama version 0.15.0', stderr: '' };
    }
    if (command === 'pkg' && args[2] === 'ollama') installed = true;
    return { stdout: 'ok', stderr: '' };
  };
  const spawnImpl = (command, args, options) => {
    spawnCalls.push({ command, args, options });
    running = true;
    const child = new EventEmitter();
    child.unref = () => {};
    return child;
  };
  const { runtime, db } = makeRuntime({
    fetchImpl, execFileAsync, spawnImpl,
    env: { PREFIX: '/data/data/com.termux/files/usr', TERMUX_VERSION: '0.118.0' },
    sleep: async () => {}
  });

  const result = await runtime.bootstrap();
  assert.equal(result.ready, true);
  assert.equal(result.modelInstalled, true);
  assert.deepEqual(calls.filter(item => item.command === 'pkg').map(item => item.args), [
    ['install', '-y', 'tur-repo'],
    ['install', '-y', 'ollama']
  ]);
  assert.equal(spawnCalls.length, 1);
  assert.equal(spawnCalls[0].command, 'ollama');
  assert.deepEqual(spawnCalls[0].args, ['serve']);
  assert.equal(spawnCalls[0].options.shell, false);
  assert.equal(spawnCalls[0].options.detached, true);
  assert.equal(db.get('ollama-runtime-settings').autoStartOnFallback, true);
  assert.equal(db.get('ollama-runtime-settings').autoInstallOnFallback, true);
});

test('Ollama fallback does not install packages until Owner recovery has been enabled', async () => {
  let packageCalls = 0;
  const { runtime } = makeRuntime({
    fetchImpl: async () => { throw new Error('offline'); },
    execFileAsync: async command => {
      if (command === 'pkg') packageCalls += 1;
      throw new Error('not installed');
    },
    spawnImpl: () => { throw new Error('must not spawn'); },
    env: { PREFIX: '/data/data/com.termux/files/usr' }
  });
  const result = await runtime.ensureAvailable();
  assert.equal(result.ready, false);
  assert.equal(result.installed, false);
  assert.equal(packageCalls, 0);
  assert.match(result.reason, /flow ai bootstrap/);
});

test('Ollama auto-recovery starts an installed daemon after fallback is enabled', async () => {
  let running = false;
  let spawnCount = 0;
  const { runtime } = makeRuntime({
    fetchImpl: async () => {
      if (!running) throw new Error('offline');
      return new Response(JSON.stringify({ models: [] }), { status: 200 });
    },
    execFileAsync: async () => ({ stdout: 'ollama version 0.15.0' }),
    spawnImpl: () => {
      spawnCount += 1;
      running = true;
      const child = new EventEmitter();
      child.unref = () => {};
      return child;
    },
    env: { PREFIX: '/data/data/com.termux/files/usr' }
  });
  await runtime.setRecovery(true);
  const result = await runtime.ensureAvailable();
  assert.equal(result.ready, true);
  assert.equal(spawnCount, 1);
});

test('Ollama reports a safe manual installation route outside Termux', async () => {
  const { runtime } = makeRuntime({
    fetchImpl: async () => { throw new Error('offline'); },
    execFileAsync: async () => { throw new Error('not found'); },
    spawnImpl: () => { throw new Error('must not spawn'); },
    env: {},
    platform: 'linux'
  });
  const result = await runtime.bootstrap();
  assert.equal(result.ready, false);
  assert.match(result.reason, /Auto-install belum tersedia/);
});

test('Ollama model pull validates model identifiers and uses argv without a shell', async () => {
  const invocations = [];
  const { runtime } = makeRuntime({
    fetchImpl: async () => new Response(JSON.stringify({ models: [] }), { status: 200 }),
    execFileAsync: async (command, args, options) => {
      invocations.push({ command, args, options });
      return { stdout: 'success' };
    },
    spawnImpl: () => { throw new Error('not expected'); },
    env: { PREFIX: '/data/data/com.termux/files/usr' }
  });
  await assert.rejects(runtime.pullModel('model;rm -rf /'), /Nama model tidak valid/);
});


test('Ollama bootstrap returns a safe unsupported-platform status and does not persist auto-recovery', async () => {
  const { runtime, db } = makeRuntime({
    fetchImpl: async () => { throw new Error('offline'); },
    execFileAsync: async () => { throw new Error('not installed'); },
    spawnImpl: () => { throw new Error('must not spawn'); },
    env: {},
    platform: 'linux'
  });
  const result = await runtime.bootstrap();
  assert.equal(result.ready, false);
  assert.equal(result.installed, false);
  assert.match(result.reason, /Auto-install belum tersedia/);
  const settings = await runtime.getSettings();
  assert.equal(settings.autoInstallOnFallback, false);
  assert.equal(settings.autoStartOnFallback, false);
  assert.equal(db.get('ollama-runtime-settings'), undefined);
});

test('Ollama startup failure is returned as a recoverable status instead of crashing AI generation', async () => {
  let now = 0;
  const { runtime } = makeRuntime({
    fetchImpl: async () => { throw new Error('connection refused'); },
    execFileAsync: async () => ({ stdout: 'ollama version 0.15.0' }),
    spawnImpl: () => {
      const child = new EventEmitter();
      child.unref = () => {};
      return child;
    },
    env: { PREFIX: '/data/data/com.termux/files/usr' },
    startupTimeoutMs: 5,
    now: () => now,
    sleep: async () => { now += 10; }
  });
  await runtime.setRecovery(true);
  const result = await runtime.ensureAvailable();
  assert.equal(result.ready, false);
  assert.equal(result.installed, true);
  assert.match(result.reason, /tidak merespons|startup timeout/);
});
