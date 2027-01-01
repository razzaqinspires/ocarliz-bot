import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,rm } from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
import { BloodCommandLoader,parseBloodCommandMetadata } from '../src/core/blood-command-loader.js';
test('parses metadata and aliases',()=>{const m=parseBloodCommandMetadata('/*\nblood-command\nname: ping\naliases: bp, p\n*/','/tmp/ping.blood');assert.equal(m.name,'ping');assert.deepEqual(m.aliases,['bp','p']);});
test('rejects invalid identifiers',()=>{assert.throws(()=>parseBloodCommandMetadata('/*\nblood-command\nname: ../x\n*/','/tmp/a.blood'),/Invalid Blood command name/);});
test('JavaScript alias collisions take precedence',async t=>{const root=await mkdtemp(path.join(os.tmpdir(),'blood-test-'));t.after(()=>rm(root,{recursive:true,force:true}));const directory=path.join(root,'blood-plugins');await mkdir(directory);await writeFile(path.join(directory,'ping.blood'),'/*\nblood-command\nname: ping\naliases: bp\n*/');const registry={get:n=>['ping','bp'].includes(n)?{name:'ping',runtime:'js'}:undefined,registerExternal(){throw Error('collision');}};const loader=new BloodCommandLoader({directory,policyManager:{async ensureCommandPolicy(){}},logger:{info(){},warn(){},error(){}}});assert.equal((await loader.loadAll(registry)).loaded,0);assert.equal(loader.commands.size,0);await loader.close();});
test('missing binary is surfaced',async()=>{const loader=new BloodCommandLoader({directory:'/tmp',executable:'/missing/blood',policyManager:{},logger:{}});await assert.rejects(loader.execute('/tmp/a.blood',{plugin:{name:'a'},args:[],query:'',senderId:'',senderName:'',chatId:'',serialized:{},user:{}}),/Could not start Blood runtime/);});
