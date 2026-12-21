export default {
  name:'leaderboard',aliases:['lb','top'],category:'SYSTEM',usage:'[commands|users]',
  description:'Leaderboard visual untuk XP pengguna atau statistik penggunaan command.',
  capabilities:['database-heavy','render'],complexity:2,
  async execute(ctx){
    const mode=(ctx.args[0]||'users').toLowerCase()==='commands'?'commands':'users';
    const rows=mode==='commands'?ctx.app.leaderboard.topCommands(15):ctx.app.leaderboard.topUsers(15);
    const image=await ctx.app.canvas.leaderboard({
      title:mode==='commands'?'Command Performance':'User XP Leaderboard',
      rows,mode
    });
    const body=mode==='commands'
      ?'*COMMAND PERFORMANCE LEADERBOARD*\n'+(rows.map((row,i)=>(i+1)+'. '+row.name+' — '+row.hits+' hits / '+row.users+' users').join('\n')||'No command statistics yet.')
      :'*USER XP LEADERBOARD*\n'+(rows.map(row=>row.rank+'. '+(row.name||row.id)+' — '+(row.rankName||'BRONZE')+' · '+(row.role||'Novice')+' / Lv.'+row.level+' / '+row.xp+' XP / '+row.coins+' coins').join('\n')||'No user statistics yet.');
    await ctx.reply(body,{
      image,footer:'OCARLIZ BOT  •  COMMUNITY RANKINGS',
      quickReplies:[{text:'Top users',id:'.leaderboard users'},{text:'Top commands',id:'.leaderboard commands'}]
    });
  }
};
