import { randomInt } from 'node:crypto';
import { levelFromXp } from '../../services/user-service.js';
import { getLocalClock } from '../../utils/text.js';

const CATEGORY_ORDER = [
  'GAME',
  'USER',
  'ACCESSIBILITY',
  'SOCIAL',
  'GROUP',
  'SEARCH',
  'DOWNLOADER',
  'SYSTEM',
  'OWNER'
];

const CATEGORY_LABELS = {
  GAME: 'PERMAINAN',
  USER: 'AKUN & PROFIL',
  ACCESSIBILITY: 'AKSESIBILITAS',
  SOCIAL: 'SOSIAL & TEMAN',
  GROUP: 'MANAJEMEN GRUP',
  SEARCH: 'SEARCH & DISCOVERY',
  DOWNLOADER: 'DOWNLOADER',
  SYSTEM: 'SISTEM & INFORMASI',
  OWNER: 'KONTROL OWNER'
};

const CATEGORY_ICONS = {
  GAME: '🎮',
  USER: '👤',
  ACCESSIBILITY: '♿',
  SOCIAL: '👥',
  GROUP: '⚙️',
  SEARCH: '🔎',
  DOWNLOADER: '⬇️',
  SYSTEM: '📡',
  OWNER: '🔐'
};

const OWNER_MARKER = '◆';

// Explicit menu tags are retained as a fallback for public aliases that may
// not be returned as independent entries by CommandRegistry.list().
const MENU_COMMAND_TAGS = [
  { name: 'ytmp3', category: 'DOWNLOADER' },
  { name: 'ytmp4', category: 'DOWNLOADER' }
];

function sortCategories(a, b) {
  const ai = CATEGORY_ORDER.indexOf(a);
  const bi = CATEGORY_ORDER.indexOf(b);
  return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
}

export default {
  name: 'menu',
  aliases: ['help-menu'],
  category: 'SYSTEM',
  usage: '',
  description: 'Menampilkan direktori perintah Ocarliz BOT dengan banner warna dinamis.',
  capabilities: ['render'],
  complexity: 2,

  async execute(ctx) {
    const ownerConfig = ctx.app.databases.get('owner-config').get('global', {});
    const hiddenCommands = Array.isArray(ownerConfig.hiddenCommands) ? ownerConfig.hiddenCommands : [];
    const visibleCommands = Array.isArray(ownerConfig.visibleCommands) ? ownerConfig.visibleCommands : [];

    const plugins = ctx.app.registry.list({
      includeHidden: true,
      includeOwner: Boolean(ctx.isOwner)
    }).filter(plugin =>
      !hiddenCommands.includes(plugin.name)
      && (!plugin.hidden || visibleCommands.includes(plugin.name))
    );

    const prefix = ctx.prefix || ctx.app.config.prefix || '.';
    const entries = [];
    const seen = new Set();

    const addEntry = (name, category, ownerOnly, registered = true) => {
      const commandName = String(name || '').toLowerCase().replace(/^\./, '');
      if (!/^[a-z0-9_-]{1,32}$/.test(commandName) || seen.has(commandName)) return;
      if (hiddenCommands.includes(commandName)) return;
      seen.add(commandName);
      entries.push({
        command: commandName,
        name: prefix + commandName,
        category: category || 'SYSTEM',
        ownerOnly: Boolean(ownerOnly),
        registered
      });
    };

    // Canonical plugin commands and every executable alias are shown.
    for (const plugin of plugins) {
      addEntry(plugin.name, plugin.commandCategories?.[plugin.name] || plugin.category, plugin.ownerOnly, true);
      for (const alias of plugin.aliases || []) {
        const aliasName = String(alias).toLowerCase();
        const category = plugin.commandCategories?.[aliasName] || plugin.category;
        addEntry(aliasName, category, plugin.ownerOnly, true);
      }
    }

    // Explicit tags keep the YouTube audio/video commands visible even if a
    // future loader change stops returning aliases as separate menu entries.
    for (const tag of MENU_COMMAND_TAGS) {
      if (seen.has(tag.name)) continue;
      const plugin = ctx.app.registry.get(tag.name);
      if (plugin && (ctx.isOwner || !plugin.ownerOnly) && !plugin.hidden) {
        addEntry(tag.name, plugin.category || tag.category, plugin.ownerOnly, true);
      } else {
        addEntry(tag.name, tag.category, false, false);
      }
    }

    const grouped = new Map();
    for (const command of entries) {
      if (!grouped.has(command.category)) grouped.set(command.category, []);
      grouped.get(command.category).push(command);
    }

    const categories = [...grouped.keys()].sort(sortCategories);
    const menuGroups = categories.map(category => ({
      key: category,
      label: CATEGORY_LABELS[category] || category.replace(/[_-]+/g, ' ').toUpperCase(),
      icon: CATEGORY_ICONS[category] || '◈',
      commands: grouped.get(category).sort((a, b) =>
        a.command.localeCompare(b.command, 'en', { sensitivity: 'base' })
      )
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
    const botName = String(ctx.app.config.botName || 'OCARLIZ BOT').toUpperCase();
    const footer = 'OCARLIZ BOT  •  COMMAND DIRECTORY';

    const imageOptions = {
      name: ctx.senderName,
      owner: ctx.app.config.ownerName,
      level: level.level,
      progress: level.progress,
      weather,
      menuGroups,
      total: entries.length,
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
    };

    // Pick one of the exact user-supplied reference images per menu call.
    // No tinting, redraw, crop, or replacement layout is applied.
    const menuTemplates = ['purple', 'red', 'green', 'cyan'];
    const template = menuTemplates[randomInt(menuTemplates.length)];
    const banner = await ctx.app.canvas.menuBanner({ ...imageOptions, template });

    const body = [
      '*' + botName + ' — COMMAND CENTER*',
      entries.length + ' perintah/alias tersedia dalam ' + categories.length + ' kategori.',
      '',
      '*PROFIL SINGKAT*',
      'Level: ' + level.level + ' · ' + rank,
      'Energy: ' + Number(profile.energy || 0).toFixed(2) + '%',
      'Total XP: ' + Number(profile.xp || 0).toLocaleString('id-ID'),
      'Coins: ' + Number(wallet.coins || 0).toLocaleString('id-ID'),
      'Points: ' + Number(profile.points || 0).toLocaleString('id-ID'),
      '',
      '*DAFTAR PERINTAH*',
      '',
      ...menuGroups.flatMap(group => [
        group.icon + ' *' + group.label + '*  (' + group.commands.length + ')',
        ...group.commands.map(command =>
          '› ' + command.name + (command.ownerOnly ? '  ' + OWNER_MARKER : '')
        ),
        ''
      ]),
      ...(hasOwnerCommands
        ? [OWNER_MARKER + ' Khusus owner — hanya dapat digunakan pemilik bot.', '']
        : []),
      'Gunakan ' + prefix + 'help [perintah] untuk melihat detail penggunaan.',
      '',
      'OCARLIZ BOT  •  ' + template.toUpperCase() + ' THEME',
      ...(banner ? [] : ['⚠️ Banner PNG belum terpasang pada assets/menu/templates.'])
    ].join('\n');

    // Classic WhatsApp message: one image banner with the complete text directory.
    // No carouselMessage, native-flow buttons, or extra interactive messages.
    await ctx.reply(body, banner ? { image: banner, footer } : { footer });
  }
};
