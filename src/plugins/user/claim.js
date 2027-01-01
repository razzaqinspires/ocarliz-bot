export default {
 name:'claim',aliases:['ambil'],category:'GAME',usage:'',description:'Mengambil item drop aktif pada grup saat ini.',groupOnly:true,capabilities:['database-heavy'],complexity:1,
 async execute(ctx){
  if(!ctx.group?.activeDrop||ctx.group.activeDrop.expiresAt<Date.now())return ctx.reply('Belum ada item drop aktif di grup ini.');
  if(ctx.group.activeDrop.claimedBy)return ctx.reply('Item drop ini sudah diklaim anggota lain.');
  const drop=ctx.group.activeDrop;drop.claimedBy=ctx.senderId;drop.claimedAt=Date.now();ctx.group.activeDrop=null;
  await ctx.app.groups.save(ctx.group);await ctx.app.users.ensure(ctx.senderId,ctx.senderName);
  const points=Math.max(0,Number(drop.points)||1);
  const buff=drop.buff&&typeof drop.buff==='object'?drop.buff:{};
  const pointBonus=Math.max(0,Math.min(10,Math.floor(Number(buff.pointBonus)||0)));
  const qualityBonus=Math.max(0,Math.min(2,Math.floor(Number(buff.qualityBonus)||0)));
  const rarityQuality={common:2,uncommon:3,rare:4,epic:5,legendary:5,mythic:5};
  const quality=Math.min(5,(rarityQuality[String(drop.rarity||'').toLowerCase()]||3)+qualityBonus);
  const taskReward=await ctx.app.progressionRewards?.award({
   userId:ctx.senderId,eventId:'drop:'+drop.id+':'+ctx.senderId,kind:'item-drop',
   plugin:{name:'claim',category:'GAME',capabilities:['database-heavy','performance'],complexity:2},
   quality,bonusPoints:points+pointBonus
  }).catch(error=>{ctx.app.logger.warn({err:error,dropId:drop.id,userId:ctx.senderId},'Item-drop progression reward failed');return null;});
  const earned=taskReward?.reward||{xp:0,coins:0,points:0};
  await ctx.app.questEngine?.recordEvent({userId:ctx.senderId,eventId:'claim:'+drop.id+':'+ctx.senderId,kind:'claim'})
   .catch(error=>ctx.app.logger.warn({err:error,dropId:drop.id,userId:ctx.senderId},'Quest claim tracking failed'));
  const lines=['Item '+drop.name+' berhasil diklaim.','+'+earned.points+' poin · +'+earned.xp+' XP · +'+earned.coins+' coins.'];
  if(buff.description)lines.push('Buff klaim: '+buff.description);
  await ctx.reply(lines.join('\n'));
 }
};
