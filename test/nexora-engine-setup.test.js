import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DEFAULT_NEXORA_ENGINE_REF, buildNexoraArchiveUrl, validateNexoraEngineRef, validateArchiveEntries, isNexoraEngineComplete, findExistingNexoraEngineRoot } from '../scripts/setup-nexora-engine.mjs';

test('pins a full commit SHA and builds a source-only GitHub archive URL', () => {
  assert.match(DEFAULT_NEXORA_ENGINE_REF, /^[a-f0-9]{40}$/);
  assert.equal(validateNexoraEngineRef(DEFAULT_NEXORA_ENGINE_REF), DEFAULT_NEXORA_ENGINE_REF);
  assert.equal(buildNexoraArchiveUrl(DEFAULT_NEXORA_ENGINE_REF), 'https://codeload.github.com/razzaqinspires/nexora-instagram-cli/tar.gz/' + DEFAULT_NEXORA_ENGINE_REF);
  assert.throws(() => validateNexoraEngineRef('main'), /full 40-character commit SHA/i);
});
test('rejects path traversal, unrelated archive roots, and private session material', () => {
  assert.throws(() => validateArchiveEntries(['nexora-instagram-cli-main/../secret']), /path traversal/i);
  assert.throws(() => validateArchiveEntries(['other-repo-main/package.json']), /unexpected top-level/i);
  assert.throws(() => validateArchiveEntries(['nexora-instagram-cli-main/package.json', 'nexora-instagram-cli-main/auth_ig/instagrapi-settings.json']), /private session/i);
  assert.throws(() => validateArchiveEntries(['nexora-instagram-cli-main/.env']), /private session/i);
});
test('accepts a normal source archive path list', () => {
  assert.equal(validateArchiveEntries(['nexora-instagram-cli-abc123/', 'nexora-instagram-cli-abc123/package.json', 'nexora-instagram-cli-abc123/src/cli.js']), 'nexora-instagram-cli-abc123');
});
test('checks required source and dependency manifests', () => {
  const root='/tmp/nexora-engine-fixture';
  const files=new Set(['package.json','package-lock.json','src/cli.js','python/requirements.txt','python/nexora_instagram_auth/cli.py'].map(p=>path.join(root,p)));
  assert.equal(isNexoraEngineComplete(root,p=>files.has(p)),true);
  assert.equal(isNexoraEngineComplete(root,()=>false),false);
});

test('reuses an existing checkout that already contains the Python session',()=>{
  const root='/tmp/ocarliz-root';
  const sibling=path.resolve(root,'../nexora-instagram-cli');
  const files=new Set([
    'package.json','package-lock.json','src/cli.js','python/requirements.txt','python/nexora_instagram_auth/cli.py',
    'auth_ig/instagrapi-settings.json'
  ].map(p=>path.join(sibling,p)));
  assert.equal(findExistingNexoraEngineRoot(root,p=>files.has(p),{}),sibling);
});

test('does not fall back to another engine when an explicit host root is configured but incomplete',()=>{
  const root='/tmp/ocarliz-root';
  const sibling=path.resolve(root,'../nexora-instagram-cli');
  const files=new Set(['package.json','package-lock.json','src/cli.js','python/requirements.txt','python/nexora_instagram_auth/cli.py'].map(p=>path.join(sibling,p)));
  assert.equal(findExistingNexoraEngineRoot(root,p=>files.has(p),{NEXORA_INSTAGRAM_ROOT:'/srv/nexora'}),null);
});
