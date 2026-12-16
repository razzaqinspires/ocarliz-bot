import { levelFromXp } from '../../services/user-service.js';

export default {
  name: 'profile', aliases: ['me', 'profil'], category: 'USER', usage: '', description: 'Menampilkan profil lengkap, level, energi, ekonomi, XP, kedekatan AI, dan mood.', capabilities: ['render', 'database-heavy'], complexity: 2,
  async execute(ctx) {
    const level = levelFromXp(ctx.user.xp || 0);
    const wallet = ctx.app.databases.get('economy').get(ctx.senderId, { coins: 0 });
    const image = await ctx.app.canvas.profile({ name: ctx.user.name || ctx.senderName, level: level.level, progress: level.progress, closeness: ctx.user.aiCloseness || 0, mood: ctx.user.aiMood || 'calm', energy: ctx.user.energy, coins: wallet.coins || 0, points: ctx.user.points || 0 });
    await ctx.reply([
      `*${ctx.user.name || ctx.senderName} — PROFILE*`,
      `Rank: ${ctx.app.rankForLevel(level.level)}`,
      `Level: ${level.level} | XP ${ctx.user.xp || 0} (${level.progress}%)`,
      `Energy: ${ctx.user.energy}%`,
      `Coins: ${wallet.coins || 0} | Points: ${ctx.user.points || 0}`,
      `Command hits: ${Object.values(ctx.user.commandHits || {}).reduce((a,b) => a + b, 0)}`,
      `AI closeness: ${ctx.user.aiCloseness || 0} | Relationship Lv.${ctx.user.aiRelationshipLevel || 1}`,
      `AI mood: ${ctx.user.aiMood || 'calm'}`,
      `Pesan AI: ${ctx.user.totalMessages || 0}`
    ].join('\n'), { image });
  }
};
