export default {
  name: 'tagall', aliases: ['everyone', 'mentionall'], category: 'GROUP', usage: '[pesan]', description: 'Menandai peserta grup menggunakan cache metadata lokal.', groupOnly: true, adminOnly: true, capabilities: ['database-heavy'], complexity: 3,
  async execute(ctx) {
    const participants = ctx.app.groups.participantJids(ctx.group);
    if (!participants.length) return ctx.reply('Daftar peserta belum tersedia.');
    const mentions = participants.slice(0, 100);
    const tags = mentions.map(jid => `@${jid.split('@')[0]}`).join(' ');
    await ctx.sock.sendMessage(ctx.chatId, { text: `${ctx.query || 'Perhatian semua anggota:'}\n\n${tags}`, mentions });
    await ctx.reply(`Tagall terkirim untuk ${mentions.length} peserta.`);
  }
};
