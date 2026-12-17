export default {
  name: 'autoreaction', aliases: ['autoreact'], category: 'OWNER', usage: '[on|off]', description: 'Mengaktifkan reaction proses dan hasil pada setiap command secara global.', ownerOnly: true, hidden: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .autoreaction on atau .autoreaction off.', { quickReplies: [{ text: 'Aktifkan', id: '.autoreaction on' }, { text: 'Nonaktifkan', id: '.autoreaction off' }] });
    const db = ctx.app.databases.get('owner-config');
    const cfg = db.get('global', {}); cfg.autoReaction = value === 'on'; await db.set('global', cfg);
    await ctx.reply(`Auto-reaction ${cfg.autoReaction ? 'aktif' : 'nonaktif'} secara global.`, { quickReplies: [{ text: 'Aktifkan', id: '.autoreaction on' }, { text: 'Nonaktifkan', id: '.autoreaction off' }] });
  }
};
