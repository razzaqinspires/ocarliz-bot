import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { parseOwnerCli, runOwnerCli, stopOwnerCliProcesses } from '../src/services/owner-cli.js';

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


test('owner CLI accepts every WhatsApp command line prefixed with dollar and the active feature branch', () => {
  const source = [
    '$ cd ~/ocarliz-bot',
    '$ git pull --ff-only origin fix/nexora-local-engine-bootstrap',
    '$ npm run check',
    '$ npm test'
  ].join('\n');
  const parsed = parseOwnerCli(source, { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps.map(step => step.label), [
    'cd ~/ocarliz-bot',
    'git pull --ff-only origin fix/nexora-local-engine-bootstrap',
    'npm run check',
    'npm test'
  ]);
  assert.deepEqual(parsed.steps.map(step => step.type), ['cd', 'run', 'run', 'run']);
});

test('owner CLI accepts an optional EXEC batch header before dollar-prefixed lines', () => {
  const parsed = parseOwnerCli([
    '$ EXEC',
    '$ cd ~/ocarliz-bot',
    '$ npm run check',
    '$ npm test'
  ].join('\n'), { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps.map(step => step.type), ['cd', 'run', 'run']);
});

test('owner CLI reports accepted and completed batch steps through progress callback', async () => {
  const events = [];
  const calls = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd });
    const child = new EventEmitter();
    child.pid = 9010;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end(command === 'git' ? 'Already up to date.\n' : 'passed\n');
      child.stderr.end();
      child.emit('close', 0, null);
    });
    return child;
  };
  const app = {
    hotReloader: {
      async reloadAll() { return { loaded: 43, removed: 0 }; }
    }
  };
  const source = [
    '$ cd ~/ocarliz-bot',
    '$ git pull --ff-only origin fix/nexora-local-engine-bootstrap',
    '$ npm run check',
    '$ npm test'
  ].join('\n');

  const result = await runOwnerCli(app, source, {
    root, home, spawnImpl,
    async onProgress(event) { events.push(event); }
  });

  assert.equal(result.ok, true);
  assert.equal(result.restartRequested, false);
  assert.deepEqual(calls.map(call => [call.command, call.args]), [
    ['git', ['pull', '--ff-only', 'origin', 'fix/nexora-local-engine-bootstrap']],
    ['npm', ['run', 'check']],
    ['npm', ['test']]
  ]);
  assert.ok(calls.every(call => call.cwd === root));
  assert.equal(events[0].phase, 'accepted');
  assert.deepEqual(events.filter(event => event.phase === 'step-completed').map(event => event.step), [1, 2, 3, 4]);
  assert.equal(events.at(-1).phase, 'completed');
});

test('owner CLI refuses overlapping batches for the same bot application', async () => {
  const app = {};
  let closeFirst;
  const spawnImpl = () => {
    const child = new EventEmitter();
    child.pid = 9011;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    closeFirst = () => {
      child.stdout.end('finished\n');
      child.stderr.end();
      child.emit('close', 0, null);
    };
    return child;
  };

  const running = runOwnerCli(app, 'npm test', { root, home, spawnImpl });
  await new Promise(resolve => setImmediate(resolve));
  const overlapping = await runOwnerCli(app, 'npm run check', { root, home, spawnImpl });

  assert.equal(overlapping.ok, false);
  assert.match(overlapping.text, /Masih ada batch CLI yang berjalan/);
  closeFirst();
  const completed = await running;
  assert.equal(completed.ok, true);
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

test('owner CLI accepts the complete fetch, remote-log, fast-forward pull and test workflow', () => {
  const targetBranch = 'fix/nexora-local-engine-bootstrap';
  const parsed = parseOwnerCli([
    '$ cd ~/ocarliz-bot',
    'git fetch origin',
    'git log --oneline -5 origin/' + targetBranch,
    'git pull --ff-only origin ' + targetBranch,
    'npm run check',
    'npm test'
  ].join('\n'), { root, home });

  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps.map(step => step.type), ['cd', 'run', 'run', 'run', 'run', 'run']);
  assert.deepEqual(parsed.steps[1].args, ['fetch', 'origin']);
  assert.equal(parsed.steps[1].timeoutMs, 120000);
  assert.deepEqual(parsed.steps[2].args, ['log', '--oneline', '-5', 'origin/' + targetBranch]);
  assert.equal(parsed.steps[2].timeoutMs, 30000);
  assert.deepEqual(parsed.steps[3].args, ['pull', '--ff-only', 'origin', targetBranch]);
});

test('owner CLI executes fetch, approved branch switch, remote history, pull and tests sequentially', async () => {
  const calls = [];
  const outputs = [
    'From https://github.com/razzaqinspires/ocarliz-bot',
    "Switched to branch 'fix/nexora-local-engine-bootstrap'",
    '98635e9 docs: latest branch state',
    'Already up to date.',
    'Syntax check passed.',
    'Test suite passed.'
  ];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd, shell: options.shell });
    const child = new EventEmitter();
    child.pid = 9520 + calls.length;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end(outputs[calls.length - 1]);
      child.stderr.end();
      child.emit('close', 0, null);
    });
    return child;
  };

  const targetBranch = 'fix/nexora-local-engine-bootstrap';
  const result = await runOwnerCli({}, [
    '$ cd ~/ocarliz-bot',
    'git fetch origin',
    'git switch ' + targetBranch,
    'git log --oneline -5 origin/' + targetBranch,
    'git pull --ff-only origin ' + targetBranch,
    'npm run check',
    'npm test'
  ].join('\n'), { root, home, spawnImpl });

  assert.equal(result.ok, true);
  assert.equal(result.restartRequested, false);
  assert.deepEqual(calls.map(call => [call.command, call.args]), [
    ['git', ['fetch', 'origin']],
    ['git', ['switch', targetBranch]],
    ['git', ['log', '--oneline', '-5', 'origin/' + targetBranch]],
    ['git', ['pull', '--ff-only', 'origin', targetBranch]],
    ['npm', ['run', 'check']],
    ['npm', ['test']]
  ]);
  assert.ok(calls.every(call => call.cwd === root && call.shell === false));
  assert.ok(result.text.includes('From https://github.com/razzaqinspires/ocarliz-bot'));
  assert.ok(result.text.includes('Syntax check passed'));
  assert.ok(result.text.includes('Test suite passed'));
});

