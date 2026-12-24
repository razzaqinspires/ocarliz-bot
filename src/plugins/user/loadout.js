function selectButton(rows) {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Pilih skin untuk dipasang',
      sections: [{ title: 'Owned profile skins', rows: rows.slice(0, 10) }]
    })
  }];
}
function row(item, active) {
  return {
    title: (active ? '✓ ' : '') + item.sku + ' · ' + item.name.slice(0, 15),
    description: 'Type ' + item.type + ' · ' + item.tier + ' · ' + (item.animated ? 'GIF' : 'PNG'),
    id: '.loadout equip ' + item.sku
  };
}

export default {
  name: 'loadout',
  aliases: ['inventoryskin', 'cosmetics'],
  category: 'USER',
  usage: '[inventory [type]|equip <SKU>|reset]',
  description: 'Kelola koleksi kosmetik dan skin profil aktif.',
  capabilities: ['database-heavy', 'render'],
  complexity: 2,
  freeEnergy: true,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'home').toLowerCase();
    const service = ctx.app.store;

    try {
      if (action === 'equip' || action === 'set') {
        let result;
        if (ctx.args[2] && /^\d+$/.test(ctx.args[2])) {
          result = await service.equip(ctx.senderId, ctx.args[1], Number(ctx.args[2]), ctx.senderName);
        } else if (ctx.args[1]) {
          result = await service.equip(ctx.senderId, ctx.args[1], null, ctx.senderName);
        } else {
          return ctx.reply('Gunakan .loadout equip T1-01 atau .loadout equip 1 1.');
        }
        return ctx.reply([
          '*LOADOUT UPDATED*',
          'Skin aktif: ' + result.item.name,
          'SKU: ' + result.item.sku,
          'Type: ' + result.item.type,
          'Tier: ' + result.item.tier,
          '',
          'Gunakan .profile untuk melihat kartu profil.'
        ].join('\n'), {
          quickReplies: [
            { text: 'Preview Profile', id: '.profile' },
            { text: 'Store', id: '.store' }
          ],
          footer: 'OCARLIZ LOADOUT · EQUIPPED'
        });
      }

      if (action === 'reset') {
        const result = await service.equip(ctx.senderId, 'T1-01', null, ctx.senderName);
        return ctx.reply('Loadout dikembalikan ke starter skin ' + result.item.name + '.');
      }

      const result = await service.loadout(ctx.senderId, ctx.senderName);
      const typeFilter = action === 'inventory' && ctx.args[1] ? Number(ctx.args[1]) : null;
      if (typeFilter !== null && (!Number.isInteger(typeFilter) || typeFilter < 1 || typeFilter > 5)) {
        return ctx.reply('Type inventory harus 1 sampai 5.');
      }
      const items = typeFilter === null ? result.items : result.items.filter(item => item.type === typeFilter);
      if (!items.length) return ctx.reply('Belum ada skin pada kategori ini. Buka .store untuk melihat produk.');
      const lines = [
        '*OCARLIZ LOADOUT*',
        'Skin aktif: ' + (result.active?.name || 'Default') + ' · ' + (result.active?.sku || 'T1-01'),
        'Koleksi: ' + result.items.length + ' skin',
        '',
        ...items.map(item => (result.active?.sku === item.sku ? '✓ ' : '• ')
          + item.sku + ' · ' + item.name + ' · ' + item.tier + (item.animated ? ' · GIF' : ' · PNG')),
        '',
        'Pasang skin: .loadout equip <SKU>',
        'Contoh: .loadout equip T2-11'
      ];
      const rows = items.map(item => row(item, result.active?.sku === item.sku));
      return ctx.reply(lines.join('\n'), {
        nativeButtons: selectButton(rows),
        quickReplies: [
          { text: 'Store', id: '.store' },
          { text: 'Preview Profile', id: '.profile' }
        ],
        footer: 'OCARLIZ LOADOUT · PLAYER INVENTORY'
      });
    } catch (error) {
      return ctx.reply('Loadout: ' + String(error.message || error));
    }
  }
};
