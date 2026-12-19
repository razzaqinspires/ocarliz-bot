import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { parseOwnerCli, runOwnerCli } from '../src/services/owner-cli.js';

const home = '/fake/home';
const root = home + '/ocarliz-bot';

test('owner CLI accepts the requested multi-line update, test and restart flow', () => {
  const parsed = parseOwnerCli([
    'cd ~/ocarliz-bot',
    'git pull --ff-only origin main',
    'npm run check',
    'npm test',
    'npm start'
  ].join('\n'), { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps.map(step => step.type), ['cd', 'run', 'run', 'run', 'restart']);
  assert.equal(parsed.steps[1].command, 'git');
  assert.deepEqual(parsed.steps[1].args, ['pull', '--ff-only', 'origin', 'main']);
});

test('owner CLI rejects shell injection, arbitrary commands and paths outside the project', () => {
  for (const source of [
    'rm -rf .',
    'cat .env',
    'npm install',
    'git pull origin main',
    'npm test; cat .env',
    'npm test | cat',
    'npm test && ../../etc',
    'cd ..',
    'npm start && npm test'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.ok(parsed.error, 'expected rejection for: ' + source);
  }
});

test('owner CLI executes only allowlisted commands sequentially and requests one restart at the end', async () => {
  const calls = [];
  let reloadCount = 0;
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd, shell: options.shell });
    const child = new EventEmitter();
    child.pid = 9001;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end(command === 'git' ? 'Already up to date.\n' : 'checks passed\n');
      child.stderr.end();
      child.emit('close', 0, null);
    });
    return child;
  };
  const app = {
    config: { deployment: { isVercel: false } },
    hotReloader: {
      async reloadAll() {
        reloadCount++;
        return { loaded: 20, removed: 1 };
      }
    }
  };

  const result = await runOwnerCli(app, [
    'cd ~/ocarliz-bot',
    'git pull --ff-only origin main',
    'npm run check',
    'npm test',
    'npm start'
  ].join('\n'), { root, home, spawnImpl });

  assert.equal(result.ok, true);
  assert.equal(result.restartRequested, true);
  assert.equal(reloadCount, 1);
  assert.deepEqual(calls.map(item => [item.command, item.args]), [
    ['git', ['pull', '--ff-only', 'origin', 'main']],
    ['npm', ['run', 'check']],
    ['npm', ['test']]
  ]);
  assert.ok(calls.every(item => item.cwd === root && item.shell === false));
});

test('owner CLI stops the sequence after a failed command and does not restart', async () => {
  let calls = 0;
  const spawnImpl = (command, args, options) => {
    calls++;
    const child = new EventEmitter();
    child.pid = 9002;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end('test failed\n');
      child.stderr.end();
      child.emit('close', 1, null);
    });
    return child;
  };

  const result = await runOwnerCli({}, 'npm test\nnpm start', { root, home, spawnImpl });
  assert.equal(result.ok, false);
  assert.equal(result.restartRequested, false);
  assert.equal(calls, 1);
  assert.match(result.text, /Exit code 1/);
});
