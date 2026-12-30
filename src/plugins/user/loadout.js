import { getProgression } from '../../systems/progression/index.js';
import { getLoadoutPageState } from '../../services/profile-card-renderer.js';
import { getRelationshipProfile } from '../../systems/relationship/engine.js';
import { resolveAvatarUrl } from './profile.js';

async function buildLoadoutProfile(ctx, user, active) {
  const progression = getProgression(user?.xp || 0);
  const relationship = getRelationshipProfile(user || {});
  const economyDb = ctx.app.databases?.get?.('economy');
  const wallet = economyDb?.get?.(ctx.senderId, { coins: 0 }) || { coins: Number(user?.coins || 0) };
  const commandHits = Object.values(user?.commandHits || {})
    .reduce((sum, value) => sum + Number(value || 0), 0);
  const premium = ctx.app.premium?.getStatus?.(ctx.senderId) || { active: false };
  const visibleJid = ctx.serialized?.isEbot
    ? String(ctx.sock.user?.id || ctx.senderId).replace(/:[0-9]+@/, '@')
    : (ctx.serialized?.senderPn || ctx.senderId);
  return {
    type: Number(active?.type || user?.profileSkinType || 1),
    skinSelection: active?.id || user?.profileSkinId || 1,
    skinTier: active?.tier || 'STARTER',
    skinName: active?.name || 'Default',
    name: user?.name || ctx.senderName || 'User',
    jid: visibleJid,
    avatarUrl: ctx.sock?.profilePictureUrl
      ? await resolveAvatarUrl(ctx).catch(() => null)
      : null,
    fontFamily: user?.profileFont || 'inter',
    level: progression.level,
    rank: progression.rank,
    role: progression.role,
    totalXp: Number(user?.xp || 0),
    currentXp: Number(progression.currentXp || 0),
    requiredXp: Number(progression.nextLevelXp || 1),
    progress: progression.progress,
    energy: Number(user?.energy || 0),
    coins: Number(wallet.coins || 0),
    points: Number(user?.points || 0),
    commandHits,
    messages: Number(user?.totalMessages || 0),
    closeness: relationship.closeness,
    relationship: relationship.level,
    mood: relationship.mood,
    premiumStatus: premium.active ? 'PREMIUM' : 'FREE',
    premiumRemaining: premium.active ? premium.remainingLabel : '—',
    premiumExpiry: premium.active && premium.expiresAt
      ? new Date(premium.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '—',
    warnings: Number(user?.warnings || 0),
    warningLimit: 5
  };
}

async function renderLoadoutImage(ctx, loadout, items = loadout.items, filterType = null, page = 0) {
  const profile = await buildLoadoutProfile(ctx, loadout.user, loadout.active);
  return ctx.app.canvas.loadoutCard({
    user: loadout.user, items, active: loadout.active, filterType, profile, page
  });
}

function row(item, active) {
  return {
    title: (active ? '✓ ' : '') + item.sku + ' · ' + String(item.name || item.sku).slice(0, 18),
    description: 'Type ' + item.type + ' · ' + item.tier + ' · ' + (item.animated ? 'GIF' : 'PNG'),
    id: '.loadout equip ' + item.sku
  };
}

function selectButton(rows, active) {
  const activeRow = active ? {
    header: 'EQUIPPED · CURRENT SKIN',
    title: '✓ ' + active.sku + ' · ' + active.name,
    description: 'Sedang dipasang · Type ' + active.type + ' · ' + active.tier,
    id: '.profile'
  } : {
    header: 'EQUIPPED · CURRENT SKIN',
    title: 'Default profile',
    description: 'Belum ada skin aktif yang cocok dengan katalog.',
    id: '.profile'
  };
  const ownedRows = rows
    .filter(item => item?.sku && item.sku !== active?.sku)
    .slice(0, 8)
    .map(item => row(item, false));
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Player Loadout · Skin Manager',
      sections: [
        {
          title: '01 · CURRENTLY EQUIPPED',
          highlight_label: 'CURRENTLY EQUIPPED · ACTIVE',
          rows: [activeRow]
        },
        {
          title: '02 · OWNED SKINS · EQUIPMENT',
          highlight_label: 'OWNED SKINS · SELECT TO EQUIP',
          rows: ownedRows.length ? ownedRows : [{
            header: 'COLLECTION · INVENTORY',
            title: 'Semua skin sudah aktif',
            description: 'Pilih halaman lain atau buka Store untuk koleksi baru.',
            id: '.store'
          }]
        }
      ]
    })
  }];
}

