import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseBloodCommandMetadata } from '../src/core/blood-command-loader.js';
const root=path.resolve('plugins/blood-plugins');
async function walk(dir){let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return [];throw error;}const found=[];for(const entry of entries){const file=path.join(dir,entry.name);if(entry.isDirectory())found.push(...await walk(file));else if(entry.isFile()&&entry.name.endsWith('.blood'))found.push(file);}return found;}
const files=await walk(root),seen=new Set();for(const file of files){const meta=parseBloodCommandMetadata(await fs.readFile(file,'utf8'),file);for(const key of [meta.name,...meta.aliases]){if(seen.has(key))throw new Error('Duplicate Blood command name/alias: '+key);seen.add(key);}}console.log('Blood metadata check: '+files.length+' plugin(s) valid.');
