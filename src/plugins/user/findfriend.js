export default {
  name: 'findfriend', aliases: ['cariteman', 'temanacak'], category: 'SOCIAL', usage: '', description: 'Memilih acak anggota direktori yang secara eksplisit menyetujui berbagi kontak.', capabilities: ['database-heavy'], complexity: 2,
  async execute(ctx) {
    const list = ctx.app.databases.get('contacts').values().filter(item => item.optIn && item.phone && item.jid !== ctx.senderId);
    if (!list.length) return ctx.reply('Belum ada kontak yang memberikan persetujuan untuk fitur cari teman.');
    const selected = list[Math.floor(Math.random() * list.length)];
    await ctx.reply(`Teman acak: ${selected.name || 'Kontak Ocarliz'}\nWhatsApp: https://wa.me/${selected.phone}\nKontak ini hanya tampil karena pemiliknya telah opt-in.`);
  }
};
