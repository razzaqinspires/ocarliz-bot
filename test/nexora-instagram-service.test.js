import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  NexoraInstagramService,
  normalizeNexoraCommandArgs
} from '../src/services/nexora-instagram-service.js';
import nexoraigPlugin from '../src/plugins/user/nexoraig.js';

async function createNexoraFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-nexora-service-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'src', 'terminal-logger.js'), '// fixture only\\n');
  await fs.mkdir(path.join(root, 'python', 'nexora_instagram_auth'), { recursive: true });
  await fs.mkdir(path.join(root, 'assets', 'fonts'), { recursive: true });
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'nexora-fixture' }));
  await fs.writeFile(path.join(root, 'python', 'nexora_instagram_auth', 'cli.py'), '# fixture only\n');
  await fs.writeFile(path.join(root, 'src', 'python-instagram-provider.js'), '// fixture only\\n');
  await fs.writeFile(path.join(root, 'src', 'instagram-watermark.js'), '// fixture only\\n');
  await fs.writeFile(path.join(root, 'python', 'auth_fallback.py'), '# fixture only\\n');
  await fs.writeFile(path.join(root, 'assets', 'xarvionex-lockup.png'), 'fixture');
  await fs.writeFile(path.join(root, 'assets', 'fonts', 'SpaceGrotesk-SemiBold.ttf'), 'fixture');
  await fs.writeFile(path.join(root, 'assets', 'fonts', 'SpaceGrotesk-OFL.txt'), 'fixture');
  await fs.writeFile(path.join(root, 'src', 'cli.js'), `
const args = process.argv.slice(2);
process.stdout.write(JSON.stringify(args));
if (process.env.NEXORA_FIXTURE_LOGS === '1') {
  process.stdout.write('\\nAuthorization: Bearer sample-secret-token\\n');
  process.stderr.write('api_key=sample-secret-key\\n');
}
if (args.includes('--once') && process.env.NEXORA_FIXTURE_GATE_DISABLED === '1') {
  process.stderr.write('Permission Gate sedang DISABLED; live publication requires valid content-use permission.\\n');
  process.exitCode = 17;
}
`);
  return root;
}

function createService(root, logger = { warn() {}, info() {}, error() {} }) {
  return new NexoraInstagramService({
    config: { nexoraInstagram: { enabled: true, root } },
    logger
  });
}

test('NEXORA service allowlist accepts live once and dry-run once only', () => {
  assert.deepEqual(normalizeNexoraCommandArgs(['autopilot', '--once']), ['autopilot', '--once']);
  assert.deepEqual(normalizeNexoraCommandArgs(['autopilot', '--dry-run', '--once']), ['autopilot', '--dry-run', '--once']);
  assert.throws(() => normalizeNexoraCommandArgs(['autopilot', '--force-upload']), /not allowed/i);
});

test('publishOnce starts the live one-shot CLI path without shell execution', async t => {
  const root = await createNexoraFixture(t);
  const service = createService(root);
  const result = await service.publishOnce();

  assert.equal(result.ok, true);
  assert.deepEqual(JSON.parse(result.stdout), ['autopilot', '--once']);
  assert.equal(service.autopilotState.mode, 'live-once');
  assert.equal(service.autopilotState.lastExitCode, 0);
  assert.equal(service.autopilotState.lastError, null);
});

test('legacy once remains a non-publishing dry-run', async t => {
  const root = await createNexoraFixture(t);
  const service = createService(root);
  const result = await service.once({ dryRun: true });

  assert.equal(result.ok, true);
  assert.deepEqual(JSON.parse(result.stdout), ['autopilot', '--dry-run', '--once']);
  assert.equal(service.autopilotState.mode, 'dry-run-once');
});

test('live Permission Gate rejection is returned from NEXORA without being masked by the bot', async t => {
  const root = await createNexoraFixture(t);
  const service = createService(root);
  const previous = process.env.NEXORA_FIXTURE_GATE_DISABLED;
  process.env.NEXORA_FIXTURE_GATE_DISABLED = '1';
  try {
    const result = await service.publishOnce();
    assert.equal(result.ok, false);
    assert.equal(result.code, 17);
    assert.match(result.stderr, /Permission Gate sedang DISABLED/);
    assert.match(service.autopilotState.lastError, /Permission Gate sedang DISABLED/);
  } finally {
    if (previous === undefined) delete process.env.NEXORA_FIXTURE_GATE_DISABLED;
    else process.env.NEXORA_FIXTURE_GATE_DISABLED = previous;
  }
});

test('WhatsApp autopilot once routes to live one-shot while dry-run stays separate', async () => {
  const calls = [];
  const service = {
    autopilotState: { enabled: false, mode: 'stopped' },
    async publishOnce() { calls.push('live'); return { ok: true, stdout: 'live-started', stderr: '' }; },
    async once(options) { calls.push(options); return { ok: true, stdout: 'prepared', stderr: '' }; }
  };
  const replies = [];
  const ctx = {
    args: ['autopilot', 'once'],
    app: { nexoraInstagram: service, logger: { warn() {} } },
    async react() {},
    async reply(value) { replies.push(value); return value; }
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


test('NEXORA search accepts safe multi-word queries and explicit result types', () => {
  assert.deepEqual(normalizeNexoraCommandArgs(['search', 'robotic', 'process']), ['search', 'robotic process', '--type', 'all']);
  assert.deepEqual(normalizeNexoraCommandArgs(['search', 'robotic', 'process', '--type', 'reel']), ['search', 'robotic process', '--type', 'reel']);
  assert.throws(() => normalizeNexoraCommandArgs(['search', 'robotic', '--type', 'unsafe']), /type must be/);
  assert.throws(() => normalizeNexoraCommandArgs(['search', 'bad' + String.fromCharCode(0)]), /argument contains/);
});

test('NEXORA child stdout and stderr are streamed with a correlation ID and secret redaction', async t => {
  const root = await createNexoraFixture(t);
  const entries = [];
  const logger = {
    info(fields, message) { entries.push({ level: 'info', fields, message }); },
    warn(fields, message) { entries.push({ level: 'warn', fields, message }); },
    error(fields, message) { entries.push({ level: 'error', fields, message }); }
  };
  const service = createService(root, logger);
  const previous = process.env.NEXORA_FIXTURE_LOGS;
  process.env.NEXORA_FIXTURE_LOGS = '1';
  try {
    const result = await service.doctor();
    assert.equal(result.ok, true);
    const streamed = entries.filter(entry => entry.fields?.stream);
    assert.ok(streamed.length >= 2);
    assert.ok(streamed.every(entry => typeof entry.fields.runId === 'string' && entry.fields.runId.length === 8));
    const serialized = JSON.stringify(entries);
    assert.doesNotMatch(serialized, /sample-secret-token|sample-secret-key/);
    assert.match(serialized, /REDACTED/);
  } finally {
    if (previous === undefined) delete process.env.NEXORA_FIXTURE_LOGS;
    else process.env.NEXORA_FIXTURE_LOGS = previous;
  }
});
