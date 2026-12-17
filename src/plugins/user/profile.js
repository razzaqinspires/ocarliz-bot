import { levelFromXp } from '../../services/user-service.js';

export default {
  name:'profile',aliases:['me','profil'],category:'USER',usage:'',
  description:'Kartu profil visual landscape dengan progression, wallet, AI relationship, dan aktivitas.',
  capabilities:['render','database-heavy'],complexity:2,
  async execute(ctx){
    const level=levelFromXp(ctx.user.xp||0);
    const wallet=ctx.app.databases.get('economy').get(ctx.senderId,{coins:0});
    const commandHits=Object.values(ctx.user.commandHits||{}).reduce((a,b)=>a+b,0);
    const image=await ctx.app.canvas.profile({
      name:ctx.user.name||ctx.senderName,level:level.level,progress:level.progress,
      closeness:ctx.user.aiCloseness||0,mood:ctx.user.aiMood||'calm',energy:ctx.user.energy,
      coins:wallet.coins||0,points:ctx.user.points||0,xp:ctx.user.xp||0,
      rank:ctx.app.rankForLevel(level.level),warnings:ctx.user.warnings||0,
      commandHits,messages:ctx.user.totalMessages||0,relationship:ctx.user.aiRelationshipLevel||1
    });
    const body=[
      '*'+(ctx.user.name||ctx.senderName)+' — PROFILE*',
      'Rank: '+ctx.app.rankForLevel(level.level)+' · Level '+level.level,
      'XP: '+Number(ctx.user.xp||0).toLocaleString('id-ID')+' ('+level.progress+'%)',
      'Energy: '+ctx.user.energy+'%',
      'Coins: '+(wallet.coins||0)+' · Points: '+(ctx.user.points||0),
      'Command hits: '+commandHits+' · Messages: '+(ctx.user.totalMessages||0),
      'AI closeness: '+(ctx.user.aiCloseness||0)+' · Relationship Lv.'+(ctx.user.aiRelationshipLevel||1),
      'AI mood: '+(ctx.user.aiMood||'calm')+' · Warnings: '+(ctx.user.warnings||0)+'/5'
    ].join('\\n');
    await ctx.reply(body,{image,footer:'OCARLIZ BOT  •  PLAYER IDENTITY'});
  }
};
