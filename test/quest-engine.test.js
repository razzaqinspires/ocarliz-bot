import test from 'node:test';import assert from 'node:assert/strict';import{QuestEngine}from'../src/services/quest-engine.js';
class DB{constructor(){this.m=new Map();}get(k,d){return this.m.has(k)?structuredClone(this.m.get(k)):d;}async set(k,v){this.m.set(k,structuredClone(v));}}
function setup(){const db=new DB(),rewards=[];let now=Date.parse('2026-12-21T05:00:00Z');return{engine:new QuestEngine({databases:{get:()=>db},progressionRewards:{async award(v){rewards.push(v);return{};}},timezone:'Asia/Jakarta',now:()=>now}),db,rewards,advance:n=>now+=n};}
test('daily and weekly quests select three stable objectives',async()=>{const{engine}=setup(),a=await engine.getOverview('u'),b=await engine.getOverview('u');assert.equal(a.daily.quests.length,3);assert.equal(a.weekly.quests.length,3);assert.deepEqual(a.daily.quests.map(q=>q.id),b.daily.quests.map(q=>q.id));});
test('ordered work chain issues one special worker reward',async()=>{const{engine,rewards}=setup();for(const[i,kind]of['command','ai','game','claim'].entries())await engine.recordEvent({userId:'u',eventId:'e'+i,kind,metadata:{won:true}});assert.equal(rewards.filter(x=>x.kind==='work-chain').length,1);assert.equal((await engine.getOverview('u')).allTime.workChains,1);});
test('duplicate claim event increments claim metric only once',async()=>{const{engine,db}=setup();await engine.recordEvent({userId:'u',eventId:'one',kind:'claim'});assert.equal((await engine.recordEvent({userId:'u',eventId:'one',kind:'claim'})).duplicate,true);assert.equal(db.get('u').allTime.claims,1);});
test('group cooldown, leaderboard and fifth-contribution reward work',async()=>{const{engine,rewards,advance}=setup();for(let i=0;i<5;i++){await engine.recordContribution({userId:'u',groupId:'g',eventId:'g'+i,textLength:30});if(i<4)advance(61000);}assert.equal((await engine.getOverview('u')).allTime.groupContributions,5);assert.equal((await engine.getGroupLeaderboard('g'))[0].contributions,5);assert.ok(rewards.some(x=>x.kind==='community'));assert.equal((await engine.recordContribution({userId:'u',groupId:'g',eventId:'quick',textLength:30})).throttled,true);});
test('concurrent contributions from different users are not lost in group leaderboard',async()=>{
 const{engine,db}=setup();
 await Promise.all(Array.from({length:20},(_,i)=>engine.recordContribution({userId:'u'+i,groupId:'shared',eventId:'evt'+i,textLength:24})));
 const group=db.get('group:shared',{contributions:{}});
 assert.equal(Object.values(group.contributions).reduce((a,b)=>a+b,0),20);
 assert.equal((await engine.getGroupLeaderboard('shared',10)).length,10);
});
test('overview exposes progress toward locked achievements',async()=>{
 const{engine}=setup();const s=await engine.getOverview('u');
 assert.ok(Array.isArray(s.achievementProgress));
 assert.ok(s.achievementProgress.every(a=>typeof a.progress==='number'&&typeof a.unlocked==='boolean'));
});