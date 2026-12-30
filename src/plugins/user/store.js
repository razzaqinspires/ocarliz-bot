function money(value) {
  return Math.max(0, Number(value) || 0).toLocaleString('id-ID');
}
function selectButton(title, rows, sectionTitle = 'Pilih tindakan', highlightLabel = 'PLAYER STORE') {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title,
      sections: [{ title: sectionTitle, highlight_label: highlightLabel, rows: rows.slice(0, 10) }]
    })
  }];
}
function row(title, description, id, header = 'STORE · NAVIGATION') {
  return { header, title: String(title).slice(0, 24), description: String(description || '').slice(0, 72), id };
}
const usage = [
  '*OCARLIZ STORE*',
  '.store',
  '.store list <type> [halaman]',
  '.store buy <SKU>',
  '.store history',
  '',
  'Contoh: .store buy T1-03'
].join('\n');

export default {
  name: 'store',
  aliases: ['shop', 'market'],
  category: 'USER',
  usage: '[list <type> [halaman]|buy <SKU>|history]',
  description: 'Store kosmetik profil dengan starter pack gratis dan transaksi koin melalui Bank OCARLIZ.',
  capabilities: ['database-heavy'],
  complexity: 2,
  freeEnergy: true,
  async execute(ctx) {
    const service = ctx.app.store;
    const action = String(ctx.args[0] || 'home').toLowerCase();

    try {
      const user = await service.ensureUser(ctx.senderId, ctx.senderName);
      const wallet = await service.walletBalance(ctx.senderId);

      if (action === 'buy' || action === 'purchase') {
        const sku = ctx.args[1];
        if (!sku) return ctx.reply(usage);
        const second = ctx.args[2] && /^\d+$/.test(ctx.args[2]) ? Number(ctx.args[2]) : null;
        const result = second === null
          ? await service.purchase(ctx.senderId, sku, null, ctx.senderName)
          : await service.purchase(ctx.senderId, sku, second, ctx.senderName);
        return ctx.reply([
          '*PURCHASE SUCCESSFUL*',
          'Produk: ' + result.item.name,
          'SKU: ' + result.item.sku,
          'Tier: ' + result.item.tier,
          'Harga: ' + money(result.item.price) + ' koin',
          'Sisa wallet: ' + money(result.walletBalance) + ' koin',
          'Bank transaction: ' + result.payment.transactionId,
          '',
          'Skin sudah masuk ke Loadout. Gunakan .loadout untuk memasangnya.'
        ].join('\n'), {
          quickReplies: [
            { text: 'Buka Loadout', id: '.loadout' },
            { text: 'Lanjut Store', id: '.store' }
          ],
          footer: 'OCARLIZ STORE · TRANSACTION SETTLED'
        });
      }

      if (action === 'list' || action === 'catalog') {
        const type = Number(ctx.args[1] || 1);
        const page = Math.max(1, Number(ctx.args[2] || 1));
        if (!Number.isInteger(type) || type < 1 || type > 5) return ctx.reply(usage);
        const catalog = (await service.catalog()).filter(item => item.type === type);
        if (!catalog.length) return ctx.reply('Skin Type ' + type + ' belum tersedia. Pasang aset dari recovery ZIP melalui profile:assets:install.');
        const pageSize = 8;
        const pages = Math.max(1, Math.ceil(catalog.length / pageSize));
        const selectedPage = Math.min(page, pages);
        const items = catalog.slice((selectedPage - 1) * pageSize, selectedPage * pageSize);
        const inventory = new Set(user.ownedProfileSkins || []);
        const rows = items.map(item => {
          const state = inventory.has(item.sku) ? 'DIMILIKI' : item.free ? 'STARTER GRATIS' : item.priceLabel;
          return row(item.sku + ' · ' + item.name, item.tier + ' · ' + state,
            inventory.has(item.sku) ? '.loadout equip ' + item.sku : '.store buy ' + item.sku);
        });
        if (selectedPage > 1) rows.push(row('← Halaman sebelumnya', 'Lihat skin sebelumnya', '.store list ' + type + ' ' + (selectedPage - 1)));
        if (selectedPage < pages) rows.push(row('Halaman berikutnya →', 'Lihat skin berikutnya', '.store list ' + type + ' ' + (selectedPage + 1)));
        return ctx.reply([
          '*OCARLIZ STORE · TYPE ' + type + '*',
          'Halaman ' + selectedPage + '/' + pages + ' · ' + catalog.length + ' produk',
          'Saldo wallet: ' + money(wallet) + ' koin',
          'Starter pack: T1-01, T1-02, T2-11 gratis.',
          '',
          ...items.map(item => {
            const owned = inventory.has(item.sku);
            return (owned ? '✓ ' : '• ') + item.sku + ' ' + item.name + ' — ' + item.tier + ' — ' + (owned ? 'DIMILIKI' : item.priceLabel);
          }),
          '',
          'Pilih item pada tombol daftar untuk membeli atau memasang skin yang sudah dimiliki.'
        ].join('\n'), {
          nativeButtons: selectButton('Skin Type ' + type, rows, 'Item dan transaksi', 'CATALOG · PAGE ' + selectedPage),
          quickReplies: [
            { text: 'Loadout', id: '.loadout' },
            { text: 'Store utama', id: '.store' }
          ],
          footer: 'OCARLIZ STORE · COIN CHECKOUT'
        });
      }

      if (action === 'history') {
        const history = await ctx.app.bank.history(ctx.senderId, 15);
        const purchases = history.filter(item => item.type === 'store_purchase');
        return ctx.reply([
          '*STORE PURCHASE HISTORY*',
          '',
          ...(purchases.length ? purchases.map(item =>
            item.id + ' · ' + (item.description || item.sku) + ' · ' + money(item.amount) + ' koin'
          ) : ['Belum ada transaksi pembelian skin.']),
          '',
          'Semua pembayaran Store menggunakan koin wallet dan dicatat oleh Bank OCARLIZ.'
        ].join('\n'));
      }

      if (action === 'home' || action === 'help') {
        const inventory = new Set(user.ownedProfileSkins || []);
        const catalog = await service.catalog();
        const freeCount = catalog.filter(item => item.free && inventory.has(item.sku)).length;
        const typeCounts = new Map([1, 2, 3, 4, 5].map(type => [type, catalog.filter(item => item.type === type)]));
        const countDescription = (type, format, prototype = false) => {
          const items = typeCounts.get(type) || [];
          const count = items.length;
          return count + ' aset tersedia · ' + format + (prototype ? ' · PROTOTYPE' : '');
        };
        const rows = [
          row('Type 1 · Classic', countDescription(1, 'PNG'), '.store list 1'),
          row('Type 2 · Landscape', countDescription(2, 'QHD PNG'), '.store list 2'),
          row('Type 3 · Mythic', countDescription(3, 'ANIMATED GIF'), '.store list 3'),
          row('Type 4 · Orbital', countDescription(4, 'ANIMATED GIF', true), '.store list 4'),
          row('Type 5 · Command Deck', countDescription(5, 'ANIMATED GIF', true), '.store list 5', 'COLLECTION · TYPE 5'),
          row('Player Profile', 'Buka profil pemain dan statistik akun', '.profile', 'PLAYER CENTER · PROFILE'),
          row('My Loadout', 'Lihat dan pasang skin yang sudah dimiliki', '.loadout', 'PLAYER CENTER · EQUIPMENT'),
          row('Leaderboard', 'Lihat peringkat XP dan kontribusi pemain', '.leaderboard', 'PLAYER CENTER · RANKING')
        ];
        return ctx.reply([
          '*OCARLIZ STORE*',
          'Personalize your player identity.',
          '',
          'Wallet: ' + money(wallet) + ' koin',
          'Skin dimiliki: ' + inventory.size + ' · Starter gratis: ' + freeCount + '/3',
          'Katalog tersedia: ' + catalog.length + ' aset fisik · 5 tipe',
          '',
          '*STARTER PACK · GRATIS*',
          'T1-01 Cyberpunk Nexus',
          'T1-02 Aurora Glass',
          'T2-11 Frostborne',
          '',
          '*STORE TIERS*',
          'Standard · 350–1.200 koin',
          'Premium · 900–2.600 koin',
          'Special · 1.600 koin',
          'Legendary · 4.500 koin',
          'Mythic · 6.000–10.500 koin',
          'Prototype · 14.000–18.000 koin',
          '',
          'Koin dipotong dari wallet dan hasil transaksi masuk ke Bank OCARLIZ. Tidak ada pembayaran uang asli di Store.'
        ].join('\n'), {
          nativeButtons: selectButton('OCARLIZ STORE', rows, 'Pilih kategori atau layanan', 'STORE · PLAYER DESTINATIONS'),
          quickReplies: [
            { text: 'Loadout', id: '.loadout' },
            { text: 'Upgrade Premium', id: '.upgrade' }
          ],
          footer: 'OCARLIZ STORE · PLAYER MARKET'
        });
      }

      return ctx.reply(usage);
    } catch (error) {
      ctx.app.logger.error({ err: error, userId: ctx.senderId, action }, 'Store command failed');
      return ctx.reply('Transaksi Store tidak dapat diproses: ' + String(error.message || error));
    }
  }
};
