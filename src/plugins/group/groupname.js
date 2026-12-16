export default {
  name: 'groupname', aliases: ['setgroupname'], category: 'GROUP', usage: '<nama baru>', description: 'Mengubah nama grup WhatsApp.', groupOnly: true, adminOnly: true, capabilities: ['group-mutation'], complexity: 2,
  async execute(ctx) {
    if (!ctx.query) return ctx.reply('Masukkan nama grup baru.');
    await ctx.sock.groupUpdateSubject(ctx.chatId, ctx.query.slice(0, 100));
    ctx.group.subject = ctx.query.slice(0, 100); await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Nama grup diperbarui menjadi: ${ctx.group.subject}`);
  }
};
