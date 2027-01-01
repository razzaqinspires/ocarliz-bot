import { randomInt } from 'node:crypto';
import { getProgression } from '../../systems/progression/index.js';
import { getLocalClock, formatDuration } from '../../utils/text.js';
import { SELF_MODE_PUBLIC_COMMANDS } from '../../services/access-mode.js';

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
    const ownerConfigDb = ctx.app.databases.get('owner-config');
    const ownerConfig = ownerConfigDb.get('global', {});
    const accessMode = ownerConfigDb.get('access-mode', { mode: 'self', ebotEnabled: true });
    const selfRestricted = !ctx.isOwner && accessMode.mode !== 'public';
    const hiddenCommands = Array.isArray(ownerConfig.hiddenCommands) ? ownerConfig.hiddenCommands : [];
    const visibleCommands = Array.isArray(ownerConfig.visibleCommands) ? ownerConfig.visibleCommands : [];

    const plugins = ctx.app.registry.list({
      includeHidden: true,
      includeOwner: Boolean(ctx.isOwner)
    }).filter(plugin =>
      !hiddenCommands.includes(plugin.name)
      && (!plugin.hidden || visibleCommands.includes(plugin.name))
      && (!selfRestricted || SELF_MODE_PUBLIC_COMMANDS.has(plugin.name))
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

    // Player destinations and earning programs have separate sections so
    // membership, independent affiliate marketing and student referral are easy to find.
    const quickAccessSections = selfRestricted
      ? [{
          title: 'INFORMASI PENDAFTARAN',
          highlight_label: 'MURID BOT & AFFILIATE',
          rows: [
            { title: 'Program Murid Bot', description: 'Informasi, kurikulum, dan dokumentasi', id: prefix + 'muridbot' },
            { title: 'Pendaftaran Murid Bot', description: 'Buat invoice pendaftaran Rp40.000', id: prefix + 'daftarmuridbot' },
            { title: 'Affiliate Marketing', description: 'Katalog promosi, tracking link, dan wallet', id: prefix + 'affiliate' },
            { title: 'Referral Murid Bot', description: 'Kode ajak-murid dan komisi pendaftaran', id: prefix + 'referral' }
          ]
        }]
      : [
          {
            title: '01 · PLAYER CENTER',
            highlight_label: 'STORE · MEMBERSHIP · RPG',
            rows: [
              { header: 'STORE · GAME COSMETICS', title: 'Store Game', description: 'Jelajahi skin profil, item kosmetik, dan koleksi pemain.', id: prefix + 'store' },
              { header: 'PREMIUM · MEMBERSHIP', title: 'Premium & Membership', description: 'Benefit Premium AI, masa aktif, serta paket 7–365 hari.', id: prefix + 'premium' },
              { header: 'RPG · GAME WORLD', title: 'RPG World', description: 'Masuk ke hub RPG dengan profile, quest, loadout, dan roadmap game.', id: prefix + 'rpg' }
            ]
          },
          {
            title: '02 · MEMBERSHIP & EARNING',
            highlight_label: 'PROGRAM TERPISAH DARI PREMIUM',
            rows: [
              { header: 'AFFILIATE MARKETING', title: 'Affiliate Marketing', description: 'Kampanye CPC/CPA/CPL/CPS, tracking URL, dan wallet.', id: prefix + 'affiliate' },
              { header: 'MURID BOT REFERRAL', title: 'Referral Murid Bot', description: 'Kode ajak-murid dan komisi Rp10.000 per pendaftaran valid.', id: prefix + 'referral' }
            ]
          }
        ];
    const quickAccess = {
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: selfRestricted ? 'Murid Bot Center' : 'Player & Earning Center',
          sections: quickAccessSections
        })
      }]
    };
    await ctx.reply(body, { ...(banner ? { image: banner } : {}), footer, ...quickAccess,
      urlButtons: selfRestricted
        ? (ctx.commandUrl ? [{ text: 'Website Command Menu', url: ctx.commandUrl }] : [])
        : [{ text: 'Katalog LUMÓRA', url: 'https://wa.me/c/6283193905842' }],
      ...(selfRestricted ? { quickReplies: [{ text: 'Program Murid Bot', id: prefix + 'muridbot' }] } : {})
    });
  }
};
