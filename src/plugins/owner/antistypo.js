export default {
  name: 'antistypo', aliases: ['typo'], category: 'OWNER', usage: '[on|off]', description: 'Mengaktifkan atau menonaktifkan pendeteksi typo dan tombol saran command.', ownerOnly: true, hidden: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .antistypo on atau .antistypo off.', { quickReplies: [{ text: 'Aktifkan', id: '.antistypo on' }, { text: 'Nonaktifkan', id: '.antistypo off' }] });
    const db = ctx.app.databases.get('owner-config'); const cfg = db.get('global', {}); cfg.antiTypo = value === 'on'; await db.set('global', cfg);
    await ctx.reply(`Anti-typo ${cfg.antiTypo ? 'aktif' : 'nonaktif'}.`, { quickReplies: [{ text: 'Aktifkan', id: '.antistypo on' }, { text: 'Nonaktifkan', id: '.antistypo off' }] });
  }
};
