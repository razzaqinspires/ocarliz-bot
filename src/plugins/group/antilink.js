export default {
  name: 'antilink', aliases: ['anti-link'], category: 'GROUP', usage: '[on|off]', description: 'Menghapus undangan grup WhatsApp lain dan memberi warning sampai lima kali.', groupOnly: true, ownerOnly: true, capabilities: ['database-heavy'], complexity: 2,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .antilink on atau .antilink off.', { quickReplies: [{ text: 'Aktifkan', id: '.antilink on' }, { text: 'Nonaktifkan', id: '.antilink off' }] });
    ctx.group.antiLink = value === 'on'; await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Anti-link ${value === 'on' ? 'aktif' : 'nonaktif'} di grup ini.`, { quickReplies: [{ text: 'Aktifkan', id: '.antilink on' }, { text: 'Nonaktifkan', id: '.antilink off' }] });
  }
};
