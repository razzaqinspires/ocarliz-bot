import test from 'node:test';
import assert from 'node:assert/strict';
import claimPlugin from '../src/plugins/user/claim.js';
test('.claim passes catalog point and quality buffs to ProgressionRewardService',async()=>{
 const group={id:'123@g.us',activeDrop:{id:'drop-test-1',name:'Aurora Crystal',rarity:'uncommon',points:3,buff:{trigger:'on_claim',pointBonus:2,qualityBonus:1,description:'+2 poin tambahan saat klaim; kualitas reward +1'},expiresAt:Date.now()+60000,claimedBy:null}};
 let award=null;const replies=[];
 const ctx={group,senderId:'6281000000000@s.whatsapp.net',senderName:'Tester',app:{
  groups:{async save(){}},users:{async ensure(){}},
  progressionRewards:{async award(input){award=input;return{reward:{points:5,xp:8,coins:1}};}},
  questEngine:{async recordEvent(){}},logger:{warn(){}}
 },async reply(text){replies.push(text);}};
 await claimPlugin.execute(ctx);
 assert.equal(award.bonusPoints,5);assert.equal(award.quality,4);assert.match(replies[0],/Aurora Crystal/);assert.match(replies[0],/Buff klaim/);assert.equal(group.activeDrop,null);
});
