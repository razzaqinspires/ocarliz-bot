import { randomInt } from 'node:crypto';
import { getProgression } from '../../systems/progression/index.js';
import { getLocalClock, formatDuration } from '../../utils/text.js';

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
const ADMIN_MARKER = '🛡️';

// Explicit menu tags are retained as a fallback for public aliases that may
// not be returned as independent entries by CommandRegistry.list().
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

    const addEntry = (name, category, ownerOnly, adminOnly = false) => {
      const commandName = String(name || '').toLowerCase().replace(/^\./, '');
      if (!/^[a-z0-9_-]{1,32}(?: [a-z0-9_-]{1,32})*$/.test(commandName) || seen.has(commandName)) return;
      if (hiddenCommands.includes(commandName)) return;
      seen.add(commandName);
      entries.push({
        command: commandName,
        name: prefix + commandName,
        category: category || 'SYSTEM',
        ownerOnly: Boolean(ownerOnly),
        adminOnly: Boolean(adminOnly)
      });
    };

    // Only canonical plugin commands are shown. Executable aliases remain usable but hidden from the menu.
    for (const plugin of plugins) {
      addEntry(plugin.name, plugin.commandCategories?.[plugin.name] || plugin.category, plugin.ownerOnly, plugin.adminOnly);
      // One plugin is one command-directory entry. Runtime arguments and
      // sub-actions remain part of that command, not separate menu entries.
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

    const hasOwnerCommands = menuGroups.some(group => group.commands.some(command => command.ownerOnly));
    const hasAdminCommands = menuGroups.some(group => group.commands.some(command => command.adminOnly));

    // Use the command context's cached/transient profile. Creating or refreshing
    // a profile must not block the menu on a slow JSON WAL write.
    const profile = ctx.user
      || ctx.app.databases.get('users').get(ctx.senderId, { xp: 0, energy: 100, points: 0, warnings: 0 });
    const progression = getProgression(profile.xp || 0);
    const wallet = ctx.app.databases.get('economy').get(ctx.senderId, { coins: 0 });
    const rank = progression.rank;

    // Show cached weather immediately and refresh it in the background.
    let weather = 'Unavailable';
    const cachedWeather = ctx.app.weather?.cache;
    if (cachedWeather && Date.now() - (ctx.app.weather.cacheAt || 0) < 10 * 60 * 1000) {
      weather = cachedWeather.location + ' ' + cachedWeather.temperature + '°C';
    } else {
      void ctx.app.weather?.current().catch(() => {});
    }

    const time = getLocalClock(ctx.app.config.timezone).formatted;
    const uptime = formatDuration(Math.max(0, Date.now() - (ctx.app.startedAt || Date.now())));
    const botName = String(ctx.app.config.botName || 'OCARLIZ BOT').toUpperCase();
    const footer = 'OCARLIZ BOT  •  COMMAND DIRECTORY';

    const imageOptions = {
      name: ctx.senderName,
      owner: ctx.app.config.ownerName,
      level: progression.level,
      progress: progression.progress,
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
      uptime
    };

    // Pick one of the exact user-supplied reference images per menu call.
    // No tinting, redraw, crop, or replacement layout is applied.
    const menuTemplates = ['purple', 'red', 'green'];
    const template = menuTemplates[randomInt(menuTemplates.length)];
    const banner = await ctx.app.canvas.menuBanner({ ...imageOptions, template, menuGroups, total: entries.length, categoryCount: categories.length });

    const body = [
      '*' + botName + ' — COMMAND CENTER*',
      entries.length + ' perintah utama tersedia dalam ' + categories.length + ' kategori.',
      '',
      '*PROFIL SINGKAT*',
      'Level: ' + progression.level + ' · ' + rank,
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
          '› ' + command.name + (command.ownerOnly ? '  ' + OWNER_MARKER : command.adminOnly ? '  ' + ADMIN_MARKER : '')
        ),
        ''
      ]),
      ...(hasOwnerCommands ? [OWNER_MARKER + ' Khusus owner — hanya pemilik bot.', ''] : []),
      ...(hasAdminCommands ? [ADMIN_MARKER + ' Admin grup — hanya admin grup atau owner bot.', ''] : []),
      'Gunakan ' + prefix + 'help [perintah] untuk melihat detail penggunaan.',
      '',
      'OCARLIZ BOT  •  ' + template.toUpperCase() + ' THEME',
      ...(banner ? [] : ['⚠️ Banner PNG belum terpasang pada assets/menu/templates.'])
    ].join('\n');

    // Classic WhatsApp message: one image banner with the complete text directory.
    // No carouselMessage, native-flow buttons, or extra interactive messages.
    const quickAccess = {
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Player Center',
          sections: [
            {
              title: '01 · PLAYER CENTER',
              highlight_label: 'CORE',
              rows: [
                { header: 'ACCOUNT · PROFILE', title: '.profile', description: 'Lihat identitas, rank, XP, energy, dan statistik akun.', id: '.profile' },
                { header: 'SYSTEM · STATUS', title: '.status', description: 'Periksa status akun, resource, dan koneksi layanan.', id: '.status' },
                { header: 'STORE · MARKET', title: '.store', description: 'Jelajahi katalog skin dan item yang tersedia.', id: '.store' },
                { header: 'LOADOUT · EQUIPMENT', title: '.loadout', description: 'Kelola dan pasang skin yang sudah dimiliki.', id: '.loadout' }
              ]
            },
            {
              title: '02 · DISCOVERY & PROGRESSION',
              highlight_label: 'POPULAR',
              rows: [
                { header: 'QUEST · MISSIONS', title: '.quest', description: 'Buka Quest Journal, misi, achievement, dan reward.', id: '.quest' },
                { header: 'NOVEL · FICTION CATALOG', title: '.fizzo', description: 'Jelajahi detail novel dan chapter preview Fizzo.', id: '.fizzo' },
                { header: 'YOUTUBE · SEARCH', title: '.ytsearch', description: 'Cari video YouTube dan pilih aksi media.', id: '.ytsearch' },
                { header: 'WEB · SEARCH', title: '.gsearch', description: 'Cari informasi web dengan sumber dan ringkasan.', id: '.gsearch' }
              ]
            },
            {
              title: '03 · NAVIGATION & HELP',
              highlight_label: 'QUICK GUIDE',
              rows: [
                { header: 'HELP · COMMAND GUIDE', title: '.help', description: 'Baca cara penggunaan dan detail command.', id: '.help' },
                { header: 'SYSTEM · COMMAND DIRECTORY', title: '.menu', description: 'Muat ulang direktori command utama OCARLIZ.', id: '.menu' }
              ]
            }
          ]
        })
      }]
    };
    await ctx.reply(body, { ...(banner ? { image: banner } : {}), footer, ...quickAccess,
      urlButtons: [{ text: 'Katalog LUMÓRA', url: 'https://wa.me/c/6283193905842' }]
    });
  }
};
