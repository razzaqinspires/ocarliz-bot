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
    const rarityQuality = { common: 2, uncommon: 3, rare: 4, epic: 5, legendary: 5 };
    const taskReward = await ctx.app.progressionRewards?.award({
      userId: ctx.senderId,
      eventId: 'drop:' + drop.id + ':' + ctx.senderId,
      kind: 'item-drop',
      plugin: { name: 'claim', category: 'GAME', capabilities: ['database-heavy', 'performance'], complexity: 2 },
      quality: rarityQuality[String(drop.rarity || '').toLowerCase()] || 3
    }).catch(error => {
      ctx.app.logger.warn({ err: error, dropId: drop.id, userId: ctx.senderId }, 'Item-drop progression reward failed');
      return null;
    });
    const earned = taskReward?.reward || { xp: 0, coins: 0 };
    await ctx.reply(`Item ${drop.name} berhasil diklaim. +${points} poin · +${earned.xp} XP · +${earned.coins} coins.`);
  }
};
