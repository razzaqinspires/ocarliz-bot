import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  NexoraInstagramService,
  normalizeNexoraCommandArgs,
  isNexoraIntegrationEnabled
} from '../src/services/nexora-instagram-service.js';
import nexoraigPlugin from '../src/plugins/user/nexoraig.js';

const TOKEN = 'a'.repeat(64);

async function mockApi(t, resultFor = action => ({
  ok: true, code: 0, stdout: 'ran:' + action, stderr: '', timedOut: false
})) {
  const jobs = new Map();
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const send = (code, value) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return send(401, { error: 'Unauthorized' });
    if (req.method === 'POST' && req.url === '/v1/commands') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { action } = JSON.parse(body);
      calls.push(action);
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const job = { id, action, state: 'running', result: null };
      jobs.set(id, job);
      setImmediate(() => {
        job.result = resultFor(action);
        job.state = job.result.ok ? 'completed' : 'failed';
      });
      return send(202, { id, action, state: 'running' });
    }
    const match = req.url.match(/^\/v1\/commands\/([0-9a-f-]{36})$/i);
    if (req.method === 'GET' && match) {
      const job = jobs.get(match[1]);
      return job ? send(200, job) : send(404, { error: 'Not found' });
    }
    return send(404, { error: 'Not found' });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { endpoint: 'http://127.0.0.1:' + server.address().port, calls };
}

function makeService(endpoint, extra = {}) {
  return new NexoraInstagramService({
    config: { nexoraInstagram: { enabled: true, endpoint } },
    env: { NEXORA_INSTAGRAM_API_TOKEN: TOKEN },
    logger: { warn() {} },
    pollIntervalMs: 1,
    ...extra
  });
}

test('remote command allowlist maps supported actions and rejects shell input', () => {
  assert.equal(normalizeNexoraCommandArgs(['status']), 'status');
  assert.equal(normalizeNexoraCommandArgs(['permission', 'status']), 'permission.status');
  assert.equal(normalizeNexoraCommandArgs(['autopilot', '--once']), 'autopilot.live-once');
  assert.equal(normalizeNexoraCommandArgs(['autopilot', '--dry-run', '--once']), 'autopilot.dry-run-once');
  assert.throws(() => normalizeNexoraCommandArgs(['shell', 'id']), /not allowed/i);
  assert.throws(() => normalizeNexoraCommandArgs(['autopilot', '--force-upload']), /not allowed/i);
});
test('integration requires explicit enable, endpoint and a strong token', () => {
  const enabled = { nexoraInstagram: { enabled: true, endpoint: 'https://nexora.example.com' } };
  assert.equal(isNexoraIntegrationEnabled(enabled, { NEXORA_INSTAGRAM_API_TOKEN: TOKEN }), true);
  assert.equal(isNexoraIntegrationEnabled({ nexoraInstagram: { enabled: false, endpoint: 'https://nexora.example.com' } }, { NEXORA_INSTAGRAM_API_TOKEN: TOKEN }), false);
  assert.equal(isNexoraIntegrationEnabled(enabled, {}), false);
});
test('public non-HTTPS endpoints and weak tokens are rejected', async () => {
  await assert.rejects(() => makeService('http://nexora.example.com').run(['doctor']), /must use HTTPS/i);
  await assert.rejects(() => makeService('https://nexora.example.com', { env: { NEXORA_INSTAGRAM_API_TOKEN: 'weak' } }).run(['doctor']), /too short/i);
});
test('remote service submits and polls a command job', async t => {
  const api = await mockApi(t);
  const result = await makeService(api.endpoint).permission('status');
  assert.equal(result.ok, true);
  assert.equal(result.stdout, 'ran:permission.status');
  assert.deepEqual(api.calls, ['permission.status']);
});
test('live one-shot is sent as an explicit remote action', async t => {
  const api = await mockApi(t);
  const service = makeService(api.endpoint);
  const result = await service.publishOnce();
  assert.equal(result.ok, true);
  assert.deepEqual(api.calls, ['autopilot.live-once']);
  assert.equal(service.autopilotState.mode, 'live-once');
  assert.equal(service.autopilotState.lastExitCode, 0);
});
test('dry-run remains a separate non-publishing remote action', async t => {
  const api = await mockApi(t);
  const service = makeService(api.endpoint);
  assert.equal((await service.once({ dryRun: true })).ok, true);
  assert.deepEqual(api.calls, ['autopilot.dry-run-once']);
});
test('remote command errors are preserved', async t => {
  const api = await mockApi(t, () => ({
    ok: false, code: 17, stdout: '', stderr: 'Permission Gate rejected the job.', timedOut: false
  }));
  const service = makeService(api.endpoint);
  const result = await service.publishOnce();
  assert.equal(result.ok, false);
  assert.equal(result.code, 17);
  assert.match(service.autopilotState.lastError, /Permission Gate rejected/);
});
test('status retrieves AUTH, gate, queue and autopilot from remote device', async t => {
  const api = await mockApi(t, () => ({
    ok: true, code: 0, stderr: '', timedOut: false,
    stdout: JSON.stringify({
      auth: { stdout: 'Python session available' },
      permission: { stdout: 'Permission Gate: ENABLED' },
      queue: { stdout: '0 active jobs' },
      autopilot: { stdout: '{"enabled":false,"mode":"stopped"}' }
    })
  }));
  const result = await makeService(api.endpoint).status();
  assert.equal(result.ready, true);
  assert.match(result.auth, /Python session available/);
  assert.match(result.permission, /ENABLED/);
  assert.match(result.queue, /0 active jobs/);
  assert.equal(result.autopilot.mode, 'stopped');
});
test('missing configuration reports disabled without crashing', async () => {
  const service = new NexoraInstagramService({
    config: { nexoraInstagram: { enabled: false, endpoint: '' } }, env: {}, logger: { warn() {} }
  });
  const status = await service.status();
  assert.equal(status.enabled, false);
  assert.equal(status.ready, false);
  assert.match(status.error, /disabled/i);
});
test('WhatsApp command routes live once and dry-run separately', async () => {
  const calls = [];
  const service = {
    autopilotState: { enabled: false, mode: 'stopped' },
    async publishOnce() { calls.push('live'); return { ok: true, stdout: 'live-started', stderr: '' }; },
    async once(options) { calls.push(options); return { ok: true, stdout: 'prepared', stderr: '' }; }
  };
  const replies = [];
  const ctx = {
    args: ['autopilot', 'once'], app: { nexoraInstagram: service, logger: { warn() {} } },
    async react() {}, async reply(value) { replies.push(value); return value; }
  };
  await nexoraigPlugin.execute(ctx);
  assert.deepEqual(calls, ['live']);
  assert.match(replies[0], /LIVE · ONCE/);
  ctx.args = ['autopilot', 'dry-run'];
  await nexoraigPlugin.execute(ctx);
  assert.deepEqual(calls, ['live', { dryRun: true }]);
  assert.match(replies[1], /DRY-RUN · ONCE/);
  assert.equal(nexoraigPlugin.ownerOnly, true);
});
