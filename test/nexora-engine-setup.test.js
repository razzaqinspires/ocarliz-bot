import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DEFAULT_NEXORA_ENGINE_REF, REQUIRED_NEXORA_ENGINE_FILES, buildNexoraArchiveUrl, validateNexoraEngineRef, validateArchiveEntries, isNexoraEngineComplete, findExistingNexoraEngineRoot, findNexoraEngineCandidateRoot, installMissingEngineFiles } from '../scripts/setup-nexora-engine.mjs';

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
  const files=new Set(REQUIRED_NEXORA_ENGINE_FILES.map(p=>path.join(root,p)));
  assert.equal(isNexoraEngineComplete(root,p=>files.has(p)),true);
  assert.equal(isNexoraEngineComplete(root,()=>false),false);
});

test('reuses an existing checkout that already contains the Python session',()=>{
  const root='/tmp/ocarliz-root';
  const sibling=path.resolve(root,'../nexora-instagram-cli');
  const files=new Set([
    ...REQUIRED_NEXORA_ENGINE_FILES,
    'auth_ig/instagrapi-settings.json'
  ].map(p=>path.join(sibling,p)));
  assert.equal(findExistingNexoraEngineRoot(root,p=>files.has(p),{}),sibling);
});

test('does not fall back to another engine when an explicit host root is configured but incomplete',()=>{
  const root='/tmp/ocarliz-root';
  const sibling=path.resolve(root,'../nexora-instagram-cli');
  const files=new Set(REQUIRED_NEXORA_ENGINE_FILES.map(p=>path.join(sibling,p)));
  assert.equal(findExistingNexoraEngineRoot(root,p=>files.has(p),{NEXORA_INSTAGRAM_ROOT:'/srv/nexora'}),null);
});

test('finds an incomplete existing engine with a copied session so setup can repair it in place',()=>{
  const root='/tmp/ocarliz-root';
  const sibling=path.resolve(root,'../nexora-instagram-cli');
  const available=new Set([path.join(sibling,'package.json'),path.join(sibling,'auth_ig','instagrapi-settings.json')]);
  assert.equal(findNexoraEngineCandidateRoot(root,p=>available.has(p),{}),sibling);
  assert.equal(findExistingNexoraEngineRoot(root,p=>available.has(p),{}),null);
});

test('repairs only missing required files and preserves existing source and session files',async t=>{
  const os=await import('node:os');
  const fs=await import('node:fs/promises');
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'nexora-safe-repair-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const target=path.join(temp,'engine'), source=path.join(temp,'archive');
  await fs.mkdir(path.join(target,'auth_ig'),{recursive:true});
  await fs.mkdir(source,{recursive:true});
  await fs.writeFile(path.join(target,'package.json'),'existing-package');
  await fs.writeFile(path.join(target,'auth_ig','instagrapi-settings.json'),'private-session-fixture');
  for(const relative of REQUIRED_NEXORA_ENGINE_FILES){
    const file=path.join(source,relative);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,'trusted-source-fixture');
  }
  const copied=await installMissingEngineFiles(target,source);
  assert.equal(copied,REQUIRED_NEXORA_ENGINE_FILES.length-1);
  assert.equal(await fs.readFile(path.join(target,'package.json'),'utf8'),'existing-package');
  assert.equal(await fs.readFile(path.join(target,'auth_ig','instagrapi-settings.json'),'utf8'),'private-session-fixture');
  assert.equal(isNexoraEngineComplete(target),true);
});
