export default {
  name: 'groupdesc', aliases: ['setgroupdesc'], category: 'GROUP', usage: '<deskripsi baru>', description: 'Mengubah deskripsi grup WhatsApp.', groupOnly: true, adminOnly: true, capabilities: ['group-mutation'], complexity: 2,
  async execute(ctx) {
    if (!ctx.query) return ctx.reply('Masukkan deskripsi grup baru.');
    await ctx.sock.groupUpdateDescription(ctx.chatId, ctx.query.slice(0, 2048));
    ctx.group.desc = ctx.query.slice(0, 2048); await ctx.app.groups.save(ctx.group);
    await ctx.reply('Deskripsi grup berhasil diperbarui.');
  }
};
