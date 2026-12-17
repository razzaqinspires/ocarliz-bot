export default {
  name: 'mute', aliases: ['botmute'], category: 'GROUP', usage: '[on|off]', description: 'Mengunci atau membuka akses bot untuk grup ini. Default grup baru adalah mute.', groupOnly: true, ownerOnly: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const value = (ctx.args[0] || '').toLowerCase();
    if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .mute on untuk mematikan bot di grup atau .mute off untuk mengaktifkan.', { quickReplies: [{ text: 'Mute Bot', id: '.mute on' }, { text: 'Aktifkan Bot', id: '.mute off' }] });
    ctx.group.botMuted = value === 'on';
    await ctx.app.groups.save(ctx.group);
    await ctx.reply(`Bot ${ctx.group.botMuted ? 'dimute' : 'diaktifkan'} pada grup ini.`, { quickReplies: [{ text: 'Mute Bot', id: '.mute on' }, { text: 'Aktifkan Bot', id: '.mute off' }] });
  }
};
