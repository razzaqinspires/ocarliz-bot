import { levelFromXp } from '../../services/user-service.js';
import { getLocalClock } from '../../utils/text.js';

const CATEGORY_LABELS = {
  GAME: 'PERMAINAN',
  GROUP: 'MANAJEMEN GRUP',
  SOCIAL: 'SOSIAL & TEMAN',
  SYSTEM: 'SISTEM & INFORMASI',
  USER: 'AKUN & PROFIL',
  OWNER: 'KONTROL OWNER'
};

export default {
  name: 'menu',
  aliases: ['help-menu'],
  category: 'SYSTEM',
  usage: '',
  description: 'Menampilkan direktori perintah Ocarliz BOT.',
  capabilities: ['render'],
  complexity: 2,
  async execute(ctx) {
    const commands = ctx.app.registry.list({ includeOwner: false })
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    const prefix = ctx.prefix || ctx.app.config.prefix || '.';
    const total = commands.length;
    const lines = commands.map((plugin, index) => {
      const number = String(index + 1).padStart(String(total).length, '0');
      const category = CATEGORY_LABELS[plugin.category] || plugin.category.replace(/[_-]+/g, ' ');
      return `${number}. ${prefix}${plugin.name} — ${category}`;
    });
    const menuText = lines.join('\n');
    const level = levelFromXp(ctx.user.xp || 0);
    let weather = 'Cuaca tidak tersedia';
    try {
      const w = await ctx.app.weather.current();
      weather = `${w.location}: ${w.temperature}°C`;
    } catch { /* menu remains available offline */ }
    const image = await ctx.app.canvas.menu({
      name: ctx.senderName,
      level: level.level,
      progress: level.progress,
      weather,
      menuText,
      time: getLocalClock(ctx.app.config.timezone).formatted
    });
    const body = `*${ctx.app.config.botName}*\nOwner: ${ctx.app.config.ownerName}\nTotal perintah: ${total}\n\n${menuText}\n\nKetik ${prefix}help nama-perintah untuk melihat detail perintah.`;
    await ctx.reply(body, {
      image,
      urlButton: {
        text: 'Buka Menu & Dashboard',
        url: `${ctx.app.config.publicBaseUrl}/commands/menu`
      }
    });
  }
};
