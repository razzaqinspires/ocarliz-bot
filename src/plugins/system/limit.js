export default {
  name: 'limit', aliases: ['quota'], category: 'USER', usage: '', description: 'Menampilkan status limit untuk fitur yang nantinya memakai kuota.', capabilities: [], complexity: 1,
  async execute(ctx) {
    const limits = ctx.app.databases.get('users').get(ctx.senderId, {}).limits || {};
    await ctx.reply(`*LIMIT PROFILE*\nSaat ini belum ada command yang mengonsumsi limit.\nSisa kuota: ${limits.remaining ?? 'belum dialokasikan'}\nSistem limit sudah disiapkan untuk plugin berikutnya.`);
  }
};
