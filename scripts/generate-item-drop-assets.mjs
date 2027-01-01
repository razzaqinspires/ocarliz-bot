import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ITEM_DROP_ITEMS } from '../src/services/item-drop-catalog.js';
import { drawItemDropIcon } from '../src/services/item-drop-visuals.js';
import { renderItemDropSvg } from '../src/services/item-drop-svg.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const asset=path.join(root,'assets','item-drop'),icons=path.join(asset,'icons'),templates=path.join(asset,'templates');
await Promise.all([mkdir(icons,{recursive:true}),mkdir(templates,{recursive:true})]);
const spritePath=path.join(asset,'item-icons.svg');
if(!existsSync(spritePath)){
 const sprite='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>'+ITEM_DROP_ITEMS.map(renderItemDropSvg).join('')+'</defs></svg>';
 await writeFile(spritePath,sprite,'utf8');
}
const sprite=await readFile(spritePath,'utf8'),rendered=[];
for(const item of ITEM_DROP_ITEMS){
 const match=sprite.match(new RegExp('<symbol id="'+item.id+'"[\\\\s\\\\S]*?<\\\\/symbol>'));
 const canvas=createCanvas(512,512),ctx=canvas.getContext('2d');
 if(match){
  const inner=match[0].slice(match[0].indexOf('>')+1,match[0].lastIndexOf('</symbol>'));
  try{const image=await loadImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'+inner+'</svg>'));ctx.drawImage(image,0,0,512,512);}
  catch{drawItemDropIcon(ctx,item,0,0,512);}
 }else drawItemDropIcon(ctx,item,0,0,512);
 await writeFile(path.join(icons,item.id+'.png'),canvas.toBuffer('image/png'));
 rendered.push(canvas);
}
const atlas=createCanvas(2560,5120),atlasCtx=atlas.getContext('2d');
rendered.forEach((c,i)=>atlasCtx.drawImage(c,(i%10)*256,Math.floor(i/10)*256,256,256));
await writeFile(path.join(asset,'item-icons-atlas.png'),atlas.toBuffer('image/png'));
const shell=await loadImage(path.join(templates,'item-drop-notification-background.svg')),background=createCanvas(1920,1080);
background.getContext('2d').drawImage(shell,0,0,1920,1080);
await writeFile(path.join(templates,'item-drop-notification-background.png'),background.toBuffer('image/png'));
console.log(JSON.stringify({generated:rendered.length,spriteSymbols:ITEM_DROP_ITEMS.length,atlas:'10x20',background:'1920x1080'},null,2));
