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
  await fs.writeFile(path.join(root, 'src', 'cli.js'), String.raw`process.stdout.write('DISCOVERY STEP\n'); process.stderr.write('PROVIDER WARNING\n');`);
const args = process.argv.slice(2);
process.stdout.write(JSON.stringify(args));
if (args.includes('--once') && process.env.NEXORA_FIXTURE_GATE_DISABLED === '1') {
  process.stderr.write('Permission Gate sedang DISABLED; live publication requires valid content-use permission.\\n');
  process.exitCode = 17;
}
`);
  return root;
}

function createService(root) {
  return new NexoraInstagramService({
    config: { nexoraInstagram: { enabled: true, root } },
    logger: { warn() {}, info() {}, error() {} }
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
  const commandLogs = [];
  const service = {
    autopilotState: { enabled: false, mode: 'stopped' },
    async publishOnce() { calls.push('live'); return { ok: true, stdout: 'live-started', stderr: '' }; },
    async once(options) { calls.push(options); return { ok: true, stdout: 'prepared', stderr: '' }; }
  };
  const replies = [];
  const ctx = {
    args: ['autopilot', 'once'],
    app: { nexoraInstagram: service, logger: { info(fields, message) { commandLogs.push({ fields, message }); }, warn() {} } },
    async react() {},
    async reply(value) { replies.push(value); return value; }
  };

  await nexoraigPlugin.execute(ctx);
  assert.equal(commandLogs[0].message, 'NEXORA WhatsApp command received');
  assert.match(commandLogs[0].fields.typedCommand, /autopilot once/);
  assert.deepEqual(calls, ['live']);
  assert.match(replies[0], /LIVE · ONCE/);

  ctx.args = ['autopilot', 'dry-run'];
  await nexoraigPlugin.execute(ctx);
  assert.deepEqual(calls, ['live', { dryRun: true }]);
  assert.equal(commandLogs.length, 2);
  assert.match(replies[1], /DRY-RUN · ONCE/);
  assert.equal(nexoraigPlugin.ownerOnly, true);
});


test('NEXORA service forwards child stdout and stderr as structured live log events', async t => {
  const root = await createNexoraFixture(t);
  await fs.writeFile(path.join(root, 'src', 'cli.js'), "process.stdout.write('DISCOVERY STEP\\n'); process.stderr.write('PROVIDER WARNING\\n');\\n");
  const events = [];
  const service = new NexoraInstagramService({
    config: { nexoraInstagram: { enabled: true, root } },
    logger: { info(fields, message) { events.push({ level: 'info', fields, message }); }, warn(fields, message) { events.push({ level: 'warn', fields, message }); }, error(fields, message) { events.push({ level: 'error', fields, message }); } }
  });
  const result = await service.run(['doctor']);
  assert.equal(result.ok, true);
  assert.ok(events.some(event => event.fields.stream === 'stdout' && event.fields.line.includes('DISCOVERY STEP')));
  assert.ok(events.some(event => event.fields.stream === 'stderr' && event.fields.line.includes('PROVIDER WARNING')));
  const started = events.find(event => event.message === 'NEXORA child process started');
  const finished = events.find(event => event.message === 'NEXORA child process finished');
  assert.ok(started?.fields.runId);
  assert.equal(finished.fields.runId, started.fields.runId);
  assert.equal(finished.fields.ok, true);
});
