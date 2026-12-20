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

    // Retain a full directory poster for the text-message fallback.
    const fallbackImage = await ctx.app.canvas.menuBanner(imageOptions);

    const body = [
      '*' + botName + ' — COMMAND CENTER*',
      entries.length + ' perintah/alias tersedia dalam ' + categories.length + ' kategori.',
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

    // Select a fresh palette on each invocation; never persist the previous color.
    const palettes = [
      { name: 'EMBER', overlay: 'rgba(255, 68, 72, 0.30)', accent: '#ff8b72', secondary: '#ffc08c', panel: 'rgba(62, 20, 30, 0.74)', border: 'rgba(255, 132, 112, 0.78)' },
      { name: 'VIOLET', overlay: 'rgba(130, 68, 255, 0.30)', accent: '#c28cff', secondary: '#e0b7ff', panel: 'rgba(36, 20, 67, 0.76)', border: 'rgba(190, 132, 255, 0.78)' },
      { name: 'MINT', overlay: 'rgba(20, 190, 145, 0.27)', accent: '#5ce6c2', secondary: '#b0ffe7', panel: 'rgba(7, 52, 48, 0.76)', border: 'rgba(85, 232, 190, 0.78)' },
      { name: 'AMBER', overlay: 'rgba(255, 150, 48, 0.28)', accent: '#ffb45f', secondary: '#ffe0a6', panel: 'rgba(63, 37, 19, 0.76)', border: 'rgba(255, 177, 94, 0.78)' },
      { name: 'CYAN', overlay: 'rgba(25, 170, 230, 0.28)', accent: '#63dfff', secondary: '#b7f3ff', panel: 'rgba(8, 42, 65, 0.76)', border: 'rgba(92, 218, 255, 0.78)' },
      { name: 'ROSE', overlay: 'rgba(225, 65, 145, 0.27)', accent: '#ff8ac5', secondary: '#ffd0e8', panel: 'rgba(61, 20, 48, 0.76)', border: 'rgba(255, 132, 192, 0.78)' }
    ];
    const palette = palettes[randomInt(palettes.length)];
    const banner = await ctx.app.canvas.menuBanner({ ...imageOptions, palette });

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
      'OCARLIZ BOT  •  ' + palette.name + ' THEME'
    ].join('\\n');

    // Classic WhatsApp message: one image banner with the complete text directory.
    // No carouselMessage, native-flow buttons, or extra interactive messages.
    await ctx.reply(body, { image: banner, footer });
  }
};
