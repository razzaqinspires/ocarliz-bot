import { prepareWAMessageMedia } from '@whiskeysockets/baileys';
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

const FLOW_NODE = [{
  tag: 'biz',
  attrs: {},
  content: [{
    tag: 'interactive',
    attrs: { type: 'native_flow', v: '1' },
    content: [{
      tag: 'native_flow',
      attrs: { v: '9', name: 'mixed' }
    }]
  }]
}];

function sortCategories(a, b) {
  const ai = CATEGORY_ORDER.indexOf(a);
  const bi = CATEGORY_ORDER.indexOf(b);
  return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
}

function splitGroups(groups, maxCommands = 12) {
  return groups.flatMap(group => {
    const chunks = [];
    for (let i = 0; i < group.commands.length; i += maxCommands) {
      chunks.push(group.commands.slice(i, i + maxCommands));
    }

    return chunks.map((commands, index) => ({
      ...group,
      commands,
      page: index + 1,
      pages: chunks.length
    }));
  });
}

function safeBaseUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString().replace(/\/$/, '') : '';
  } catch {
    return '';
  }
}

export default {
  name: 'menu',
  aliases: ['help-menu'],
  category: 'SYSTEM',
  usage: '',
  description: 'Menampilkan direktori perintah Ocarliz BOT dalam carousel per kategori.',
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

    // Send the enterprise command-center banner once, before the category carousel.
    await ctx.reply(
      '*' + botName + ' — ENTERPRISE COMMAND CENTER*\n'
        + entries.length + ' commands • ' + categories.length + ' categories • '
        + 'Top ' + Math.min(7, menuGroups.length) + ' categories below.',
      { image: fallbackImage, footer }
    );

    const cardGroups = splitGroups(menuGroups);
    const baseUrl = safeBaseUrl(ctx.publicUrl || ctx.app.publicBaseUrl || ctx.app.config.publicBaseUrl);
    const batches = [];

    for (let i = 0; i < cardGroups.length; i += 10) {
      batches.push(cardGroups.slice(i, i + 10));
    }

    // A one-card trailing carousel is invalid on some WhatsApp clients.
    if (batches.length > 1 && batches[batches.length - 1].length === 1) {
      const previous = batches[batches.length - 2];
      if (previous.length > 2) {
        batches[batches.length - 1].unshift(previous.pop());
      }
    }

    try {
      if (batches.length === 0 || batches.some(batch => batch.length < 2)) {
        throw new Error('Kategori belum cukup untuk membentuk carousel.');
      }

      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        const batch = batches[batchIndex];
        const cards = [];

        for (let cardIndex = 0; cardIndex < batch.length; cardIndex += 1) {
          const group = batch[cardIndex];
          const firstCommand = group.commands[0];
          let imageMessage;

          try {
            const cardImage = await ctx.app.canvas.menu({
              ...imageOptions,
              menuGroups: [group],
              total: group.commands.length,
              categoryCount: 1
            });
            const media = await prepareWAMessageMedia(
              { image: cardImage },
              { upload: ctx.sock.waUploadToServer }
            );
            imageMessage = media.imageMessage;
          } catch (error) {
            ctx.app.logger.warn({
              err: error,
              category: group.key
            }, 'Menu carousel image unavailable; sending text-only card');
          }

          const commandLines = group.commands.map(command =>
            '› ' + command.name + (command.ownerOnly ? '  ' + OWNER_MARKER : '')
          );

          const cardBody = [
            '*' + group.label + '*',
            'Perintah tersedia: ' + group.commands.length,
            '',
            ...commandLines,
            '',
            'Gunakan ' + prefix + 'help <nama-perintah> untuk detail.'
          ].join('\n');

          const buttons = [{
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({
              display_text: 'Panduan perintah',
              id: prefix + 'help ' + (firstCommand?.command || 'menu')
            })
          }];

          if (baseUrl && firstCommand) {
            const commandUrl = baseUrl + '/commands/' + encodeURIComponent(firstCommand.command);
            buttons.push({
              name: 'cta_url',
              buttonParamsJson: JSON.stringify({
                display_text: 'Buka detail',
                url: commandUrl,
                merchant_url: commandUrl
              })
            });
          }

          const pageLabel = group.pages > 1 ? ' · BAGIAN ' + group.page + '/' + group.pages : '';
          cards.push({
            header: {
              title: String(cardIndex + 1).padStart(2, '0') + ' · ' + group.label,
              subtitle: 'OCARLIZ COMMAND DIRECTORY' + pageLabel,
              ...(imageMessage ? {
                hasMediaAttachment: true,
                imageMessage
              } : { hasMediaAttachment: false })
            },
            body: { text: cardBody },
            footer: { text: botName + '  •  COMMAND CENTER' },
            nativeFlowMessage: {
              buttons,
              messageParamsJson: '{}'
            }
          });
        }

        await ctx.sock.relayMessage(
          ctx.chatId,
          {
            messageContextInfo: {
              deviceListMetadata: {},
              deviceListMetadataVersion: 2
            },
            interactiveMessage: {
              body: {
                text: 'Halo *' + (ctx.senderName || 'User') + '*, geser kartu untuk melihat seluruh perintah Ocarliz BOT. '
                  + 'Kategori ' + (batchIndex + 1) + '/' + batches.length + '.'
              },
              footer: { text: footer },
              header: { hasMediaAttachment: false },
              carouselMessage: {
                cards,
                messageVersion: 1
              }
            }
          },
          { additionalNodes: FLOW_NODE }
        );
      }
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'Menu carousel delivery failed; using readable text fallback');
      const chunks = body.match(/[\s\S]{1,3200}/g) || [body];
      for (const chunk of chunks) {
        await ctx.reply(chunk, { footer });
      }
    }
  }
};
