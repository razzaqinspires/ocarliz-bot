import { levelFromXp } from '../../services/user-service.js';
import { getLocalClock } from '../../utils/text.js';

const CATEGORY_ORDER = ['GAME', 'USER', 'ACCESSIBILITY', 'SOCIAL', 'GROUP', 'SYSTEM', 'OWNER'];
const CATEGORY_LABELS = {
  GAME: 'PERMAINAN',
  USER: 'AKUN & PROFIL',
  ACCESSIBILITY: 'AKSESIBILITAS',
  SOCIAL: 'SOSIAL & TEMAN',
  GROUP: 'MANAJEMEN GRUP',
  SYSTEM: 'SISTEM & INFORMASI',
  OWNER: 'KONTROL OWNER'
};
const CATEGORY_ICONS = {
  GAME: '🎮',
  USER: '👤',
  ACCESSIBILITY: '♿',
  SOCIAL: '👥',
  GROUP: '⚙️',
  SYSTEM: '📡',
  OWNER: '🔐'
};
const OWNER_MARKER = '◆';

export default {
  name: 'menu',
  aliases: ['help-menu'],
  category: 'SYSTEM',
  usage: '',
  description: 'Menampilkan direktori perintah Ocarliz BOT dengan penanda akses khusus owner.',
  capabilities: ['render'],
  complexity: 2,

  async execute(ctx) {
    const ownerConfig = ctx.app.databases.get('owner-config').get('global', {});
    const hiddenCommands = Array.isArray(ownerConfig.hiddenCommands) ? ownerConfig.hiddenCommands : [];
    const visibleCommands = Array.isArray(ownerConfig.visibleCommands) ? ownerConfig.visibleCommands : [];

    const commands = ctx.app.registry.list({
      includeHidden: true,
      includeOwner: Boolean(ctx.isOwner)
    })
      .filter(command =>
        !hiddenCommands.includes(command.name) &&
        (!command.hidden || visibleCommands.includes(command.name))
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

    const prefix = ctx.prefix || ctx.app.config.prefix || '.';
    const grouped = new Map();

    for (const command of commands) {
      const category = command.category || 'SYSTEM';
      if (!grouped.has(category)) grouped.set(category, []);
      grouped.get(category).push(command);
    }

    const categories = [...grouped.keys()].sort((a, b) => {
      const ai = CATEGORY_ORDER.indexOf(a);
      const bi = CATEGORY_ORDER.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
    });

    const menuGroups = categories.map(category => ({
      key: category,
      label: CATEGORY_LABELS[category] || category.replace(/[_-]+/g, ' ').toUpperCase(),
      icon: CATEGORY_ICONS[category] || '◈',
      commands: grouped.get(category).map(command => ({
        name: prefix + command.name,
        ownerOnly: Boolean(command.ownerOnly)
      }))
    }));

    const hasOwnerCommands = menuGroups.some(group =>
      group.commands.some(command => command.ownerOnly)
    );

    const profile = await ctx.app.users.getStatus(ctx.senderId);
    const level = levelFromXp(profile.xp || 0);
    const wallet = ctx.app.databases.get('economy').get(ctx.senderId, { coins: 0 });
    const rank = ctx.app.rankForLevel(level.level);

    let weather = 'Unavailable';
    try {
      const current = await ctx.app.weather.current();
      weather = current.location + ' ' + current.temperature + '°C';
    } catch {}

    const time = getLocalClock(ctx.app.config.timezone).formatted;
    const telemetry = await ctx.app.diagnostics.snapshot().catch(() => null);
    const image = await ctx.app.canvas.menu({
      name: ctx.senderName,
      owner: ctx.app.config.ownerName,
      level: level.level,
      progress: level.progress,
      weather,
      menuGroups,
      total: commands.length,
      categoryCount: categories.length,
      time,
      status: 'ONLINE',
      energy: profile.energy,
      xp: profile.xp,
      coins: wallet.coins || 0,
      points: profile.points || 0,
      rank,
      warnings: profile.warnings || 0,
      uptime: telemetry?.bot?.uptime || '—'
    });

    const body = [
      '*' + String(ctx.app.config.botName || 'OCARLIZ BOT').toUpperCase() + ' — COMMAND CENTER*',
      commands.length + ' perintah tersedia dalam ' + categories.length + ' kategori.',
      '',
      '*PROFIL SINGKAT*',
      'Level: ' + level.level + ' · ' + rank,
      'Energy: ' + profile.energy + '%',
      'Total XP: ' + Number(profile.xp || 0).toLocaleString('id-ID'),
      '',
      '*DAFTAR PERINTAH*',
      '',
      ...menuGroups.flatMap(group => [
        group.icon + ' *' + group.label + '*',
        ...group.commands.map(command =>
          '› ' + command.name + (command.ownerOnly ? '  ' + OWNER_MARKER : '')
        ),
        ''
      ]),
      ...(hasOwnerCommands
        ? [OWNER_MARKER + ' Khusus owner — hanya dapat digunakan pemilik bot.', '']
        : []),
      'Gunakan ' + prefix + 'help [perintah] untuk melihat detail penggunaan.'
    ].join('\n');

    const base = ctx.publicUrl || ctx.app.publicBaseUrl;
    await ctx.reply(body, {
      image,
      ...(base ? { urlButton: { text: 'Buka Dashboard', url: base + '/' } } : {}),
      footer: 'OCARLIZ BOT  •  COMMAND DIRECTORY'
    });
  }
};