test('owner CLI restricts fetch to origin and remote logs to bounded validated refs', () => {
  for (const source of [
    'git fetch --all',
    'git fetch upstream',
    'git fetch origin main',
    'git log --oneline -5 origin/../main',
    'git log --oneline -5 origin/feature//main',
    'git log --oneline -500 origin/main',
    'git log --oneline --all origin/main',
    'git log --oneline -5 main',
    'git log --oneline -5 origin/-upload-pack=evil'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.ok(parsed.error, 'expected rejection for: ' + source);
  }
});

test('owner CLI allows switching only to the approved development branch', () => {
  const parsed = parseOwnerCli('git switch fix/nexora-local-engine-bootstrap', { root, home });
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.steps[0].args, ['switch', 'fix/nexora-local-engine-bootstrap']);

  for (const source of [
    'git switch main',
    'git switch -c fix/nexora-local-engine-bootstrap',
    'git switch --force fix/nexora-local-engine-bootstrap',
    'git checkout fix/nexora-local-engine-bootstrap',
    'git switch ../main'
  ]) {
    assert.ok(parseOwnerCli(source, { root, home }).error, 'expected rejection for: ' + source);
  }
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
    'npm test | rm -rf .',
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

test('owner CLI stops its detached child process group during shutdown', async () => {
  const signals = [];
  let childRef;
  const spawnImpl = () => {
    const child = new EventEmitter();
    child.pid = 9123;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = signal => {
      signals.push({ target: 'child', signal });
      child.stdout.end('stopped\\n');
      child.stderr.end();
      child.emit('close', null, signal);
    };
    childRef = child;
    return child;
  };

  const running = runOwnerCli({}, 'npm test', { root, home, spawnImpl });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(childRef, 'the CLI child process should have started');

  const report = await stopOwnerCliProcesses({
    graceMs: 100,
    killImpl(pid, signal) {
      signals.push({ target: pid, signal });
      if (signal === 'SIGTERM') {
        childRef.stdout.end('stopped\\n');
        childRef.stderr.end();
        childRef.emit('close', null, signal);
      }
    }
  });
  const result = await running;

  assert.equal(report.requested, 1);
  assert.equal(report.stopped, 1);
  assert.equal(report.remaining, 0);
  if (process.platform !== 'win32') {
    assert.deepEqual(signals, [{ target: -9123, signal: 'SIGTERM' }]);
  } else {
    assert.deepEqual(signals, [{ target: 'child', signal: 'SIGTERM' }]);
  }
  assert.equal(result.ok, false);
});


test('owner CLI preserves long process output beyond the previous 12,000-character cap', async () => {
  const expected = 'BEGIN-LOG\\n' + 'x'.repeat(18000) + '\\nEND-LOG';
  const spawnImpl = () => {
    const child = new EventEmitter();
    child.pid = 9345;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end(expected);
      child.stderr.end();
      child.emit('close', 0, null);
    });
    return child;
  };

  const result = await runOwnerCli({}, 'npm test', { root, home, spawnImpl });
  assert.equal(result.ok, true);
  assert.ok(result.text.includes('BEGIN-LOG'));
  assert.ok(result.text.includes('END-LOG'));
  assert.ok(result.text.includes('x'.repeat(18000)));
});


