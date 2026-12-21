import { randomBytes } from 'node:crypto';
import { formatDuration } from '../../utils/text.js';
import { getProgression } from '../../systems/progression/index.js';
import { getRelationshipProfile } from '../../systems/relationship/engine.js';

export default {
  name:'status',aliases:['me-status'],category:'USER',usage:'',
  description:'Kartu status akun landscape dengan keamanan, progression, wallet, dan AI relationship.',
  capabilities:['database-heavy','render'],complexity:2,freeEnergy:true,
  async execute(ctx){
    const user=await ctx.app.users.getStatus(ctx.senderId);
    const progression=getProgression(user.xp||0);
    const relationship=getRelationshipProfile(user);
    const groupDrop=ctx.group?.activeDrop
      ?ctx.group.activeDrop.name+' active — ends in '+formatDuration(ctx.group.activeDrop.expiresAt-Date.now())
      :ctx.group?.nextDropAt?'Next drop in '+formatDuration(ctx.group.nextDropAt-Date.now()):'Not available in private chat';
    const banned=Boolean(user.bannedUntil>Date.now());
    const banText=banned?'Active for '+formatDuration(user.bannedUntil-Date.now())+' more':'No active ban';
    const wallet=ctx.app.databases.get('economy').get(ctx.senderId,{coins:0});
    const image=await ctx.app.canvas.status({
      name:user.name||ctx.senderName,level:progression.level,rank:progression.rank,role:progression.role,progress:progression.progress,xp:user.xp||0,
      energy:user.energy,coins:wallet.coins||0,points:user.points||0,warnings:user.warnings||0,
      banned,banText,drop:groupDrop,mood:relationship.mood,
      closeness:relationship.closeness,relationship:relationship.level
    });
    const token=randomBytes(32).toString('hex');
    const expiresAt=Date.now()+24*60*60*1000;
    await ctx.app.databases.get('dashboard-links').set(token,{userId:ctx.senderId,expiresAt,createdAt:Date.now()});
    const statusUrl=ctx.publicUrl?ctx.publicUrl+'/status/'+token:null;
    const body=[
      '*STATUS '+(user.name||ctx.senderName)+'*',
      'Banned: '+(banned?'Active':'Not active'),
      'Warning: '+(user.warnings||0)+'/5',
      'Rank: '+progression.rank,
      'Progression title: '+progression.role,
      'Level: '+progression.level+' ('+progression.progress+'% to next level)',
      'XP: '+(user.xp||0),
      'Daily tasks: '+Number(user.progressionDaily?.taskCount||0),
      'Active streak: '+Number(user.progressionDaily?.streakDays||0)+' hari',
      'Daily XP: '+Number(user.progressionDaily?.xp||0)+' / 300',
      'Energy: '+user.energy+'%',
      'Coins: '+(wallet.coins||0),
      'Points: '+(user.points||0),
      'AI role: '+relationship.role+' / Lv.'+relationship.level,
      'AI closeness: '+relationship.closeness+'/1000 · trust '+Math.round(relationship.trust)+'/100',
      'Warmth: '+Math.round(relationship.warmth)+' · extroversion '+Math.round(relationship.extroversion),
      'Excitement: '+Math.round(relationship.excitement)+' · irritation '+Math.round(relationship.irritation),
      'AI mood: '+relationship.mood,
      'Group drop: '+groupDrop
    ].join('\n');
    await ctx.reply(body,{
      image,footer:'OCARLIZ BOT  •  ACCOUNT STATUS',
      ...(statusUrl?{urlButton:{text:'Open full status',url:statusUrl}}:{})
    });
  }
};
