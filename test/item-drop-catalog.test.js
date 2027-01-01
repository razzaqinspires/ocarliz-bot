import test from 'node:test';
import assert from 'node:assert/strict';
import {ITEM_DROP_CATALOG,ITEM_DROP_ITEMS,ITEM_DROP_RARITIES,getItemDropById,pickRandomItem} from '../src/services/item-drop-catalog.js';
test('catalog has 200 unique items across six rarity tiers',()=>{
 assert.equal(ITEM_DROP_CATALOG.itemCount,200);assert.equal(ITEM_DROP_ITEMS.length,200);assert.equal(new Set(ITEM_DROP_ITEMS.map(i=>i.id)).size,200);
 assert.deepEqual(ITEM_DROP_RARITIES.map(t=>[t.id,ITEM_DROP_ITEMS.filter(i=>i.rarity===t.id).length]),[['common',80],['uncommon',50],['rare',30],['epic',20],['legendary',15],['mythic',5]]);
 for(const item of ITEM_DROP_ITEMS){assert.ok(item.slug&&item.name&&item.description);assert.ok(item.icon.endsWith('.png'));assert.ok(item.points>=1&&item.points<=25);assert.equal(item.buff.trigger,'on_claim');}
});
test('Aurora Crystal retains the original sample rarity and base points',()=>{const i=getItemDropById('itm_001');assert.equal(i.name,'Aurora Crystal');assert.equal(i.rarity,'uncommon');assert.equal(i.points,3);assert.equal(i.iconIndex,0);});
test('weighted selector deterministically selects common and mythic pools',()=>{const a=[0,0];assert.equal(pickRandomItem(()=>a.shift()).rarity,'common');const b=[.999,0];assert.equal(pickRandomItem(()=>b.shift()).rarity,'mythic');});
test('lookup returns a copy and returns null for unknown IDs',()=>{const i=getItemDropById('itm_001');i.name='Changed';assert.equal(getItemDropById('itm_001').name,'Aurora Crystal');assert.equal(getItemDropById('unknown'),null);});


test('200 catalog items include distinct SVG symbol references and usable equipment trade-offs', () => {
  assert.equal(new Set(ITEM_DROP_ITEMS.map(item => item.vectorIcon)).size, 200);
  assert.ok(ITEM_DROP_ITEMS.every(item => item.iconSpriteId === item.id));
  assert.ok(ITEM_DROP_ITEMS.every(item => item.equipment && item.equipment.ability));
  assert.ok(ITEM_DROP_ITEMS.every(item => typeof item.equipment.ability.cooldownSeconds === 'number' && item.equipment.ability.cooldownSeconds > 0));
  assert.ok(ITEM_DROP_ITEMS.some(item => item.rarity === 'mythic' && item.equipment.ability.sideEffects.coinsPct < 0));
});
