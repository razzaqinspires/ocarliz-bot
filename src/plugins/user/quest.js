export default {
 name:'quest',aliases:['quests','mission','missions'],category:'GAME',usage:'',
 description:'Misi harian/mingguan, achievement, kontribusi komunitas, dan rangkaian pekerjaan.',
 capabilities:['database-heavy'],complexity:2,freeEnergy:true,
 async execute(ctx){
  const s=await ctx.app.questEngine.getOverview(ctx.senderId),fmt=q=>(q.completedAt?'✓ ':'› ')+q.title+' — '+q.progress+'/'+q.goal,c=s.workChain,next=['command','ai','game','claim'][c.steps.length]||'command';
  const lines=['*OCARLIZ QUEST JOURNAL*','Daily quests · '+s.daily.key,...s.daily.quests.map(fmt),'','Weekly quests · '+s.weekly.key,...s.weekly.quests.map(fmt),'','*WORK CHAIN*','command → AI → game → claim','Progress '+c.steps.length+'/4 · berikutnya: '+next,'','*ACHIEVEMENTS*',...(s.achievements.length?s.achievements.slice(-8).reverse().map(a=>'◆ '+a.title+' ['+a.rarity+']'):['Belum ada achievement.']),'','Quest selesai: '+s.allTime.questCompletions,'Kontribusi grup: '+s.allTime.groupContributions,'Rangkaian kerja: '+s.allTime.workChains];
  const locked=(s.achievementProgress||[]).filter(a=>!a.unlocked).sort((a,b)=>({LEGENDARY:0,EPIC:1,RARE:2,COMMON:3}[a.rarity]-({LEGENDARY:0,EPIC:1,RARE:2,COMMON:3}[b.rarity]))).slice(0,4);
  if(locked.length)lines.push('','*ACHIEVEMENT TARGETS*',...locked.map(a=>'◇ '+a.title+' ['+a.rarity+'] — '+a.progress+'/'+a.goal));
  if(ctx.group){const top=await ctx.app.questEngine.getGroupLeaderboard(ctx.chatId,5);lines.push('','*KONTRIBUTOR GRUP*',...(top.length?top.map((v,i)=>{const u=ctx.app.databases.get('users').get(v.id,{});return(i+1)+'. '+String(u.name||('Member '+(i+1))).slice(0,32)+' — '+v.contributions;}):['Belum ada data.']));}
  await ctx.reply(lines.join('\n'),{footer:'OCARLIZ BOT · QUEST ENGINE',quickReplies:[{text:'Quest',id:'.quest'},{text:'Profile',id:'.profile'},{text:'AI relationship',id:'.relationship'}]});
 }
};