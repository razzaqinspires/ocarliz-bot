import { getProgression } from '../../systems/progression/index.js';

export default {
  name:'profile',aliases:['me','profil'],category:'USER',usage:'',
  description:'Kartu profil visual landscape dengan progression, wallet, AI relationship, dan aktivitas.',
  capabilities:['render','database-heavy'],complexity:2,
  async execute(ctx){
    const progression=getProgression(ctx.user.xp||0);
    const wallet=ctx.app.databases.get('economy').get(ctx.senderId,{coins:0});
    const commandHits=Object.values(ctx.user.commandHits||{}).reduce((a,b)=>a+b,0);
    const premium = ctx.app.premium.getStatus(ctx.senderId);
    const image=await ctx.app.canvas.profile({
      name:ctx.user.name||ctx.senderName,level:progression.level,progress:progression.progress,
      closeness:ctx.user.aiCloseness||0,mood:ctx.user.aiMood||'calm',energy:ctx.user.energy,
      coins:wallet.coins||0,points:ctx.user.points||0,xp:ctx.user.xp||0,
      rank:progression.rank,role:progression.role,warnings:ctx.user.warnings||0,
      commandHits,messages:ctx.user.totalMessages||0,relationship:ctx.user.aiRelationshipLevel||1
    });
    const body = [
      '*' + (ctx.user.name || ctx.senderName) + ' — PROFILE*',
      '',
      '*PROGRESSION*',
      'Rank: ' + progression.rank,
      'Role: ' + progression.role,
      'Level: ' + progression.level,
      'XP: ' + Number(ctx.user.xp || 0).toLocaleString('id-ID'),
      'Progress: ' + progression.progress + '% menuju level berikutnya',
      'Daily tasks: ' + Number(ctx.user.progressionDaily?.taskCount || 0),
      'Active streak: ' + Number(ctx.user.progressionDaily?.streakDays || 0) + ' hari',
      'Daily XP: ' + Number(ctx.user.progressionDaily?.xp || 0) + ' / 300',
      'Latest task: ' + (ctx.user.lastProgressionReward?.task || 'Belum ada'),
      'Latest reward: +' + Number(ctx.user.lastProgressionReward?.xp || 0) + ' XP · +' + Number(ctx.user.lastProgressionReward?.coins || 0) + ' coins',
      '',
      '*RESOURCES*',
      'Energy: ' + ctx.user.energy + '%',
      'Coins: ' + Number(wallet.coins || 0).toLocaleString('id-ID'),
      'Points: ' + Number(ctx.user.points || 0).toLocaleString('id-ID'),
      '',
      '*ACTIVITY*',
      'Command usage: ' + commandHits,
      'Messages: ' + Number(ctx.user.totalMessages || 0).toLocaleString('id-ID'),
      '',
      '*AI RELATIONSHIP*',
      'Closeness: ' + (ctx.user.aiCloseness || 0),
      'Relationship level: ' + (ctx.user.aiRelationshipLevel || 1),
      'Mood: ' + (ctx.user.aiMood || 'calm'),
      '',
      '*PREMIUM MEMBERSHIP*',
      'Status: ' + (premium.active ? 'PREMIUM' : 'FREE'),
      'Sisa waktu: ' + (premium.active ? premium.remainingLabel : '—'),
      'Berakhir: ' + (premium.active ? new Date(premium.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '—'),
      '',
      '*ACCOUNT SAFETY*',
      'Warnings: ' + (ctx.user.warnings || 0) + ' / 5'
    ].join('\n');
    await ctx.reply(body,{image,footer:'OCARLIZ BOT  •  PLAYER IDENTITY',quickReplies:[{text:'Premium plans',id:'.premium'},{text:'Refresh profile',id:'.profile'}]});
  }
};
