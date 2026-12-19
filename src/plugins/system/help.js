export default {
  name: 'help', aliases: ['info'], category: 'SYSTEM', usage: '<nama-perintah>', description: 'Menampilkan deskripsi, format argumen, aksesibilitas, dan cooldown sebuah perintah.', capabilities: [], complexity: 1,
  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    const rawName = ctx.args[0] || '';
    const name = (rawName.startsWith(prefix) ? rawName.slice(prefix.length) : rawName).toLowerCase();
    if (!name) return ctx.reply(`Gunakan ${prefix}help nama-perintah atau ${prefix}nama-perintah -- help.`);
    const plugin = ctx.app.registry.get(name);
    if (!plugin) return ctx.reply(`Perintah ${prefix}${name} tidak ditemukan.`);
    const policy = ctx.app.databases.get('cooldown-policies').get(plugin.name, { seconds: 'otomatis' });
    const access = [plugin.ownerOnly ? 'Owner' : null, plugin.adminOnly ? 'Admin grup + Owner' : null, plugin.groupOnly ? 'Khusus grup' : null].filter(Boolean).join(', ') || 'Semua pengguna';
    const category = plugin.commandCategories?.[name] || plugin.category;
    await ctx.reply(`*HELP ${prefix}${name}*\nKategori: ${category}\nFormat: ${prefix}${name} ${plugin.usage}\nAkses: ${access}\nCooldown: ${policy.seconds}s (${policy.reason || 'policy worker'})\nEnergi: dinamis berdasarkan kemampuan perintah\n\n${plugin.description}`);
  }
};
