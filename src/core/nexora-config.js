import fs from 'node:fs';
import path from 'node:path';

export const EMBEDDED_NEXORA_ROOT = './data/nexora/engine';

const REQUIRED_ENGINE_FILES = Object.freeze([
  'package.json',
  'src/cli.js',
  'python/nexora_instagram_auth/cli.py'
]);

export function resolveNexoraInstagramSettings({
  projectRoot,
  privateSettings = {},
  fileExists = fs.existsSync
} = {}) {
  if (!projectRoot) throw new TypeError('projectRoot is required.');

  const local = privateSettings.nexoraInstagram;
  const localRoot = String(local?.root ?? '').trim();

  // A copied example's { enabled: false, root: '' } is an untouched
  // placeholder. If the embedded engine is installed, use that installation.
  // An explicit disable is preserved when a root is configured.
  const hasExplicitLocalChoice = Boolean(local)
    && (local.enabled === true || localRoot.length > 0);

  if (hasExplicitLocalChoice) {
    return Object.freeze({
      enabled: local.enabled === true,
      root: localRoot
    });
  }

  const engineReady = REQUIRED_ENGINE_FILES.every(relative => (
    fileExists(path.join(projectRoot, EMBEDDED_NEXORA_ROOT, relative))
  ));

  return Object.freeze({
    enabled: engineReady,
    root: engineReady ? EMBEDDED_NEXORA_ROOT : ''
  });
}
