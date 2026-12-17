import { randomBytes } from 'node:crypto';
import { formatDuration } from '../../utils/text.js';
import { levelFromXp } from '../../services/user-service.js';

export default {
  name: 'status', aliases: ['me-status'], category: 'USER', usage: '', description: 'Menampilkan status akun sendiri termasuk ban, energi, XP, level, dan drop grup.', capabilities: ['database-heavy'], complexity: 1, freeEnergy: true,
  async execute(ctx) {
    const user = await ctx.app.users.getStatus(ctx.senderId);
    const level = levelFromXp(user.xp || 0);
    const groupDrop = ctx.group?.activeDrop
      ? `${ctx.group.activeDrop.name} aktif — berakhir dalam ${formatDuration(ctx.group.activeDrop.expiresAt - Date.now())}`
      : ctx.group?.nextDropAt ? `drop berikutnya dalam ${formatDuration(ctx.group.nextDropAt - Date.now())}` : 'Tidak tersedia di chat pribadi';
    const ban = user.bannedUntil > Date.now() ? `AKTIF — ${formatDuration(user.bannedUntil - Date.now())} lagi` : 'Tidak aktif';
    const token = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    await ctx.app.databases.get('dashboard-links').set(token, { userId: ctx.senderId, expiresAt, createdAt: Date.now() });
    const statusUrl = ctx.publicUrl ? `${ctx.publicUrl}/status/${token}` : null;
    await ctx.reply([
      `*STATUS ${user.name || ctx.senderName}*`,
      `Banned: ${ban}`,
      `Warning: ${user.warnings || 0}/5`,
      `Level: ${level.level} (${level.progress}% menuju level berikutnya)`,
      `XP: ${user.xp || 0}`,
      `Energi: ${user.energy}%`,
      `Coin: ${(ctx.app.databases.get('economy').get(ctx.senderId, { coins: 0 })).coins || 0}`,
      `Poin: ${user.points || 0}`,
      `AI closeness: ${user.aiCloseness || 0} / relationship Lv.${user.aiRelationshipLevel || 1}`,
      `Mood AI: ${user.aiMood || 'calm'}`,
      `Drop grup berikutnya: ${groupDrop}`
    ].join('\n'), { ...(statusUrl ? { urlButton: { text: 'Buka status lengkap', url: statusUrl } } : {}) });
  }
};
