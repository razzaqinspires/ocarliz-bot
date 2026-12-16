import { levelFromXp } from '../../services/user-service.js';
import { getLocalClock } from '../../utils/text.js';

export default {
  name: 'menu', aliases: ['help-menu'], category: 'SYSTEM', usage: '', description: 'Menampilkan direktori perintah Ocarliz BOT.', capabilities: ['render'], complexity: 2,
  async execute(ctx) {
    const commands = ctx.app.registry.list({ includeOwner: false });
    const prefix = ctx.prefix || ctx.app.config.prefix || '.';
    const lines = commands.map((plugin, index) => `${String.fromCharCode(65 + (index % 26))}. ${prefix}${plugin.name}  |  ${plugin.category}${plugin.usage ? `  |  ${plugin.usage}` : ''}`);
    const menuText = lines.join('\n');
    const level = levelFromXp(ctx.user.xp || 0);
    let weather = 'Cuaca tidak tersedia';
    try { const w = await ctx.app.weather.current(); weather = `${w.location}: ${w.temperature}°C`; } catch { /* menu remains available offline */ }
    const image = await ctx.app.canvas.menu({ name: ctx.senderName, level: level.level, progress: level.progress, weather, menuText, time: getLocalClock(ctx.app.config.timezone).formatted });
    const body = `*${ctx.app.config.botName}*\nOwner: ${ctx.app.config.ownerName}\nPerintah tersedia: ${commands.length}\n\n${menuText}\n\nUntuk bantuan: ${prefix}nama-perintah -- help`;
    await ctx.reply(body, { image });
  }
};
