export default {
  name: 'welcome', aliases: ['goodbye'], category: 'GROUP', usage: '[on|off]', description: 'Mengaktifkan atau mematikan kartu welcome/left untuk grup ini.', groupOnly: true, adminOnly: true, capabilities: ['group-mutation'], complexity: 2,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .welcome on atau .welcome off.', { quickReplies: [{ text: 'Aktifkan', id: '.welcome on' }, { text: 'Nonaktifkan', id: '.welcome off' }] });
    ctx.group.welcome = value === 'on';
    await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Welcome/left ${ctx.group.welcome ? 'diaktifkan' : 'dinonaktifkan'} untuk grup ini.`, { quickReplies: [{ text: 'Aktifkan', id: '.welcome on' }, { text: 'Nonaktifkan', id: '.welcome off' }] });
  }
};
