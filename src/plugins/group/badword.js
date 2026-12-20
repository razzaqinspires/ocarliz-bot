export default {
  name: 'badword', aliases: ['antibadword', 'anti-kasar'], category: 'GROUP',
  usage: '[on|off|list|add <kata>|remove <kata>|reset]',
  description: 'Mengelola moderasi kata kasar grup dengan lima tahap warning.',
  groupOnly: true, adminOnly: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'status').toLowerCase();
    if (action === 'on' || action === 'off') {
      ctx.group.antiBadWord = action === 'on'; await ctx.app.groups.save(ctx.group);
      return ctx.reply('Anti-badword ' + (ctx.group.antiBadWord ? 'aktif' : 'nonaktif') + ' di grup ini.');
    }
    const defaults = ['anjing', 'bangsat', 'kontol', 'memek', 'bajingan'];
    const words = Array.isArray(ctx.group.badWords) ? [...ctx.group.badWords] : defaults;
    if (action === 'list' || action === 'status') return ctx.reply('*DAFTAR BADWORD*\\n' + (words.length ? words.join(', ') : '(kosong)') + '\\nStatus: ' + (ctx.group.antiBadWord ? 'ON' : 'OFF'));
    const word = ctx.args.slice(1).join(' ').trim().toLowerCase();
    if (action === 'add' && word) { if (!words.includes(word)) words.push(word); }
    else if (action === 'remove' && word) {
      ctx.group.badWords = words.filter(item => item !== word); await ctx.app.groups.save(ctx.group);
      return ctx.reply('Kata "' + word + '" dihapus dari daftar.');
    } else if (action === 'reset') {
      ctx.group.badWords = defaults; await ctx.app.groups.save(ctx.group);
      return ctx.reply('Daftar badword dikembalikan ke daftar bawaan.');
    } else return ctx.reply('Gunakan .badword on/off/list/add <kata>/remove <kata>/reset.');
    ctx.group.badWords = words; await ctx.app.groups.save(ctx.group);
    return ctx.reply('Kata "' + word + '" ditambahkan.');
  }
};