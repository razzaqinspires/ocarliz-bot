const PAGE_SIZE = 5;
const NAV_ROWS = [
  { header: 'ACHIEVEMENT', title: 'Achievement', description: 'Pencapaian, rarity, dan milestone berikutnya.', id: '.achievement' },
  { header: 'PROFILE COSMETICS', title: 'Loadout', description: 'Kelola skin dan tampilan profil, terpisah dari gear.', id: '.loadout' },
  { header: 'PLAYER PROFILE', title: 'Profile', description: 'Level, rank, XP, energy, coins, dan statistik akun.', id: '.profile' },
  { header: 'PLAYER RANKING', title: 'Leaderboard', description: 'Lihat peringkat XP dan kontribusi pemain.', id: '.leaderboard' },
  { header: 'CHARACTER MODEL', title: 'Character UI', description: 'Status karakter dan model visual placeholder.', id: '.character' }
];

function rarityName(value) {
  return String(value || 'common').toUpperCase();
}

function itemAction(item) {
  if (!item.equipment?.equipable) return '.inventory activate ' + item.id;
  if (item.equippedSlot) return '.inventory unequip ' + item.equippedSlot;
  return '.inventory equip ' + item.id;
}

function itemDescription(item) {
  const passive = item.equipment?.passive || {};
  const ability = item.equipment?.ability || {};
  const prefix = item.equippedSlot ? 'EQUIPPED · ' : item.equipment?.equipable ? 'READY TO EQUIP · ' : 'CONSUMABLE · ';
  const effect = item.equippedSlot || item.equipment?.equipable
    ? (passive.description || 'No passive modifier') + ' / ' + (passive.sideEffectDescription || 'No passive downside')
    : (ability.description || 'Active item') + ' / ' + (ability.sideEffectDescription || 'No downside');
  const cooldown = item.equipment?.equipable
    ? 'Swap CD ' + (item.equipment.switchCooldownSeconds || 0) + 's'
    : 'Ability CD ' + Math.ceil((ability.cooldownSeconds || 0) / 60) + 'm';
  return (prefix + rarityName(item.rarity) + ' · x' + item.quantity + ' · ' + effect + ' · ' + cooldown).slice(0, 68);
}

function listButton(items) {
  const itemRows = items.length ? items.map(item => ({
    header: item.equippedSlot ? 'UNEQUIP · ' + item.equippedSlot.toUpperCase() : item.equipment?.equipable ? 'EQUIP · ' + String(item.equipment.slot).toUpperCase() : 'USE · CONSUMABLE',
    title: (item.equippedSlot ? '✓ ' : item.equipment?.equipable ? '◇ ' : '✦ ') + item.name,
    description: itemDescription(item),
    id: itemAction(item)
  })) : [{
    header: 'EMPTY INVENTORY',
    title: 'Belum ada item',
    description: 'Klaim item drop dari grup dengan .claim untuk mulai mengisi inventory.',
    id: '.rpg'
  }];
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Inventory · Equip / Unequip',
      sections: [
        { title: '01 · OWNED ITEMS · SELECT ACTION', highlight_label: 'Gear & Buffs', rows: itemRows },
        { title: '02 · PLAYER NAVIGATION', highlight_label: 'Player Center', rows: NAV_ROWS }
      ]
    })
  };
}

function cooldownLine(cooldowns) {
  const now = Date.now();
  return Object.entries(cooldowns || {})
    .filter(([, until]) => Number(until) > now)
    .map(([slot, until]) => slot.toUpperCase() + ': ' + Math.ceil((Number(until) - now) / 1000) + 's')
    .join(' · ') || 'Tidak ada cooldown pergantian slot.';
}

