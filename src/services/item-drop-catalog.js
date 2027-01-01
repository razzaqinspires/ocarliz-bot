import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../assets/item-drop');
export const ITEM_DROP_CATALOG=JSON.parse(readFileSync(path.join(ROOT,'data','item_drop.json'),'utf8'));
export const ITEM_DROP_ITEMS=ITEM_DROP_CATALOG.items;
export const ITEM_DROP_RARITIES=ITEM_DROP_CATALOG.rarityTiers;
if(ITEM_DROP_ITEMS.length!==200) throw new Error('OCARLIZ Item Drop catalog must contain exactly 200 items.');
const ids=new Set();
for(const item of ITEM_DROP_ITEMS){
  if(!item.id||ids.has(item.id)) throw new Error('Item Drop catalog contains a duplicate or missing ID.');
  if(!Number.isFinite(Number(item.points))||Number(item.points)<0) throw new Error('Invalid point value: '+item.id);
  if(!ITEM_DROP_RARITIES.some(tier=>tier.id===item.rarity)) throw new Error('Unknown item rarity: '+item.id);
  ids.add(item.id);
}
const pools=new Map(ITEM_DROP_RARITIES.map(t=>[t.id,ITEM_DROP_ITEMS.filter(i=>i.rarity===t.id)]));
export function getItemDropById(id){const found=ITEM_DROP_ITEMS.find(i=>i.id===String(id));return found?structuredClone(found):null;}
export function pickRandomItem(random=Math.random){
  const safe=()=>{const n=Number(random());return Number.isFinite(n)?Math.max(0,Math.min(.999999999999,n)):0;};
  const total=ITEM_DROP_RARITIES.reduce((sum,t)=>sum+Math.max(0,Number(t.weight)||0),0);
  let roll=safe()*total,tier=ITEM_DROP_RARITIES.at(-1);
  for(const candidate of ITEM_DROP_RARITIES){roll-=Math.max(0,Number(candidate.weight)||0);if(roll<0){tier=candidate;break;}}
  const pool=pools.get(tier.id)||[];
  if(!pool.length)throw new Error('No items configured for rarity '+tier.id);
  return structuredClone(pool[Math.min(pool.length-1,Math.floor(safe()*pool.length))]);
}