function quickLoadoutReplies(items, page = 0, typeFilter = null) {
  const pageState = getLoadoutPageState(items.length, page);
  const replies = [];
  if (pageState.hasPrevious) replies.push({
    text: '← Skin sebelumnya',
    id: '.loadout page ' + (pageState.page - 1) + (typeFilter ? ' ' + typeFilter : '')
  });
  if (pageState.hasNext) replies.push({
    text: 'Skin berikutnya →',
    id: '.loadout page ' + (pageState.page + 1) + (typeFilter ? ' ' + typeFilter : '')
  });
  if (pageState.pageCount > 1) return replies.slice(0, 2);
  return [
    { text: 'Preview Profile', id: '.profile' },
    { text: 'Font Settings', id: '.loadout font list' }
  ];
}

function fontSelectButton(fonts, current) {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Pilih font profil',
      sections: [{
        title: 'Font kartu Type 1–5',
        highlight_label: 'PROFILE TYPOGRAPHY · TYPE 1–5',
        rows: fonts.slice(0, 10).map(font => ({
          title: (font.id === current ? '✓ ' : '') + font.label,
          description: font.id === current
            ? font.id + ' · Sedang aktif'
            : font.id + ' · Terapkan ke Type 1–5',
          id: '.loadout font set ' + font.id
        }))
      }]
    })
  }];
}

function fontHelp(fonts, current) {
  const active = fonts.find(font => font.id === current);
  return [
    '*PROFILE FONT SETTINGS*',
    'Font aktif: *' + (active?.label || current) + '* (' + current + ')',
    '',
    'Pilih font melalui tombol daftar di bawah.',
    'Font berlaku untuk seluruh kartu profil Type 1 sampai Type 5.',
    'Pengaturan disimpan pada akun masing-masing pengguna.'
  ].join(String.fromCharCode(10));
}