async function showInventory(ctx, notice = '', page = 1) {
  const inventory = await ctx.app.inventory.getInventory(ctx.senderId);
  const pageCount = Math.max(1, Math.ceil(inventory.items.length / PAGE_SIZE));
  const safePage = Math.max(1, Math.min(pageCount, Number(page) || 1));
  const visible = inventory.items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const equippedLines = Object.entries(inventory.equipped).map(([slot, item]) =>
    slot.toUpperCase() + ': ' + (item?.name || '—')
  );
  const modifier = inventory.modifiers || {};
  const activeLines = inventory.activeEffects.slice(0, 3).map(effect =>
    '• ' + effect.name + ' — berakhir ' + new Date(effect.expiresAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' })
      + '\n  ' + effect.description + '\n  ' + effect.sideEffectDescription
  );
  const lines = [
    '*OCARLIZ BOT · PLAYER INVENTORY*',
    'Pemain: ' + ctx.senderName,
    'Item tersimpan: ' + inventory.totalItems + ' · Jenis unik: ' + inventory.uniqueItems,
    'Equipment: ' + inventory.equippedCount + '/5 slot · Active ability: ' + inventory.activeEffects.length,
    '',
    '*EQUIPPED SLOTS*',
    ...equippedLines,
    '',
    '*REWARD MODIFIERS AKTIF*',
    'XP ' + (modifier.xpPct > 0 ? '+' : '') + (modifier.xpPct || 0) + '% · Coins ' + (modifier.coinsPct > 0 ? '+' : '') + (modifier.coinsPct || 0) + '% · Points ' + (modifier.pointsPct > 0 ? '+' : '') + (modifier.pointsPct || 0) + '%',
    'Buff dan penalty dijumlahkan; daily reward cap tetap berlaku.',
    '',
    '*ITEM SELECTION*',
    '◇ Equip · ✓ Unequip · ✦ Activate consumable',
    'Halaman ' + safePage + '/' + pageCount + ' · ' + visible.length + ' item ditampilkan.',
    pageCount > 1 ? 'Pindah halaman dengan .inventory page ' + (safePage < pageCount ? safePage + 1 : 1) + '.' : '',
    '*SLOT COOLDOWN*',
    cooldownLine(inventory.slotCooldowns),
    '',
    '*ACTIVE ABILITIES*',
    ...(activeLines.length ? activeLines : ['Belum ada ability aktif.']),
    notice ? '\n*STATUS*\n' + notice : ''
  ].filter(Boolean);
  let image;
  try {
    image = await ctx.app.featureCanvas.inventoryCard({
      playerName: ctx.senderName,
      totalItems: inventory.totalItems,
      equipped: inventory.equipped,
      equippedCount: inventory.equippedCount,
      items: visible,
      modifiers: inventory.modifiers,
      activeEffects: inventory.activeEffects
    });
  } catch (error) {
    ctx.app.logger?.warn?.({ err: error, userId: ctx.senderId }, 'Inventory card rendering failed');
  }
  const options = {
    ...(image ? { image } : {}),
    nativeButtons: [listButton(visible)],
    quickReplies: [{ text: 'Set Equipped', id: '.inventory equip' }],
    footer: 'OCARLIZ BOT · PLAYER INVENTORY · GEAR BUFF / SIDE EFFECT / COOLDOWN'
  };
  if (ctx.commandUrl) options.urlButtons = [{ text: 'Website Inventory', url: ctx.commandUrl }];
  else options.cta = false;
  return ctx.reply(lines.join('\n'), options);
}

export default {
  name: 'inventory',
  aliases: ['bag', 'items'],
  category: 'GAME',
  usage: '[equip <itemId>|unequip <slot>|activate <itemId>|page <number>|status]',
  description: 'Inventori item drop, equipment, passive buff, active ability, downside, dan cooldown.',
  capabilities: ['database-heavy', 'render'],
  complexity: 3,
  async execute(ctx) {
    const args = Array.isArray(ctx.args) ? ctx.args : [];
    const action = String(args[0] || 'home').toLowerCase();
    const value = String(args[1] || '').trim();
    let notice = '';
    let page = 1;
    try {
      if (action === 'equip' && value) {
        const result = await ctx.app.inventory.equip(ctx.senderId, value);
        notice = result.changed
          ? result.item.name + ' dipasang pada slot ' + result.slot.toUpperCase() + '. Passive: ' + result.item.equipment.passive.description + ' Trade-off: ' + result.item.equipment.passive.sideEffectDescription + ' Cooldown pergantian: ' + result.item.equipment.switchCooldownSeconds + ' detik.'
          : result.item.name + ' sudah terpasang pada slot ' + result.slot.toUpperCase() + '.';
      } else if (action === 'unequip' && value) {
        const result = await ctx.app.inventory.unequip(ctx.senderId, value);
        notice = result.item.name + ' dilepas dari slot ' + result.slot.toUpperCase() + '. Slot cooldown: ' + result.item.equipment.switchCooldownSeconds + ' detik.';
      } else if (action === 'activate' && value) {
        const result = await ctx.app.inventory.activate(ctx.senderId, value);
        notice = result.effect.name + ' aktif selama ' + Math.ceil((result.effect.expiresAt - Date.now()) / 60000) + ' menit. ' + result.effect.description + ' ' + result.effect.sideEffectDescription + ' Cooldown: ' + Math.ceil((result.cooldownUntil - Date.now()) / 60000) + ' menit.'
          + (result.consumed ? ' Satu item konsumsi telah dipakai.' : ' Equipment tetap terpasang.');
      } else if (action === 'page') {
        page = Math.max(1, Number(value) || 1);
      } else if (!['home', 'equip', 'status', 'help', 'page'].includes(action)) {
        return ctx.reply('Gunakan .inventory, .inventory equip <itemId>, .inventory unequip <slot>, .inventory activate <itemId>, atau .inventory page <nomor>.');
      } else if (action === 'help') {
        notice = 'Pilih item pada button list. Item bertanda ✓ menjalankan unequip; item bertanda ◇ menjalankan equip; consumable menjalankan activate. Buff dan efek samping ditampilkan bersama cooldown.';
      }
    } catch (error) {
      ctx.app.logger?.warn?.({ err: error, userId: ctx.senderId, action, value }, 'Inventory action rejected');
      return ctx.reply('Inventory: ' + error.message, { footer: 'OCARLIZ BOT · EQUIPMENT RULES' });
    }
    return showInventory(ctx, notice, page);
  }
};
