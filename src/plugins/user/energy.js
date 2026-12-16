export default {
  name: 'energy', aliases: ['energi'], category: 'USER', usage: '', description: 'Menampilkan energi dan estimasi pemulihan otomatis.', capabilities: [], complexity: 1,
  async execute(ctx) {
    const user = await ctx.app.users.getStatus(ctx.senderId);
    const restored = Math.min(100, (user.energy || 0) + ((Date.now() - (user.energyUpdatedAt || Date.now())) / 3600000) * 4.5);
    await ctx.reply(`Energi saat ini: ${restored.toFixed(2)}%\nMaksimum: 100%\nRegenerasi: hingga 4,5% per jam saat tidak digunakan.`);
  }
};