test('owner CLI accepts the exact multi-line diagnostic block with quoted labels and grep alternation', () => {
  const parsed = parseOwnerCli([
    '$ cd ~/ocarliz-bot',
    'echo "=== BRANCH ==="',
    'git branch --show-current',
    'echo "=== HEAD ==="',
    'git rev-parse HEAD',
    'echo "=== STATUS ==="',
    'git status -sb',
    'echo "=== TYPE 2 RENDERER ==="',
    "grep -nE 'formatType2IdentityText|getType2MetricTextLayout|getType2SummaryTextLayout' src/services/profile-card-renderer.js"
  ].join('\n'), { root, home });

  assert.equal(parsed.error, undefined);
  assert.equal(parsed.steps.length, 9);
  assert.equal(parsed.steps[0].type, 'cd');
  assert.deepEqual(parsed.steps[1].pipeline[0], { command: 'echo', args: ['=== BRANCH ==='], timeoutMs: 10000 });
  assert.deepEqual(parsed.steps[2].pipeline[0].args, ['branch', '--show-current']);
  assert.deepEqual(parsed.steps[4].pipeline[0].args, ['rev-parse', 'HEAD']);
  assert.deepEqual(parsed.steps[6].pipeline[0].args, ['status', '-sb']);
  assert.deepEqual(parsed.steps[8].pipeline[0].args, [
    '-nE',
    'formatType2IdentityText|getType2MetricTextLayout|getType2SummaryTextLayout',
    'src/services/profile-card-renderer.js'
  ]);
});

test('owner CLI tokenizes safe pipes without treating quoted regex alternation as a pipeline', () => {
  const parsed = parseOwnerCli("echo 'alpha|beta' | grep -E 'alpha|beta'", { root, home });
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.steps.length, 1);
  assert.deepEqual(parsed.steps[0].pipeline.map(item => item.command), ['echo', 'grep']);
  assert.deepEqual(parsed.steps[0].pipeline[0].args, ['alpha|beta']);
  assert.deepEqual(parsed.steps[0].pipeline[1].args, ['-E', 'alpha|beta']);
});

test('owner CLI accepts safe input/output redirection and blocks protected paths', () => {
  const output = parseOwnerCli('git status -sb > owner-cli-status.txt', { root, home });
  const append = parseOwnerCli('echo "checked" >> owner-cli-status.txt', { root, home });
  const input = parseOwnerCli('grep -nE "profile" < README.md', { root, home });
  const protectedOutput = parseOwnerCli('echo secret > .env', { root, home });
  const protectedInput = parseOwnerCli('cat data/database.json', { root, home });

  assert.equal(output.error, undefined);
  assert.equal(output.steps[0].stdoutRedirect, 'owner-cli-status.txt');
  assert.equal(output.steps[0].appendRedirect, false);
  assert.equal(append.error, undefined);
  assert.equal(append.steps[0].appendRedirect, true);
  assert.equal(input.error, undefined);
  assert.equal(input.steps[0].stdinRedirect, 'README.md');
  assert.match(protectedOutput.error, /Redirection hanya boleh memakai path relatif yang aman/);
  assert.match(protectedInput.error, /cat hanya boleh membaca file biasa/);
});

test('owner CLI permits bounded read-only command substitution and backticks', () => {
  const dollar = parseOwnerCli('echo "$(git branch --show-current)"', { root, home });
  const backtick = parseOwnerCli('echo ' + String.fromCharCode(96) + 'git rev-parse HEAD' + String.fromCharCode(96), { root, home });
  const homeExpansion = parseOwnerCli('echo "$HOME"', { root, home });

  assert.equal(dollar.error, undefined);
  assert.equal(backtick.error, undefined);
  assert.equal(homeExpansion.error, undefined);
  assert.equal(dollar.steps[0].substitutions[0].source, 'git branch --show-current');
  assert.equal(backtick.steps[0].substitutions[0].source, 'git rev-parse HEAD');
  assert.equal(homeExpansion.steps[0].pipeline[0].args[0], home);
});

