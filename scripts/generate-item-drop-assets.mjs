import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {ITEM_DROP_ITEMS} from '../src/services/item-drop-catalog.js';
import {drawItemDropIcon} from '../src/services/item-drop-visuals.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const asset=path.join(root,'assets','item-drop'),icons=path.join(asset,'icons'),templates=path.join(asset,'templates');
await Promise.all([mkdir(icons,{recursive:true}),mkdir(templates,{recursive:true})]);
const rendered=[];
for(const item of ITEM_DROP_ITEMS){const c=createCanvas(512,512);drawItemDropIcon(c.getContext('2d'),item);await writeFile(path.join(icons,item.id+'.png'),c.toBuffer('image/png'));rendered.push(c);}
const cols=10,rows=20,cell=256,atlas=createCanvas(cols*cell,rows*cell),a=atlas.getContext('2d');
rendered.forEach((c,i)=>a.drawImage(c,(i%cols)*cell,Math.floor(i/cols)*cell,cell,cell));
await writeFile(path.join(asset,'item-icons-atlas.png'),atlas.toBuffer('image/png'));
const shell=await loadImage(path.join(templates,'item-drop-notification-background.svg'));
const background=createCanvas(1920,1080);background.getContext('2d').drawImage(shell,0,0,1920,1080);
await writeFile(path.join(templates,'item-drop-notification-background.png'),background.toBuffer('image/png'));
console.log(JSON.stringify({generated:rendered.length,iconSize:'512x512',atlas:'10x20',background:'1920x1080'},null,2));
