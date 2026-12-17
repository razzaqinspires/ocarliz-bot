export default {
  name: 'badword', aliases: ['antibadword', 'anti-kasar'], category: 'GROUP', usage: '[on|off]', description: 'Menghapus pesan berisi daftar kata kasar dan menerapkan lima tahap warning.', groupOnly: true, ownerOnly: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .badword on atau .badword off.', { quickReplies: [{ text: 'Aktifkan', id: '.badword on' }, { text: 'Nonaktifkan', id: '.badword off' }] });
    ctx.group.antiBadWord = value === 'on'; await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Anti-badword ${value === 'on' ? 'aktif' : 'nonaktif'} di grup ini.`, { quickReplies: [{ text: 'Aktifkan', id: '.badword on' }, { text: 'Nonaktifkan', id: '.badword off' }] });
  }
};
