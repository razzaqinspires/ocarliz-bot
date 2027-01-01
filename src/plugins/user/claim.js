export default {
 name:'claim',aliases:['ambil'],category:'GAME',usage:'',description:'Mengambil item drop aktif pada grup saat ini.',groupOnly:true,capabilities:['database-heavy'],complexity:1,
 async execute(ctx){
  const drop=ctx.group?.activeDrop;
  const now=Date.now();
  if(!drop)return ctx.reply('Belum ada item drop aktif di grup ini.');
  if(Number(drop.expiresAt)<now&&!drop.claimedBy)return ctx.reply('Waktu klaim item drop ini sudah berakhir.');
  if(drop.claimedBy&&drop.claimedBy!==ctx.senderId)return ctx.reply('Item drop ini sudah diklaim anggota lain.');
  const dropEventId=String(drop.id||('drop:'+String(drop.itemId||'unknown')+':'+String(drop.createdAt||drop.expiresAt||0)));
  drop.claimedBy=ctx.senderId;
  drop.claimedAt=Number(drop.claimedAt)||now;
  drop.claimStatus='pending';
  await ctx.app.groups.save(ctx.group);
  await ctx.app.users.ensure(ctx.senderId,ctx.senderName);
  const itemId=String(drop.itemId||'');
  const granted=await ctx.app.inventory.grantDrop({
   userId:ctx.senderId,
   itemId,
   eventId:'inventory:'+dropEventId+':'+ctx.senderId
  });
  const points=Math.max(0,Number(drop.points)||1);
  const buff=drop.buff&&typeof drop.buff==='object'?drop.buff:{};
  const pointBonus=Math.max(0,Math.min(10,Math.floor(Number(buff.pointBonus)||0)));
  const qualityBonus=Math.max(0,Math.min(2,Math.floor(Number(buff.qualityBonus)||0)));
  const rarityQuality={common:2,uncommon:3,rare:4,epic:5,legendary:5,mythic:5};
  const quality=Math.min(5,(rarityQuality[String(drop.rarity||'').toLowerCase()]||3)+qualityBonus);
  const taskReward=await ctx.app.progressionRewards.award({
   userId:ctx.senderId,eventId:'drop:'+dropEventId+':'+ctx.senderId,kind:'item-drop',
   plugin:{name:'claim',category:'GAME',capabilities:['database-heavy','performance'],complexity:2},
   quality,bonusPoints:points+pointBonus
  });
  const earned=taskReward?.reward||{xp:0,coins:0,points:0};
  await ctx.app.questEngine?.recordEvent({userId:ctx.senderId,eventId:'claim:'+dropEventId+':'+ctx.senderId,kind:'claim'})
   .catch(error=>ctx.app.logger.warn({err:error,dropId:dropEventId,userId:ctx.senderId},'Quest claim tracking failed'));
  drop.claimStatus='complete';
  ctx.group.activeDrop=null;
  await ctx.app.groups.save(ctx.group);
  const lines=[
   'Item '+drop.name+' berhasil diklaim dan masuk ke Inventory.',
   'Jumlah tersimpan: '+granted.quantity+'.',
   '+'+earned.points+' poin · +'+earned.xp+' XP · +'+earned.coins+' coins.'
  ];
  if(buff.description)lines.push('Buff klaim: '+buff.description);
  if(granted.duplicate)lines.push('Catatan: event claim terdeteksi duplikat; item tidak ditambahkan dua kali.');
  await ctx.reply(lines.join('\n'));
 }
};
