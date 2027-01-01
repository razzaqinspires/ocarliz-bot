import test from 'node:test';
import assert from 'node:assert/strict';
import claimPlugin from '../src/plugins/user/claim.js';

test('.claim stores the catalog item and passes claim buffs to progression',async()=>{
 const group={id:'123@g.us',activeDrop:{id:'drop-test-1',itemId:'itm_001',name:'Aurora Crystal',rarity:'uncommon',points:3,buff:{trigger:'on_claim',pointBonus:2,qualityBonus:1,description:'+2 poin tambahan saat klaim; kualitas reward +1'},expiresAt:Date.now()+60000,claimedBy:null}};
 let award=null,grant=null;const replies=[];let saveCount=0;
 const ctx={group,senderId:'6281000000000@s.whatsapp.net',senderName:'Tester',app:{
  groups:{async save(){saveCount++;}},users:{async ensure(){}},
  inventory:{async grantDrop(input){grant=input;return{duplicate:false,quantity:1};}},
  progressionRewards:{async award(input){award=input;return{reward:{points:5,xp:8,coins:1}};}},
  questEngine:{async recordEvent(){}},logger:{warn(){}}
 },async reply(text){replies.push(text);}};
 await claimPlugin.execute(ctx);
 assert.equal(grant.itemId,'itm_001');
 assert.equal(grant.eventId,'inventory:drop-test-1:6281000000000@s.whatsapp.net');
 assert.equal(award.bonusPoints,5);
 assert.equal(award.quality,4);
 assert.match(replies[0],/Aurora Crystal/);
 assert.match(replies[0],/Inventory/);
 assert.equal(group.activeDrop,null);
 assert.equal(saveCount,2);
});

test('.claim allows the same pending claimant to retry after a reward failure',async()=>{
 const group={id:'123@g.us',activeDrop:{id:'drop-retry',itemId:'itm_001',name:'Aurora Crystal',rarity:'uncommon',points:3,expiresAt:Date.now()-1000,claimedBy:'6281000000000@s.whatsapp.net',claimStatus:'pending'}};
 let inventoryGrantCount=0;const ctx={group,senderId:'6281000000000@s.whatsapp.net',senderName:'Tester',app:{
  groups:{async save(){}},users:{async ensure(){}},
  inventory:{async grantDrop(){inventoryGrantCount++;return{quantity:1};}},
  progressionRewards:{async award(){throw new Error('temporary reward storage failure');}},
  questEngine:{async recordEvent(){}},logger:{warn(){}}
 },async reply(){}};
 await assert.rejects(()=>claimPlugin.execute(ctx),/temporary reward storage failure/);
 assert.equal(inventoryGrantCount,1);
 assert.equal(group.activeDrop.claimedBy,ctx.senderId);
 assert.equal(group.activeDrop.claimStatus,'pending');
});
