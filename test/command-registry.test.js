import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CommandRegistry } from '../src/core/command-registry.js';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ocarliz-registry-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const calls = [];
  const logger = { info() {}, warn() {}, error() {} };
  const policyManager = { async ensureCommandPolicy(plugin) { calls.push(plugin.name); } };
  const registry = new CommandRegistry({ directory, policyManager, logger });
  return { directory, registry, calls };
}

function pluginSource(name, aliases = [], description = name) {
  return "export default { name: " + JSON.stringify(name)
    + ", aliases: " + JSON.stringify(aliases)
    + ", category: 'TEST', description: " + JSON.stringify(description)
    + ", async execute() {} };";
}

test('registry hot reload replaces plugin metadata and aliases without duplicates', async t => {
  const { directory, registry, calls } = await fixture(t);
  const file = path.join(directory, 'sample.js');
  await writeFile(file, pluginSource('alpha', ['a'], 'first'));
  await registry.loadFile(file);
  assert.equal(registry.get('a').name, 'alpha');

  await writeFile(file, pluginSource('alpha', ['b'], 'second'));
  await registry.loadFile(file);
  assert.equal(registry.get('a'), undefined);
  assert.equal(registry.get('b').description, 'second');
  assert.equal(registry.list().length, 1);
  assert.deepEqual(calls, ['alpha']);
});

test('registry rename from one file removes the old command and old aliases', async t => {
  const { directory, registry, calls } = await fixture(t);
  const file = path.join(directory, 'rename.js');
  await writeFile(file, pluginSource('alpha', ['a']));
  await registry.loadFile(file);

  await writeFile(file, pluginSource('beta', ['b']));
  await registry.loadFile(file);

  assert.equal(registry.get('alpha'), undefined);
  assert.equal(registry.get('a'), undefined);
  assert.equal(registry.get('beta').name, 'beta');
  assert.equal(registry.get('b').name, 'beta');
  assert.deepEqual(calls, ['alpha', 'beta']);
});

test('registry rejects duplicate aliases and preserves the last valid plugin', async t => {
  const { directory, registry } = await fixture(t);
  const first = path.join(directory, 'first.js');
  const second = path.join(directory, 'second.js');
  await writeFile(first, pluginSource('alpha', ['shared']));
  await writeFile(second, pluginSource('beta'));
  await registry.loadFile(first);
  await registry.loadFile(second);

  await writeFile(second, pluginSource('beta', ['shared'], 'invalid update'));
  await assert.rejects(registry.loadFile(second), /Duplicate command alias/);
  assert.equal(registry.get('beta').description, 'beta');
  assert.equal(registry.get('shared').name, 'alpha');
});

test('full registry sync removes files deleted from the plugin directory', async t => {
  const { directory, registry } = await fixture(t);
  const file = path.join(directory, 'temporary.js');
  await writeFile(file, pluginSource('temporary', ['tmp']));
  await registry.loadFile(file);
  await rm(file);

  const report = await registry.reloadAll();
  assert.equal(report.removed, 1);
  assert.equal(registry.get('temporary'), undefined);
  assert.equal(registry.get('tmp'), undefined);
});
