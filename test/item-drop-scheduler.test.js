import test from 'node:test';
import assert from 'node:assert/strict';
import { ItemDropScheduler } from '../src/services/item-drop-scheduler.js';
import { ITEM_DROP_ITEMS } from '../src/services/item-drop-catalog.js';

test('scheduler preserves catalog itemId separately from unique claim event ID',async()=>{
  const record={subject:'OCARLIZ Test Group',botMuted:false,activeDrop:null,nextDropAt:Date.now()-1000};
  let saved=0;
  const scheduler=new ItemDropScheduler({
    app:{},databases:{get(name){assert.equal(name,'group-metadata');return{entries:()=>[['123@g.us',record]]};}},
    groups:{async save(){saved++;}},canvas:{async itemDrop(){throw new Error('no socket should mean no render');}},
    config:{timezone:'Asia/Jakarta'},logger:{warn(){},error(){}}
  });
  await scheduler.tick([]);
  assert.equal(saved,1);
  assert.ok(ITEM_DROP_ITEMS.some(item=>item.id===record.activeDrop.itemId));
  assert.notEqual(record.activeDrop.id,record.activeDrop.itemId);
  assert.ok(record.activeDrop.iconIndex>=0);
  scheduler.close();
});
