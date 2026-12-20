import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  NexoraInstagramService,
  normalizeNexoraCommandArgs
} from '../src/services/nexora-instagram-service.js';

async function createNexoraFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-nexora-service-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.mkdir(path.join(root, 'python', 'nexora_instagram_auth'), { recursive: true });
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'nexora-fixture' }));
  await fs.writeFile(path.join(root, 'python', 'nexora_instagram_auth', 'cli.py'), '# fixture only\n');
  await fs.writeFile(path.join(root, 'src', 'cli.js'), `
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
