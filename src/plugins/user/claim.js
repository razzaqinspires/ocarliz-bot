export default {
  name: 'claim', aliases: ['ambil'], category: 'GAME', usage: '', description: 'Mengambil item drop aktif pada grup saat ini.', groupOnly: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    if (!ctx.group?.activeDrop || ctx.group.activeDrop.expiresAt < Date.now()) return ctx.reply('Belum ada item drop aktif di grup ini.');
    if (ctx.group.activeDrop.claimedBy) return ctx.reply('Item drop ini sudah diklaim anggota lain.');
    const drop = ctx.group.activeDrop;
    drop.claimedBy = ctx.senderId; drop.claimedAt = Date.now();
    ctx.group.activeDrop = null;
    await ctx.app.groups.save(ctx.group);
    const user = await ctx.app.users.ensure(ctx.senderId, ctx.senderName);
    const points = drop.points || 1;
    user.points = (user.points || 0) + points;
    await ctx.app.databases.get('users').set(ctx.senderId, user);
    await ctx.reply(`Item ${drop.name} berhasil diklaim. +${points} poin.`);
  }
};
