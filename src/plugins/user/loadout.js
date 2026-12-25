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
    title: (active ? '✓ ' : '') + item.sku + ' · ' + item.name.slice(0, 18),
    description: 'Type ' + item.type + ' · ' + item.tier + ' · ' + (item.animated ? 'GIF' : 'PNG'),
    id: '.loadout equip ' + item.sku
  };
}

function fontSelectButton(fonts, current) {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Pilih font profil',
      sections: [{
        title: 'Font kartu Type 1–5',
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
  usage: '[inventory [type]|equip <SKU>|reset|font [list|set <font>]]',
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
          const image = await ctx.app.canvas.loadoutCard({
            user: loadout.user, items: loadout.items, active: loadout.active
          });
          return ctx.reply([
            'Font profil diperbarui: *' + result.label + '*.',
            'Font ini sekarang digunakan untuk seluruh kartu profil Type 1 sampai Type 5.',
            'Pilih opsi lain melalui tombol daftar di bawah.'
          ].join(String.fromCharCode(10)), {
            image,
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
        const image = await ctx.app.canvas.loadoutCard({
          user: loadout.user, items: loadout.items, active: loadout.active
        });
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
          nativeButtons: selectButton(loadout.items.map(item => row(item, loadout.active?.sku === item.sku))),
          quickReplies: [
            { text: 'Preview Profile', id: '.profile' },
            { text: 'Fonts', id: '.loadout font list' }
          ],
          footer: 'OCARLIZ LOADOUT · EQUIPPED'
        });
      }

      if (action === 'reset') {
        const result = await service.equip(ctx.senderId, 'T1-01', null, ctx.senderName);
        const loadout = await service.loadout(ctx.senderId, ctx.senderName);
        const image = await ctx.app.canvas.loadoutCard({
          user: loadout.user, items: loadout.items, active: loadout.active
        });
        return ctx.reply('Loadout dikembalikan ke starter skin *' + result.item.name + '*.', {
          image,
          quickReplies: [
            { text: 'Preview Profile', id: '.profile' },
            { text: 'Font Settings', id: '.loadout font list' }
          ],
          footer: 'OCARLIZ LOADOUT · RESET'
        });
      }

      const result = await service.loadout(ctx.senderId, ctx.senderName);
      const typeFilter = action === 'inventory' && ctx.args[1] ? Number(ctx.args[1]) : null;
      if (typeFilter !== null && (!Number.isInteger(typeFilter) || typeFilter < 1 || typeFilter > 5)) {
        return ctx.reply('Type inventory harus 1 sampai 5.');
      }
      const items = typeFilter === null ? result.items : result.items.filter(item => item.type === typeFilter);
      if (!items.length) return ctx.reply('Belum ada skin pada kategori ini. Buka .store untuk melihat produk.');
      const active = result.active;
      const image = await ctx.app.canvas.loadoutCard({
        user: result.user, items, active, filterType: typeFilter
      });
      const lines = [
        '*OCARLIZ LOADOUT*',
        'Skin aktif: ' + (active?.name || 'Default') + ' · ' + (active?.sku || 'T1-01'),
        'Koleksi: ' + result.items.length + ' skin',
        'Font: ' + (result.user.profileFont || 'inter'),
        '',
        ...items.slice(0, 12).map(item => (active?.sku === item.sku ? '✓ ' : '• ')
          + item.sku + ' · ' + item.name + ' · ' + item.tier + (item.animated ? ' · GIF' : ' · PNG')),
        ...(items.length > 12 ? ['… dan ' + (items.length - 12) + ' skin lainnya'] : []),
        '',
        'Pilih item dari tombol daftar untuk memasang skin.'
      ];
      const rows = items.map(item => row(item, active?.sku === item.sku));
      return ctx.reply(lines.join(String.fromCharCode(10)), {
        image,
        nativeButtons: selectButton(rows),
        quickReplies: [
          { text: 'Font Settings', id: '.loadout font list' },
          { text: 'Preview Profile', id: '.profile' }
        ],
        footer: 'OCARLIZ LOADOUT · PLAYER INVENTORY'
      });
    } catch (error) {
      return ctx.reply('Loadout: ' + String(error.message || error));
    }
  }
};
