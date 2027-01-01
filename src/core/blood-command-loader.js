import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const MAX_OUTPUT = 65536;

export function parseBloodCommandMetadata(source, file = 'command.blood') {
  const header = String(source).split(/\r?\n/).slice(0, 32).join('\n');
  const match = header.match(/^\/\*\s*blood-command\s*\n([\s\S]*?)\n\*\//i);
  if (!match) throw new Error('Missing Blood command metadata block');
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const item = line.match(/^\s*(name|aliases|category|description|usage|ownerOnly|adminOnly|groupOnly|hidden)\s*:\s*(.*?)\s*$/i);
    if (!item) continue;
    const key = item[1].toLowerCase();
    meta[key] = key === 'aliases' ? (item[2] ? item[2].split(',').map(v => v.trim().toLowerCase()).filter(Boolean) : [])
      : ['owneronly','adminonly','grouponly','hidden'].includes(key) ? item[2] === 'true' : item[2];
  }
  const name = String(meta.name || path.basename(file, '.blood')).toLowerCase();
  const valid = value => /^[a-z][a-z0-9_-]{0,31}$/i.test(value);
  if (!valid(name)) throw new Error('Invalid Blood command name: ' + name);
  const aliases = meta.aliases || [];
  if (aliases.some(alias => !valid(alias)) || new Set(aliases).size !== aliases.length) throw new Error('Invalid Blood command aliases');
  return { name, aliases, category: meta.category || 'BLOOD', description: meta.description || 'Blood command',
    usage: meta.usage || '', ownerOnly: meta.owneronly === true, adminOnly: meta.adminonly === true,
    groupOnly: meta.grouponly === true, hidden: meta.hidden === true, capabilities: ['blood-runtime'] };
}

export class BloodCommandLoader {
  constructor({ directory, policyManager, logger, executable = process.env.BLOOD_BIN || 'blood', timeoutMs = 8000 }) {
    this.directory=directory; this.policyManager=policyManager; this.logger=logger; this.executable=String(executable).trim();
    if (!this.executable || this.executable.includes('\0')) throw new Error('Invalid Blood executable');
    this.timeoutMs=Math.max(500,Math.min(Number(timeoutMs)||8000,30000)); this.commands=new Map(); this.files=new Map(); this.closed=false;
  }
  async #scan() {
    const output=[];
    const walk=async dir=>{let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return;throw e;}
      for(const entry of entries){const file=path.join(dir,entry.name);if(entry.isDirectory())await walk(file);else if(entry.isFile()&&entry.name.endsWith('.blood'))output.push(file);}};
    await walk(this.directory); return output.sort();
  }
  async loadAll(registry) {
    const files=await this.#scan(); const active=new Set(files);
    for(const file of [...this.files.keys()])if(!active.has(file))this.removeFile(file,registry);
    let loaded=0;
    for(const file of files)try{if(await this.loadFile(file,registry))loaded++;}catch(err){this.logger.error({file,err},'Blood plugin rejected; previous registration preserved');}
    this.logger.info({loaded,total:files.length},'Blood command registry synchronized'); return {loaded,total:files.length};
  }
  async loadFile(file,registry) {
    const meta=parseBloodCommandMetadata(await fs.readFile(file,'utf8'),file);
    const collision=[meta.name,...meta.aliases].map(key=>registry.get(key)).find(Boolean);
    if(collision && collision.runtime!=='blood'){this.logger.warn({command:meta.name,jsCommand:collision.name,file},'Blood command skipped; JavaScript owns the name or alias');this.files.set(file,null);return false;}
    for(const cmd of this.commands.values())if(cmd.file!==file&&[cmd.name,...cmd.aliases].some(key=>[meta.name,...meta.aliases].includes(key)))throw new Error('Duplicate Blood command name/alias: '+meta.name);
    const adapter={...meta,runtime:'blood',file,async execute(ctx){return ctx.app.bloodLoader.execute(file,ctx);}};
    await this.policyManager.ensureCommandPolicy(adapter);
    if(registry.get(meta.name)?.runtime==='blood')registry.unregisterExternal(meta.name);
    registry.registerExternal(adapter,file); this.commands.set(meta.name,adapter); this.files.set(file,meta.name);
    this.logger.info({command:meta.name,aliases:meta.aliases,file},'Blood command registered'); return true;
  }
  removeFile(file,registry){const name=this.files.get(file);if(name)registry.unregisterExternal(name);this.files.delete(file);if(name)this.commands.delete(name);return Boolean(name);}
  async syncFile(file,action,registry){return action==='unlink'?this.removeFile(file,registry):this.loadFile(file,registry);}
  async execute(file,ctx) {
    if(this.closed)throw new Error('Blood command loader is closed');
    const request={protocol:'ocarliz.blood-command.v1',requestId:randomUUID(),command:ctx.plugin.name,
      args:(ctx.args||[]).map(String),query:String(ctx.query||''),sender:{id:String(ctx.senderId||''),name:String(ctx.senderName||'')},
      chat:{id:String(ctx.chatId||''),isGroup:Boolean(ctx.serialized?.isGroup)},
      user:{level:Number(ctx.user?.level||1),xp:Number(ctx.user?.xp||0)},
      group:ctx.group?{subject:String(ctx.group.subject||''),members:ctx.group.participants?.length||0}:null};
    const response=await new Promise((resolve,reject)=>{
      const child=spawn(this.executable,['run',file],{cwd:path.resolve(this.directory,'../..'),
        env:{PATH:process.env.PATH||'',HOME:process.env.HOME||'',LANG:process.env.LANG||'C.UTF-8'},stdio:['pipe','pipe','pipe']});
      let stdout='',stderr='',settled=false,timer;
      const finish=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);err?reject(err):resolve(value);};
      timer=setTimeout(()=>{child.kill('SIGKILL');finish(new Error('Blood command timed out'));},this.timeoutMs);timer.unref?.();
      child.stdout.setEncoding('utf8').on('data',chunk=>{stdout+=chunk;if(Buffer.byteLength(stdout)>MAX_OUTPUT){child.kill('SIGKILL');finish(new Error('Blood stdout exceeds limit'));}});
      child.stderr.setEncoding('utf8').on('data',chunk=>{stderr+=chunk;if(Buffer.byteLength(stderr)>MAX_OUTPUT){child.kill('SIGKILL');finish(new Error('Blood stderr exceeds limit'));}});
      child.once('error',err=>finish(new Error('Could not start Blood runtime: '+err.message)));
      child.once('close',code=>{if(settled)return;if(code!==0)return finish(new Error('Blood exited '+code+': '+stderr.slice(0,1000)));
        try{const data=JSON.parse(stdout.trim());if(data.protocol!==request.protocol||data.requestId!==request.requestId)throw new Error('Invalid response envelope');finish(null,data);}
        catch(err){finish(new Error('Invalid Blood JSON response: '+err.message));}});
      child.stdin.end(JSON.stringify(request)+'\n');
    });
    if(response.reply!=null&&String(response.reply))await ctx.reply(String(response.reply).slice(0,3500));
    if(response.actions!==undefined&&(!Array.isArray(response.actions)||response.actions.length))throw new Error('Protocol v1 only supports text reply');
    return response;
  }
  async close(){this.closed=true;}
}
