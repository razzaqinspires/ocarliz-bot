import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ITEM_DROP_ITEMS } from '../src/services/item-drop-catalog.js';
import { renderItemDropSvg } from '../src/services/item-drop-svg.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const destination=path.join(root,'assets','item-drop','item-icons.svg');
const sprite='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>'+ITEM_DROP_ITEMS.map(renderItemDropSvg).join('')+'</defs></svg>';
await fs.writeFile(destination,sprite,'utf8');
console.log(JSON.stringify({symbols:ITEM_DROP_ITEMS.length,uniqueIds:new Set(ITEM_DROP_ITEMS.map(item=>item.id)).size,bytes:Buffer.byteLength(sprite)},null,2));
