export default {
  name: 'antispam', aliases: ['anti-spam'], category: 'GROUP', usage: '[on|off]', description: 'Membatasi spam command di grup. Anti-spam pesan non-command berlaku di chat pribadi.', groupOnly: true, ownerOnly: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .antispam on atau .antispam off.', { quickReplies: [{ text: 'Aktifkan', id: '.antispam on' }, { text: 'Nonaktifkan', id: '.antispam off' }] });
    ctx.group.antiSpam = value === 'on'; await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Anti-spam command ${value === 'on' ? 'aktif' : 'nonaktif'} di grup ini.`, { quickReplies: [{ text: 'Aktifkan', id: '.antispam on' }, { text: 'Nonaktifkan', id: '.antispam off' }] });
  }
};
