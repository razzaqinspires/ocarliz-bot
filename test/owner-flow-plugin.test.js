import test from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../src/plugins/owner/flow.js';

function makeContext(args, overrides = {}) {
  const replies = [];
  const defaultApp = {
      ownerFlow: {
        async getStatus() {
          return {
            cursor: 'A', node: { id: 'A', label: 'Pattern A' }, outgoing: ['B'],
            route: [], historyDepth: 0, redoDepth: 0, checkpoints: [],
            nodeCount: 26, edgeCount: 50
          };
        },
        async getGraph() {
          return [{ id: 'A', label: 'Pattern A', enabled: true, status: 'active', outgoing: ['B'] }];
        },
        async next() { return { from: 'A', to: 'B', cursor: 'B' }; },
        async back() { return { from: 'B', to: 'A', cursor: 'A', restored: true }; },
        async connect(from, to, mode) { return { from, to, mode, edgeCount: 52 }; },
        async disconnect(from, to, mode) { return { from, to, mode, removed: 2 }; },
        async checkpoint(name) { return { name, cursor: 'A', count: 1 }; },
        async planRoute() { return ['A', 'B', 'Z']; },
        async goTo(target) { return { path: ['A', 'B', target], cursor: target }; },
        async setNode(id, field, value) { return { id, [field]: value }; },
        async resetPosition() { return { previous: 'Z', cursor: 'A', graphPreserved: true }; }
      },
      ollamaRuntime: {
        async bootstrap() { return { ready: true, modelInstalled: false }; },
        async setRecovery(enabled) { return { autoStartOnFallback: enabled, autoInstallOnFallback: enabled }; },
        async pullModel(model) { return { model, output: 'success' }; }
      },
      ai: {
        async health() {
          return {
            provider: 'ocarliz-ai',
            lastError: null,
            providers: {
              ocarlizAi: { configured: true, available: true, gatewayAvailable: true },
              ollama: { configured: true, available: true, installed: true, version: 'ollama 0.15.0', platform: 'termux', architecture: 'arm64', model: 'llama3.2:3b', modelInstalled: true, models: ['llama3.2:3b'], autoStartOnFallback: true, autoInstallOnFallback: true },
              tgpt: { available: true },
              gemini: { available: true }
            }
          };
        }
      },
      config: { ai: { apiUrl: 'https://ai.example.test', model: 'llama3.2:3b' } }
  };
  const ctx = {
    args,
    prefix: '.',
    ...overrides,
    app: { ...defaultApp, ...(overrides.app || {}) },
    async reply(text, options) { replies.push({ text, options }); }
  };
  return { ctx, replies };
}

test('Owner Flow help provides a native single_select menu with dotted command IDs', async () => {
  const { ctx, replies } = makeContext(['help']);
  await plugin.execute(ctx);
  assert.match(replies[0].text, /OWNER FLOW ORCHESTRATOR/);
  const button = replies[0].options.nativeButtons[0];
  assert.equal(button.name, 'single_select');
  const payload = JSON.parse(button.buttonParamsJson);
  const rows = payload.sections.flatMap(section => section.rows);
  assert.ok(rows.some(row => row.title === '.flow next' && row.id === '.flow next'));
  assert.ok(rows.some(row => row.title === '.flow ai status' && row.id === '.flow ai status'));
});

test('Owner Flow routes navigation and bidirectional link commands to its graph engine', async () => {
  const calls = [];
  const { ctx, replies } = makeContext(['link', 'A', 'Z'], {
    app: {
      ownerFlow: {
        async connect(...args) { calls.push(args); return { from: 'A', to: 'Z', mode: 'both', edgeCount: 52 }; }
      }
    }
  });
  await plugin.execute(ctx);
  assert.deepEqual(calls, [['A', 'Z', 'both']]);
  assert.match(replies[0].text, /A → Z dan Z → A/);
});

test('Owner Flow AI status reports remote service and local Ollama separately', async () => {
  const { ctx, replies } = makeContext(['ai', 'status']);
  await plugin.execute(ctx);
  assert.match(replies[0].text, /Remote AI: READY/);
  assert.match(replies[0].text, /Ollama API: CONNECTED/);
  assert.match(replies[0].text, /Model installed: YES/);
  assert.match(replies[0].text, /Active provider: ocarliz-ai/);
});

test('Owner Flow bootstrap and recovery controls call the managed Ollama runtime', async () => {
  let bootstraps = 0, recovery;
  const { ctx, replies } = makeContext(['ai', 'bootstrap'], {
    app: {
      ollamaRuntime: {
        async bootstrap() { bootstraps += 1; return { ready: true, modelInstalled: false }; }
      },
      config: { ai: { baseUrl: 'http://127.0.0.1:11434', model: 'llama3.2:3b' } }
    }
  });
  await plugin.execute(ctx);
  assert.equal(bootstraps, 1);
  assert.match(replies[0].text, /BACKGROUND RUNTIME READY/);
  assert.match(replies[0].text, /model pull llama3.2:3b/);

  const auto = makeContext(['ai', 'auto', 'off'], {
    app: {
      ollamaRuntime: {
        async setRecovery(enabled) {
          recovery = enabled;
          return { autoStartOnFallback: enabled, autoInstallOnFallback: enabled };
        }
      }
    }
  });
  await plugin.execute(auto.ctx);
  assert.equal(recovery, false);
  assert.match(auto.replies[0].text, /AUTO RECOVERY · OFF/);
});

test('Owner Flow model pull is owner-command scoped and reports the selected model', async () => {
  const { ctx, replies } = makeContext(['ai', 'model', 'pull', 'qwen2.5:3b']);
  await plugin.execute(ctx);
  assert.match(replies[0].text, /MODEL READY · qwen2.5:3b/);
});
