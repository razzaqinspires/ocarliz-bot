import { getProgression } from '../../systems/progression/index.js';
import { getRelationshipProfile } from '../../systems/relationship/engine.js';

export default {
  name:'profile',aliases:['me','profil'],category:'USER',usage:'',
  description:'Kartu profil visual landscape dengan progression, wallet, AI relationship, dan aktivitas.',
  capabilities:['render','database-heavy'],complexity:2,
  async execute(ctx){
    const progression=getProgression(ctx.user.xp||0);
    const relationship=getRelationshipProfile(ctx.user);
    const wallet=ctx.app.databases.get('economy').get(ctx.senderId,{coins:0});
    const commandHits=Object.values(ctx.user.commandHits||{}).reduce((a,b)=>a+b,0);
    const premium = ctx.app.premium.getStatus(ctx.senderId);
    const image=await ctx.app.canvas.profile({
      name:ctx.user.name||ctx.senderName,level:progression.level,progress:progression.progress,
      closeness:relationship.closeness,mood:relationship.mood,energy:ctx.user.energy,
      coins:wallet.coins||0,points:ctx.user.points||0,xp:ctx.user.xp||0,
      rank:progression.rank,role:progression.role,warnings:ctx.user.warnings||0,
      commandHits,messages:ctx.user.totalMessages||0,relationship:ctx.user.aiRelationshipLevel||1
    });
    const body = [
      '*' + (ctx.user.name || ctx.senderName) + ' — PROFILE*',
      '',
      '*PROGRESSION*',
      'Rank: ' + progression.rank,
      'Progression title: ' + progression.role,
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
      'AI role: ' + relationship.role + ' · Level ' + relationship.level + '/7',
      'Closeness: ' + relationship.closeness + '/1000 · Trust: ' + Math.round(relationship.trust) + '/100',
      'Warmth: ' + Math.round(relationship.warmth) + ' · Extroversion: ' + Math.round(relationship.extroversion),
      'Excitement: ' + Math.round(relationship.excitement) + ' · Irritation: ' + Math.round(relationship.irritation),
      'Mood: ' + relationship.mood,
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
