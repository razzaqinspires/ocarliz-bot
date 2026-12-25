import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { parseOwnerCli, runOwnerCli } from '../src/services/owner-cli.js';

const home = '/fake/home';
const root = home + '/ocarliz-bot';

test('owner CLI accepts the requested multi-line update, test and restart flow on main', () => {
  const parsed = parseOwnerCli([
    '$ cd ~/ocarliz-bot',
    '',
    'git pull --ff-only origin main',
    '',
    'npm run check',
    'npm test',
    '',
    'npm start'
  ].join('\n'), { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps.map(step => step.type), ['cd', 'run', 'run', 'run', 'restart']);
  assert.equal(parsed.steps[1].command, 'git');
  assert.deepEqual(parsed.steps[1].args, ['pull', '--ff-only', 'origin', 'main']);
});


test('owner CLI allows project-root ls without enabling arbitrary shell commands', () => {
  const parsed = parseOwnerCli('$ ls', { root, home });
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps, [{ type: 'ls', label: 'ls' }]);

  for (const source of ['$ ls /', '$ ls ~/']) {
    assert.ok(parseOwnerCli(source, { root, home }).error);
  }
});

test('owner CLI logs request and command lifecycle without exposing command source text', async () => {
  const events = [];
  const app = {
    logger: {
      info(fields, message) { events.push({ level: 'info', fields, message }); },
      warn(fields, message) { events.push({ level: 'warn', fields, message }); },
      error(fields, message) { events.push({ level: 'error', fields, message }); },
      debug(fields, message) { events.push({ level: 'debug', fields, message }); }
    }
  };
  const result = await runOwnerCli(app, '$ pwd', { root, home });

  assert.equal(result.ok, true);
  assert.ok(events.some(event => event.message === 'Owner CLI request accepted'));
  assert.ok(events.some(event => event.message === 'Owner CLI step started' && event.fields.command === 'pwd'));
  assert.ok(events.some(event => event.message === 'Owner CLI request completed'));
  assert.ok(events.every(event => event.fields.component === 'owner-cli'));
  assert.ok(events.every(event => !Object.hasOwn(event.fields, 'source')));
});

test('owner CLI accepts the active feature branch for fast-forward-only pulls from origin', () => {
  const targetBranch = 'fix/nexora-local-engine-bootstrap';
  const parsed = parseOwnerCli('$ git pull --ff-only origin ' + targetBranch, { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps[0].args, ['pull', '--ff-only', 'origin', targetBranch]);
  assert.equal(parsed.steps[0].timeoutMs, 120000);
});

test('owner CLI rejects unsafe branch syntax and keeps Git pulls restricted to origin and fast-forward mode', () => {
  for (const source of [
    'git pull --ff-only origin ../main',
    'git pull --ff-only origin feature/../main',
    'git pull --ff-only origin feature//main',
    'git pull --ff-only origin -upload-pack=evil',
    'git pull --rebase origin main',
    'git pull --ff-only other main',
    'git pull origin main'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.ok(parsed.error, 'expected rejection for: ' + source);
  }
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
    '$ git pull --ff-only origin fix/nexora-local-engine-bootstrap',
    'npm run check',
    'npm test',
    'npm start'
  ].join('\n'), { root, home, spawnImpl });

  assert.equal(result.ok, true);
  assert.equal(result.restartRequested, true);
  assert.equal(reloadCount, 1);
  assert.deepEqual(calls.map(item => [item.command, item.args]), [
    ['git', ['pull', '--ff-only', 'origin', 'fix/nexora-local-engine-bootstrap']],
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