export default {
  name: 'loadout',
  aliases: ['inventoryskin', 'cosmetics'],
  category: 'USER',
  usage: '[inventory [type]|page <n>|next|prev|equip <SKU>|reset|font [list|set <font>]]',
  description: 'Kelola skin, preview loadout, dan font kartu profil pribadi.',
  capabilities: ['database-heavy', 'render'],
  complexity: 2,
  freeEnergy: true,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'home').toLowerCase();
    const service = ctx.app.store;

    try {
      if (action === 'font') {
        const command = String(ctx.args[1] || 'list').toLowerCase();
        const currentUser = await service.ensureUser(ctx.senderId, ctx.senderName);
        const fonts = service.profileFonts();

        if (command === 'set' && ctx.args[2]) {
          const result = await service.setProfileFont(ctx.senderId, ctx.args[2]);
          const loadout = await service.loadout(ctx.senderId, ctx.senderName);
          const image = await renderLoadoutImage(ctx, loadout);
          return ctx.reply([
            'Font profil diperbarui: *' + result.label + '*.',
            'Font ini sekarang digunakan untuk seluruh kartu profil Type 1 sampai Type 5.',
            'Pilih opsi lain melalui tombol daftar di bawah.'
          ].join(String.fromCharCode(10)), {
            image,
            interactiveBody: 'Gunakan daftar font untuk mengubah tipografi kartu profil.',
            nativeButtons: fontSelectButton(fonts, result.font),
            footer: 'OCARLIZ · PROFILE TYPOGRAPHY UPDATED'
          });
        }

        if (command !== 'list') {
          return ctx.reply('Pilihan font tidak valid. Buka .loadout font untuk melihat daftar font.');
        }

        const current = currentUser.profileFont || 'inter';
        return ctx.reply(fontHelp(fonts, current), {
          nativeButtons: fontSelectButton(fonts, current),
          footer: 'OCARLIZ · PROFILE TYPOGRAPHY'
        });
      }

      if (action === 'equip' || action === 'set') {
        let result;
        if (ctx.args[2] && /^[0-9]+$/.test(ctx.args[2])) {
          result = await service.equip(ctx.senderId, ctx.args[1], Number(ctx.args[2]), ctx.senderName);
        } else if (ctx.args[1]) {
          result = await service.equip(ctx.senderId, ctx.args[1], null, ctx.senderName);
        } else {
          return ctx.reply('Gunakan .loadout equip T1-01 atau .loadout equip 1 1.');
        }
        const loadout = await service.loadout(ctx.senderId, ctx.senderName);
        const image = await renderLoadoutImage(ctx, loadout);
        return ctx.reply([
          '*LOADOUT UPDATED*',
          'Skin aktif: ' + result.item.name,
          'SKU: ' + result.item.sku,
          'Type: ' + result.item.type,
          'Tier: ' + result.item.tier,
          'Font: ' + (loadout.user.profileFont || 'inter'),
          '',
          'Pilih skin lain melalui tombol daftar atau lihat kartu profil.'
        ].join(String.fromCharCode(10)), {
          image,
          interactiveBody: 'Gunakan daftar untuk memilih skin yang ingin dipasang.',
          nativeButtons: selectButton(loadout.items.slice(0, 5), loadout.active),
          quickReplies: quickLoadoutReplies(loadout.items),
          footer: 'OCARLIZ LOADOUT · EQUIPPED'
        });
      }

      if (action === 'reset') {
        const result = await service.equip(ctx.senderId, 'T1-01', null, ctx.senderName);
        const loadout = await service.loadout(ctx.senderId, ctx.senderName);
        const image = await renderLoadoutImage(ctx, loadout);
        return ctx.reply('Loadout dikembalikan ke starter skin *' + result.item.name + '*.', {
          image,
          interactiveBody: 'Loadout telah direset. Skin aktif dan koleksi yang dapat dipilih tersedia pada daftar dalam pesan ini.',
          nativeButtons: selectButton(loadout.items.slice(0, 5), loadout.active),
          quickReplies: quickLoadoutReplies(loadout.items),
          footer: 'OCARLIZ LOADOUT · RESET'
        });
      }

      const result = await service.loadout(ctx.senderId, ctx.senderName);
      const typeArgument = action === 'inventory'
        ? ctx.args[1]
        : action === 'page'
          ? ctx.args[2]
          : null;
      const typeFilter = typeArgument == null ? null : Number(typeArgument);
      if (typeFilter !== null && (!Number.isInteger(typeFilter) || typeFilter < 1 || typeFilter > 5)) {
        return ctx.reply('Type inventory harus 1 sampai 5.');
      }
      const items = typeFilter === null ? result.items : result.items.filter(item => item.type === typeFilter);
      if (!items.length) return ctx.reply('Belum ada skin pada kategori ini. Buka .store untuk melihat produk.');

      let requestedPage = 0;
      if (action === 'next' || action === 'prev' || action === 'page') {
        const pageToken = String(ctx.args[action === 'page' ? 1 : 1] ?? '').trim();
        if (action === 'page' || (ctx.args[1] !== undefined && ctx.args[1] !== '')) {
          if (!pageToken || !Number.isSafeInteger(Number(pageToken)) || Number(pageToken) < 0) {
            return ctx.reply('Nomor halaman tidak valid. Gunakan .loadout page 0, .loadout page 1, dan seterusnya.');
          }
        }
        const currentPage = action === 'page'
          ? Number(pageToken)
          : Number(pageToken || (action === 'next' ? 0 : 1));
        requestedPage = action === 'next'
          ? currentPage + 1
          : action === 'prev'
            ? Math.max(0, currentPage - 1)
            : currentPage;
      }
      const pageState = getLoadoutPageState(items.length, requestedPage);
      if (requestedPage !== pageState.page) {
        return ctx.reply('Halaman tidak tersedia. Pilih halaman 0 sampai ' + (pageState.pageCount - 1) + '.');
      }

      const active = result.active;
      const pageItems = items.slice(pageState.startIndex, pageState.endIndex);
      const image = await renderLoadoutImage(ctx, result, items, typeFilter, pageState.page);
      const lines = [
        '*OCARLIZ LOADOUT*',
        'Skin aktif: ' + (active?.name || 'Default') + ' · ' + (active?.sku || 'T1-01'),
        'Koleksi: ' + result.items.length + ' skin',
        ...(pageState.pageCount > 1 ? ['Halaman: ' + (pageState.page + 1) + '/' + pageState.pageCount] : []),
        'Font: ' + (result.user.profileFont || 'inter'),
        '',
        ...pageItems.map(item => (active?.sku === item.sku ? '✓ ' : '• ')
          + item.sku + ' · ' + item.name + ' · ' + item.tier + (item.animated ? ' · GIF' : ' · PNG')),
        '',
        pageState.pageCount > 1
          ? 'Gunakan tombol halaman berikut/sebelumnya untuk menelusuri koleksi.'
          : 'Pilih item dari tombol daftar untuk memasang skin.'
      ];
      const quickReplies = quickLoadoutReplies(items, pageState.page, typeFilter);
      return ctx.reply(lines.join(String.fromCharCode(10)), {
        image,
        interactiveBody: 'Pilih skin dari daftar dan gunakan tombol halaman untuk menelusuri koleksi.',
        nativeButtons: selectButton(pageItems, active),
        quickReplies,
        footer: 'OCARLIZ LOADOUT · PLAYER INVENTORY'
      });
    } catch (error) {
      return ctx.reply('Loadout: ' + String(error.message || error));
    }
  }
};
