import test from 'node:test';import assert from 'node:assert/strict';
import{evolveRelationship,getRelationshipProfile,relationshipPrompt,relationshipUserFields}from'../src/systems/relationship/engine.js';
test('relationship warms up through successful positive interactions',()=>{
 let user={};const first=evolveRelationship(user,'Halo',1000);user={...user,...relationshipUserFields(first)};
 assert.equal(first.role,'Orang Asing');assert.equal(first.mood,'reserved');
 for(let i=0;i<30;i++)user={...user,...relationshipUserFields(evolveRelationship(user,'Terima kasih, kamu membantu',2000+i))};
 const p=getRelationshipProfile(user);assert.ok(p.closeness>first.closeness);assert.ok(p.warmth>first.warmth);assert.ok(p.extroversion>first.extroversion);
});
test('repeated hostile pressure leads to firm angry style without retaliation',()=>{
 let user={};for(let i=0;i<8;i++)user={...user,...relationshipUserFields(evolveRelationship(user,'Kamu bodoh, jawab sekarang, jangan banyak alasan',1000+i))};
 const p=getRelationshipProfile(user);assert.equal(p.mood,'angry');assert.ok(p.irritation<=100);assert.match(relationshipPrompt(p),/Jangan menyerang pribadi/);
});
test('relationship values remain bounded',()=>{const p=getRelationshipProfile({aiCloseness:5000,aiTrust:-5,aiIrritation:200});assert.equal(p.closeness,1000);assert.equal(p.level,7);assert.equal(p.trust,0);assert.equal(p.irritation,100);});