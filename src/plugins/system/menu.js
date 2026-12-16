import { levelFromXp } from '../../services/user-service.js';
import { getLocalClock } from '../../utils/text.js';

const CATEGORY_ORDER = ['GAME', 'USER', 'SOCIAL', 'GROUP', 'SYSTEM', 'OWNER'];
const CATEGORY_LABELS = { GAME: 'PERMAINAN', USER: 'AKUN & PROFIL', SOCIAL: 'SOSIAL & TEMAN', GROUP: 'MANAJEMEN GRUP', SYSTEM: 'SISTEM & INFORMASI', OWNER: 'KONTROL OWNER' };
const CATEGORY_ICONS = { GAME: '🎮', USER: '👤', SOCIAL: '👥', GROUP: '⚙️', SYSTEM: '📡', OWNER: '🔐' };

export default {
  name: 'menu',
  aliases: ['help-menu'],
  category: 'SYSTEM',
  usage: '',
  description: 'Menampilkan direktori perintah Ocarliz BOT.',
  capabilities: ['render'],
  complexity: 2,
  async execute(ctx) {
    const allCommands = ctx.app.registry.list({ includeOwner: true });
    const commands = ctx.app.registry.list({ includeOwner: false })
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    const prefix = ctx.prefix || ctx.app.config.prefix || '.';
    const total = commands.length;
    const categoryCount = new Set(allCommands.map(command => command.category).filter(Boolean)).size;
    const grouped = new Map();

    for (const command of commands) {
      const category = command.category || 'SYSTEM';
      if (!grouped.has(category)) grouped.set(category, []);
      grouped.get(category).push(command);
    }

    const categories = [...grouped.keys()].sort((a, b) => {
      const ai = CATEGORY_ORDER.indexOf(a), bi = CATEGORY_ORDER.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
    });
    const menuGroups = categories.map(category => ({
      key: category,
      label: CATEGORY_LABELS[category] || category.replace(/[_-]+/g, ' ').toUpperCase(),
      icon: CATEGORY_ICONS[category] || '•',
      commands: grouped.get(category).map(command => `${prefix}${command.name}`)
    }));
    const menuText = menuGroups.map(group =>
      `${group.icon} *${group.label}*\n${group.commands.map(name => `    › ${name}`).join('\n')}`
    ).join('\n\n');

    const level = levelFromXp(ctx.user.xp || 0);
    let weather = 'Cuaca tidak tersedia';
    try {
      const current = await ctx.app.weather.current();
      weather = `${current.location}: ${current.temperature}°C`;
    } catch { /* menu remains available offline */ }

    const time = getLocalClock(ctx.app.config.timezone).formatted;
    const image = await ctx.app.canvas.menu({
      name: ctx.senderName, owner: ctx.app.config.ownerName,
      level: level.level, progress: level.progress, weather,
      menuGroups, total, categoryCount, time, status: 'ONLINE'
    });

    const body = [
      '╭━━━━━━━━━━━━━━━━━━━━━━━╮',
      `┃   ⚡  *${String(ctx.app.config.botName || 'OCARLIZ BOT').toUpperCase()}*  ⚡   ┃`,
      '┃   _by Arifi Razzaq_      ┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '  ┌─ 📊 *INFORMASI*',
      `  │  ◦ Perintah : *${total}*`,
      `  │  ◦ Kategori : *${categoryCount}*`,
      '  │  ◦ Status   : *🟢 Online*',
      '  └──────────────',
      '',
      '╭───────────────────────╮',
      '│      📁 *DAFTAR MENU*      │',
      '╰───────────────────────╯',
      '',
      menuText,
      '',
      '━━━━━━━━━━━━━━━━━━━━━━━',
      `  💡 Ketik _${prefix}help [perintah]_`,
      '     untuk detail perintah',
      '━━━━━━━━━━━━━━━━━━━━━━━'
    ].join('\n');

    await ctx.reply(body, {
      image,
      urlButton: { text: 'Buka Dashboard', url: `${ctx.app.config.publicBaseUrl}/commands/menu` }
    });
  }
};
