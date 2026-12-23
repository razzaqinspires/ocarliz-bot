import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { EMBEDDED_NEXORA_ROOT, resolveNexoraInstagramSettings } from '../src/core/nexora-config.js';
const root='/tmp/ocarliz-config-fixture';
function enginePaths(base=EMBEDDED_NEXORA_ROOT) {
  return ['package.json','src/cli.js','src/python-instagram-provider.js','src/instagram-watermark.js','python/auth_fallback.py','python/nexora_instagram_auth/cli.py','assets/xarvionex-lockup.png','assets/fonts/SpaceGrotesk-SemiBold.ttf','assets/fonts/SpaceGrotesk-OFL.txt'].map(p=>path.join(root,base,p));
}
test('auto-enables a complete embedded NEXORA engine when local config is absent',()=>{
  const available=new Set(enginePaths());
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,fileExists:p=>available.has(p)}),{enabled:true,root:EMBEDDED_NEXORA_ROOT});
});
test('treats untouched disabled/empty config as an auto-detection placeholder',()=>{
  const available=new Set(enginePaths());
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,privateSettings:{nexoraInstagram:{enabled:false,root:''}},fileExists:p=>available.has(p)}),{enabled:true,root:EMBEDDED_NEXORA_ROOT});
});
test('preserves an explicit disable when a root is configured',()=>{
  const available=new Set(enginePaths());
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,privateSettings:{nexoraInstagram:{enabled:false,root:EMBEDDED_NEXORA_ROOT}},fileExists:p=>available.has(p)}),{enabled:false,root:EMBEDDED_NEXORA_ROOT});
});
test('does not enable an engine missing the watermark or Python provider assets',()=>{
  const available=new Set(enginePaths().filter(file=>!/(xarvionex-lockup|SpaceGrotesk|auth_fallback)/.test(file)));
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,fileExists:p=>available.has(p)}),{enabled:false,root:''});
});
test('does not enable NEXORA when no complete engine exists',()=>{
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,fileExists:()=>false}),{enabled:false,root:''});
});
test('preserves an explicitly configured enabled root',()=>{
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,privateSettings:{nexoraInstagram:{enabled:true,root:'/custom/nexora'}},fileExists:()=>false}),{enabled:true,root:'/custom/nexora'});
});
test('uses the private environment root when no local root is configured',()=>{
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,environment:{NEXORA_INSTAGRAM_ROOT:'/srv/nexora'},fileExists:()=>false}),{enabled:true,root:'/srv/nexora'});
});
test('auto-detects an adjacent NEXORA checkout',()=>{
  const available=new Set(enginePaths('../nexora-instagram-cli'));
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,fileExists:p=>available.has(p)}),{enabled:true,root:'../nexora-instagram-cli'});
});

test('enables a configured local root when enabled is omitted',()=>{
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,privateSettings:{nexoraInstagram:{root:'/srv/nexora'}},fileExists:()=>false}),{enabled:true,root:'/srv/nexora'});
});

test('prefers the engine that already contains the copied Python session',()=>{
  const embedded=enginePaths(EMBEDDED_NEXORA_ROOT);
  const sibling=enginePaths('../nexora-instagram-cli');
  const session=path.join(root,'../nexora-instagram-cli','auth_ig','instagrapi-settings.json');
  const available=new Set([...embedded,...sibling,session]);
  assert.deepEqual(resolveNexoraInstagramSettings({projectRoot:root,fileExists:p=>available.has(p)}),{enabled:true,root:'../nexora-instagram-cli'});
});
