import { PremiumService } from '../../services/premium-service.js';

function methodRows(orderId, methods) {
  return methods.map(method => ({
    title: method.code === 'BANK' ? 'Transfer Bank' : method.code,
    description: method.accountName ? 'Atas nama ' + method.accountName : 'Pembayaran ' + method.code,
    id: '.premium pay ' + orderId + ' ' + method.code
  }));
}

export default {
  name: 'premium',
  aliases: ['vip', 'membership', 'upgrade'],
  category: 'USER',
  usage: '[status|buy <hari>|custom <hari>|pay <invoice> <metode>|paid <invoice> <referensi>]',
  description: 'Pusat membership premium: paket fleksibel, diskon durasi, pembayaran, dan status langganan.',
  capabilities: ['database-heavy'],
  complexity: 3,
  freeEnergy: true,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'home').toLowerCase();
    const service = ctx.app.premium;
    const status = service.getStatus(ctx.senderId);

    if (action === 'status') {
      return ctx.reply([
        '*OCARLIZ PREMIUM · MEMBERSHIP STATUS*',
        'Status: ' + (status.active ? 'AKTIF' : 'FREE'),
        'Sisa waktu: ' + status.remainingLabel,
        'Berakhir: ' + (status.active ? new Date(status.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '—'),
        '',
        'Perpanjangan akan ditambahkan setelah masa aktif saat ini.'
      ].join('\n'), { quickReplies: [{ text: 'Lihat paket premium', id: '.premium' }, { text: 'Profil saya', id: '.profile' }] });
    }

    if (action === 'pay') {
      try {
        const { order, method } = await service.chooseMethod(ctx.args[1], ctx.senderId, ctx.args[2]);
        const account = method.code === 'BANK'
          ? ['Bank: ' + method.bankName, 'Nomor rekening: ' + method.accountNumber]
          : ['Nomor tujuan: ' + method.accountNumber];
        return ctx.reply([
          '*INSTRUKSI PEMBAYARAN PREMIUM*',
          'Invoice: ' + order.id,
          'Metode: ' + method.code,
          ...account,
          'Penerima: ' + method.accountName,
          '',
          'Total: ' + PremiumService.money(order.quote.total),
          'Catatan: transfer tepat sesuai nominal.',
          '',
          'Setelah membayar, kirim:',
          '.premium paid ' + order.id + ' NOMOR_REFERENSI',
          '',
          'Premium aktif setelah owner memverifikasi pembayaran.'
        ].join('\n'), { quickReplies: [{ text: 'Kirim referensi pembayaran', id: '.premium paid ' + order.id + ' REF-ISI-MANUAL' }] });
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'paid') {
      try {
        const order = await service.submitReference(ctx.args[1], ctx.senderId, ctx.args.slice(2).join(' '));
        const ownerNumbers = ctx.app.config.ownerNumbers || [];
        await Promise.allSettled(ownerNumbers.map(number => ctx.sock.sendMessage(number + '@s.whatsapp.net', {
          text: '*OCARLIZ PREMIUM · PAYMENT REVIEW*\\nInvoice: ' + order.id + '\\nPengguna: ' + order.userName + '\\nDurasi: ' + order.days + ' hari\\nMetode: ' + order.paymentMethod + '\\nTotal: ' + PremiumService.money(order.quote.total) + '\\nReferensi: ' + order.paymentReference + '\\n\\nVerifikasi: .premium approve ' + order.id + ' atau .premium reject ' + order.id
        })));
        return ctx.reply('Referensi pembayaran untuk invoice *' + order.id + '* telah dikirim. Owner sudah diberi notifikasi. Status: menunggu verifikasi. Simpan invoice ini untuk pelacakan.');
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'buy' || action === 'custom') {
      try {
        const days = Number(ctx.args[1]);
        const { order, methods } = await service.createOrder(ctx.senderId, ctx.senderName, days);
        const q = order.quote;
        return ctx.reply([
          '*OCARLIZ PREMIUM · INVOICE*',
          'Invoice: ' + order.id,
          'Durasi: ' + q.days + ' hari',
          'Harga dasar: ' + PremiumService.money(q.subtotal),
          'Diskon durasi: ' + q.discountPercent + '% (−' + PremiumService.money(q.discount) + ')',
          'Biaya layanan: ' + q.feePercent + '% (' + PremiumService.money(q.fee) + ')',
          '*TOTAL: ' + PremiumService.money(q.total) + '*',
          '',
          'Pilih metode pembayaran di tombol berikut.',
          'Invoice berlaku 24 jam.'
        ].join('\n'), {
          nativeButtons: [{ name: 'single_select', buttonParamsJson: JSON.stringify({
            title: 'Pilih pembayaran',
            sections: [{ title: 'Metode tersedia', highlight_label: 'PAYMENT METHODS · INVOICE', rows: methodRows(order.id, methods) }]
          }) }],
          footer: 'OCARLIZ PREMIUM · SECURE CHECKOUT'
        });
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'approve' || action === 'reject') {
      if (!ctx.isOwner) return ctx.reply('Perintah verifikasi hanya dapat digunakan owner.');
      try {
        const order = await service.reviewOrder(ctx.args[1], ctx.senderId, action === 'approve');
        await ctx.sock.sendMessage(order.userId, { text: action === 'approve'
          ? 'Pembayaran premium invoice ' + order.id + ' telah diverifikasi. Membership aktif sampai ' + new Date(order.premiumUntil).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + '.'
          : 'Pembayaran premium invoice ' + order.id + ' ditolak. Hubungi owner jika Anda memerlukan pemeriksaan ulang.'
        }).catch(error => ctx.app.logger.warn({ err: error, orderId: order.id }, 'Premium review notification failed'));
        return ctx.reply(action === 'approve'
          ? 'Invoice ' + order.id + ' disetujui. Premium pengguna aktif sampai ' + new Date(order.premiumUntil).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + '.'
          : 'Invoice ' + order.id + ' ditolak. Premium tidak diaktifkan.');
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'pending') {
      if (!ctx.isOwner) return ctx.reply('Daftar invoice hanya dapat dilihat owner.');
      const rows = service.listPending();
      return ctx.reply(['*PREMIUM · PENDING ORDERS*', '', ...(rows.length ? rows.map(item =>
        item.id + ' · ' + item.userName + ' · ' + item.days + ' hari · ' + PremiumService.money(item.quote.total) + ' · ' + item.status
      ) : ['Tidak ada invoice tertunda.']), '', 'Verifikasi: .premium approve ID atau .premium reject ID'].join('\n'));
    }

    const settings = service.settings();
    const quote7 = service.quote(7);
    const quote30 = service.quote(30);
    const quote90 = service.quote(90);
    const quote365 = service.quote(365);
    const activeStatus = status.active ? 'PREMIUM · ' + status.remainingLabel : 'FREE';
    const packageRows = [
      { header: 'MEMBERSHIP · 7 DAYS', title: '7 hari', description: PremiumService.money(quote7.total) + ' · harga reguler', id: '.premium buy 7' },
      { header: 'MEMBERSHIP · 30 DAYS', title: '30 hari', description: PremiumService.money(quote30.total) + ' · diskon ' + quote30.discountPercent + '%', id: '.premium buy 30' },
      { header: 'MEMBERSHIP · 90 DAYS', title: '90 hari', description: PremiumService.money(quote90.total) + ' · diskon ' + quote90.discountPercent + '%', id: '.premium buy 90' },
      { header: 'MEMBERSHIP · 365 DAYS', title: '365 hari', description: PremiumService.money(quote365.total) + ' · diskon ' + quote365.discountPercent + '%', id: '.premium buy 365' }
    ];
    return ctx.reply([
      '*OCARLIZ PREMIUM · MEMBERSHIP DIRECTORY*',
      'Status akun: *' + activeStatus + '*',
      'Harga dasar: ' + PremiumService.money(settings.dailyRate) + '/hari',
      '',
      '*BENEFIT YANG AKTIF DI SISTEM*',
      '1. Premium AI melalui .premiumai — analisis bertahap: dekomposisi kebutuhan, review risiko/desain, lalu sintesis solusi.',
      '2. Status membership dan sisa masa aktif tercatat pada .premium status dan profil .profile.',
      '3. Perpanjangan menumpuk: durasi baru dimulai setelah masa aktif berjalan berakhir.',
      '',
      '*DAFTAR PAKET MEMBERSHIP*',
      '7 hari · ' + PremiumService.money(quote7.total),
      '30 hari · ' + PremiumService.money(quote30.total) + ' (diskon ' + quote30.discountPercent + '%)',
      '90 hari · ' + PremiumService.money(quote90.total) + ' (diskon ' + quote90.discountPercent + '%)',
      '365 hari · ' + PremiumService.money(quote365.total) + ' (diskon ' + quote365.discountPercent + '%)',
      'Pilihan manual: .premium buy 7 | .premium buy 30 | .premium buy 90 | .premium buy 365',
      '',
      'Durasi khusus: .premium custom JUMLAH_HARI (1–3.650 hari).',
      'Contoh: .premium custom 45',
      'Checkout: pilih paket → pilih metode → kirim referensi → tunggu verifikasi owner.',
      'Invoice berlaku 24 jam. Membership aktif setelah pembayaran disetujui owner.',
      '',
      '*PROGRAM PENGHASILAN TERPISAH*',
      '.affiliate — katalog kampanye, tracking link, statistik, dan wallet affiliate.',
      '.referral — kode ajak-murid Murid Bot dengan komisi pendaftaran tervalidasi.',
      'Affiliate dan Referral bukan benefit Premium dan tidak memerlukan membership Premium.'
    ].join('\n'), {
      nativeButtons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Premium & Earning Programs',
          sections: [
            { title: '01 · MEMBERSHIP PACKAGES', highlight_label: 'PILIH DURASI PREMIUM', rows: packageRows },
            { title: '02 · PROGRAM PENGHASILAN', highlight_label: 'INDEPENDENT FROM PREMIUM', rows: [
              { header: 'AFFILIATE MARKETING', title: 'Buka Affiliate', description: 'Katalog promosi, komisi kampanye, tracking URL, dan wallet.', id: '.affiliate' },
              { header: 'MURID BOT REFERRAL', title: 'Buka Referral', description: 'Kode ajak-murid dan komisi Rp10.000 per pendaftaran valid.', id: '.referral' }
            ] }
          ]
        })
      }],
      quickReplies: [
        { text: 'Status Premium', id: '.premium status' },
        { text: 'Affiliate Marketing', id: '.affiliate' },
        { text: 'Referral Murid Bot', id: '.referral' }
      ],
      footer: 'OCARLIZ PREMIUM · MEMBERSHIP'
    });
  }
};
