import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { EMBEDDED_NEXORA_ROOT, resolveNexoraInstagramSettings } from '../src/core/nexora-config.js';

const root = '/tmp/ocarliz-config-fixture';

function existsFor(files) {
  const available = new Set(files.map(file => path.join(root, EMBEDDED_NEXORA_ROOT, file)));
  return value => available.has(value);
}

test('auto-enables a complete embedded NEXORA engine when local config is absent', () => {
  const settings = resolveNexoraInstagramSettings({
    projectRoot: root,
    fileExists: existsFor(['package.json', 'src/cli.js', 'python/nexora_instagram_auth/cli.py'])
  });
  assert.deepEqual(settings, { enabled: true, root: EMBEDDED_NEXORA_ROOT });
});

test('treats the untouched disabled/empty example as a placeholder for embedded setup', () => {
  const settings = resolveNexoraInstagramSettings({
    projectRoot: root,
    privateSettings: { nexoraInstagram: { enabled: false, root: '' } },
    fileExists: existsFor(['package.json', 'src/cli.js', 'python/nexora_instagram_auth/cli.py'])
  });
  assert.deepEqual(settings, { enabled: true, root: EMBEDDED_NEXORA_ROOT });
});

test('preserves an explicit disable when a NEXORA root is configured', () => {
  const settings = resolveNexoraInstagramSettings({
    projectRoot: root,
    privateSettings: { nexoraInstagram: { enabled: false, root: EMBEDDED_NEXORA_ROOT } },
    fileExists: existsFor(['package.json', 'src/cli.js', 'python/nexora_instagram_auth/cli.py'])
  });
  assert.deepEqual(settings, { enabled: false, root: EMBEDDED_NEXORA_ROOT });
});

test('does not enable NEXORA when the embedded engine is incomplete', () => {
  const settings = resolveNexoraInstagramSettings({
    projectRoot: root,
    fileExists: existsFor(['package.json', 'src/cli.js'])
  });
  assert.deepEqual(settings, { enabled: false, root: '' });
});

test('preserves an explicitly configured enabled root', () => {
  const settings = resolveNexoraInstagramSettings({
    projectRoot: root,
    privateSettings: { nexoraInstagram: { enabled: true, root: '/custom/nexora' } },
    fileExists: () => false
  });
  assert.deepEqual(settings, { enabled: true, root: '/custom/nexora' });
});
