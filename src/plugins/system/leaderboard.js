export default {
  name: 'leaderboard', aliases: ['lb', 'top'], category: 'SYSTEM', usage: '[commands|users]', description: 'Menampilkan peringkat aktivitas pengguna atau statistik hit setiap perintah.', capabilities: ['database-heavy'], complexity: 2,
  async execute(ctx) {
    const mode = (ctx.args[0] || 'users').toLowerCase();
    if (mode === 'commands') {
      const rows = ctx.app.leaderboard.topCommands(20);
      await ctx.reply(`*COMMAND HIT LEADERBOARD*\n${rows.map((row, i) => `${i + 1}. .${row.name} — ${row.hits} hit / ${row.users} user`).join('\n') || 'Belum ada statistik.'}`, { quickReplies: [{ text: 'Top pengguna', id: '.leaderboard users' }, { text: 'Top command', id: '.leaderboard commands' }] });
    } else {
      const rows = ctx.app.leaderboard.topUsers(10);
      await ctx.reply(`*USER XP LEADERBOARD*\n${rows.map(row => `${row.rank}. ${row.name || row.id} — Lv.${row.level} / ${row.xp} XP / ${row.coins} coin`).join('\n') || 'Belum ada statistik.'}`, { quickReplies: [{ text: 'Top pengguna', id: '.leaderboard users' }, { text: 'Top command', id: '.leaderboard commands' }] });
    }
  }
};