test('owner CLI rejects background execution, fallback OR and non-allowlisted substitution at runtime', async () => {
  const background = parseOwnerCli('npm test &', { root, home });
  const fallback = parseOwnerCli('npm test || echo failed', { root, home });
  const spawnImpl = () => {
    const child = new EventEmitter();
    child.pid = 9651;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      child.stdout.end('');
      child.stderr.end('');
      child.emit('close', 0, null);
    });
    return child;
  };

  assert.match(background.error, /background/);
  assert.match(fallback.error, /Operator \|\|/);
  const deniedCommand = await runOwnerCli({}, 'echo "$(rm -rf .)"', { root, home, spawnImpl });
  const deniedRead = await runOwnerCli({}, 'echo "$(cat .env)"', { root, home, spawnImpl });
  assert.equal(deniedCommand.ok, false);
  assert.equal(deniedRead.ok, false);
  assert.match(deniedCommand.text, /allowlist|ditolak/i);
  assert.match(deniedRead.text, /file biasa|ditolak/i);
});

test('owner CLI executes a safe echo-to-grep pipeline without invoking a shell', async () => {
  const calls = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, shell: options.shell, stdin: options.stdio[0] });
    const child = new EventEmitter();
    child.pid = 9610 + calls.length;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.kill = () => {};
    process.nextTick(() => {
      const input = [];
      child.stdin.on('data', chunk => input.push(chunk));
      child.stdin.on('end', () => {
        child.stdout.end(Buffer.concat(input).toString('utf8').includes('alpha') ? 'alpha\n' : '');
        child.stderr.end();
        child.emit('close', 0, null);
      });
    });
    return child;
  };

  const result = await runOwnerCli({}, "echo 'alpha|beta' | grep -E 'alpha|beta'", { root, home, spawnImpl });
  assert.equal(result.ok, true);
  assert.match(result.text, /alpha/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'grep');
  assert.equal(calls[0].shell, false);
  assert.equal(calls[0].stdin, 'pipe');
});

test('owner CLI allows only bounded read-only Git commands required for repository diagnostics', () => {
  for (const source of ['git branch --show-current', 'git rev-parse HEAD', 'git status -sb']) {
    assert.equal(parseOwnerCli(source, { root, home }).error, undefined);
  }
  for (const source of ['git rev-parse --show-toplevel', 'git branch -D main', 'git status --ignored', 'git config --list']) {
    assert.ok(parseOwnerCli(source, { root, home }).error, 'expected rejection for: ' + source);
  }
});



test('owner CLI resolves each chained command substitution only in its own segment', async () => {
  const calls = [];
  const spawnImpl = (command, args, options) => {
    calls.push({ command, args, shell: options.shell, cwd: options.cwd });
    const child = new EventEmitter();
    child.pid = 9700 + calls.length;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => {};
    const output = args[0] === 'branch' ? 'feature/demo\n' : 'abc123\n';
    process.nextTick(() => {
      child.stdout.end(output);
      child.stderr.end();
      child.emit('close', 0, null);
    });
    return child;
  };

  const result = await runOwnerCli({}, 'echo "$(git branch --show-current)" && echo "$(git rev-parse HEAD)"', {
    root, home, spawnImpl
  });

  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(call => call.args), [
    ['branch', '--show-current'],
    ['rev-parse', 'HEAD']
  ]);
  assert.ok(calls.every(call => call.shell === false && call.cwd === root));
  assert.ok(result.text.includes('feature/demo'));
  assert.ok(result.text.includes('abc123'));
});

test('owner CLI blocks npm start when hidden behind redirects or a pipeline', () => {
  for (const source of [
    'npm start > start-output.txt',
    'npm start >> start-output.txt',
    'npm start | cat',
    'npm start 2>&1'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.ok(parsed.error, 'expected coordinated restart guard for: ' + source);
  }

  const standalone = parseOwnerCli('npm start', { root, home });
  assert.equal(standalone.error, undefined);
  assert.equal(standalone.steps[0].type, 'restart');
});


test('owner CLI allows plain, short, and verbose read-only Git status forms', () => {
  const allowed = [
    ['git status', ['status']],
    ['git status --short', ['status', '--short']],
    ['git status -sb', ['status', '-sb']],
    ['git status --short --branch', ['status', '--short', '--branch']]
  ];

  for (const [source, expectedArgs] of allowed) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.equal(parsed.error, undefined, 'expected allowlist acceptance for: ' + source);
    assert.deepEqual(parsed.steps[0].pipeline[0].args, expectedArgs);
  }

  for (const source of [
    'git status --ignored',
    'git status --porcelain=v1',
    'git status --short --branch --ignored',
    'git status .'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.ok(parsed.error, 'expected rejection for: ' + source);
  }
});

test('owner CLI recognizes verbose Git status as read-only in bounded substitution', () => {
  for (const source of [
    'echo "$(git status)"',
    'echo "$(git status --short --branch)"',
    'echo "$(git status -sb)"'
  ]) {
    const parsed = parseOwnerCli(source, { root, home });
    assert.equal(parsed.error, undefined, 'expected read-only substitution acceptance for: ' + source);
  }
});
