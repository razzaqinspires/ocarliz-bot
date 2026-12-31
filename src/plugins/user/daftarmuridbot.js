import { MURIDBOT_REGISTRATION_PRICE } from '../../services/muridbot-service.js';

function money(value) {
  return 'Rp' + Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID');
}

function methodRows(ctx, order, methods) {
  const prefix = ctx.prefix || '.';
  return methods.map(method => ({
    title: method.code === 'BANK' ? 'Transfer Bank' : method.code,
    description: method.accountName ? 'Atas nama ' + method.accountName : 'Pembayaran ' + method.code,
    id: prefix + 'daftarmuridbot pay ' + order.id + ' ' + method.code
  }));
}

function paymentTarget(method) {
  return method.code === 'BANK'
    ? ['Bank: ' + (method.bankName || '—'), 'Nomor rekening: ' + method.accountNumber]
    : ['Nomor tujuan: ' + method.accountNumber];
}

function statusLabel(order) {
  if (order.status === 'awaiting_payment' && order.expiresAt <= Date.now()) return 'KEDALUWARSA';
  return ({
    awaiting_payment: 'MENUNGGU PEMBAYARAN',
    payment_submitted: 'MENUNGGU VERIFIKASI OWNER',
    approved: 'TERVERIFIKASI / DISETUJUI',
    rejected: 'DITOLAK',
    expired: 'KEDALUWARSA'
  })[order.status] || String(order.status || 'TIDAK DIKETAHUI').toUpperCase();
}

export default {
  name: 'daftarmuridbot',
  aliases: ['daftarmurid', 'joinmuridbot'],
  category: 'USER',
  usage: '[KODE_AFFILIATE|status|pay <invoice> <metode>|paid <invoice> <referensi>|referral <kode>]',
  description: 'Pendaftaran Murid Bot dengan invoice Rp40.000, metode pembayaran terkonfigurasi, verifikasi owner, dan atribusi referral referral.',
  capabilities: ['database-heavy'],
  complexity: 3,
  freeEnergy: true,

  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    const service = ctx.app.muridbotReferralReferral;
    const action = String(ctx.args[0] || 'home').toLowerCase();

    if (ctx.serialized?.isGroup) {
      return ctx.reply('Pendaftaran dan instruksi pembayaran hanya tersedia melalui chat pribadi dengan bot. Buka chat pribadi, lalu kirim .daftarmuridbot.');
    }

    if (action === 'help') {
      return ctx.reply([
        '*MURID BOT · REGISTRATION COMMANDS*',
        '.daftarmuridbot — buat atau lanjutkan invoice Rp40.000',
        '.daftarmuridbot KODE_AFFILIATE — buat invoice dengan kode referral',
        '.daftarmuridbot pay ID METODE — pilih metode pembayaran',
        '.daftarmuridbot paid ID REFERENSI — kirim referensi transfer',
        '.daftarmuridbot referral KODE — tambahkan kode sebelum pembayaran dikirim',
        '.daftarmuridbot status — periksa invoice terakhir',
        '',
        'Invoice berlaku 24 jam. Aktivasi program dilakukan setelah verifikasi owner.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Buat Invoice', id: prefix + 'daftarmuridbot' },
          { text: 'Info Program', id: prefix + 'muridbot' }
        ]
      });
    }

    if (action === 'status') {
      const order = service.getLatestOrder(ctx.senderId);
      if (!order) return ctx.reply('Belum ada invoice Murid Bot. Gunakan .daftarmuridbot untuk memulai pendaftaran.');
      return ctx.reply([
        '*MURID BOT · REGISTRATION STATUS*',
        'Invoice: ' + order.id,
        'Status: ' + statusLabel(order),
        'Biaya: ' + money(order.amount),
        'Metode: ' + (order.paymentMethod || 'Belum dipilih'),
        'Referral: ' + (order.referralCode || 'Tidak ada'),
        'Dibuat: ' + new Date(order.createdAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        'Batas pembayaran: ' + new Date(order.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
      ].join('\n'), {
        quickReplies: [{ text: 'Kembali ke Info', id: prefix + 'muridbot' }]
      });
    }

    if (action === 'pending') {
      if (!ctx.isOwner) return ctx.reply('Daftar verifikasi invoice hanya dapat dilihat owner.');
      const orders = service.pendingRegistrations();
      return ctx.reply([
        '*MURID BOT · PAYMENT REVIEW QUEUE*',
        ...(orders.length ? orders.map(order =>
          order.id + ' · ' + order.userName + ' · ' + money(order.amount) + ' · ' + (order.referralCode || 'direct')
        ) : ['Tidak ada pembayaran pendaftaran yang menunggu verifikasi.']),
        '',
        'Setujui: .daftarmuridbot approve ID',
        'Tolak: .daftarmuridbot reject ID'
      ].join('\n'));
    }

    if (action === 'approve' || action === 'reject') {
      if (!ctx.isOwner) return ctx.reply('Verifikasi pendaftaran hanya dapat dilakukan owner.');
      try {
        const order = await service.reviewOrder(ctx.args[1], ctx.senderId, action === 'approve');
        const message = action === 'approve'
          ? 'Pembayaran Murid Bot untuk invoice ' + order.id + ' telah disetujui. Pendaftaran Anda tercatat; hubungi mentor untuk informasi akses program.'
          : 'Pembayaran Murid Bot untuk invoice ' + order.id + ' ditolak. Hubungi owner jika diperlukan pemeriksaan ulang.';
        await ctx.sock.sendMessage(order.userId, { text: message }).catch(error =>
          ctx.app.logger.warn({ err: error, orderId: order.id }, 'Murid Bot registration decision notification failed')
        );
        return ctx.reply(action === 'approve'
          ? 'Invoice ' + order.id + ' disetujui. Status pendaftaran tercatat sebagai approved.'
          : 'Invoice ' + order.id + ' ditolak. Tidak ada komisi referral yang dicatat.');
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'pay') {
      try {
        const methods = (ctx.app.premium.settings().methods || []).filter(item => item.enabled !== false);
        const { order, method } = await service.chooseMethod(ctx.args[1], ctx.senderId, ctx.args[2], methods);
        return ctx.reply([
          '*MURID BOT · PAYMENT INSTRUCTIONS*',
          'Invoice: ' + order.id,
          'Program: Murid Bot Research & Development',
          ...paymentTarget(method),
          'Penerima: ' + method.accountName,
          '',
          '*TOTAL TRANSFER: ' + money(MURIDBOT_REGISTRATION_PRICE) + '*',
          'Transfer tepat sesuai nominal agar verifikasi lebih mudah.',
          '',
          'Setelah transfer, kirim:',
          prefix + 'daftarmuridbot paid ' + order.id + ' NOMOR_REFERENSI',
          '',
          'Status pendaftaran berubah setelah owner memverifikasi pembayaran.'
        ].join('\n'), {
          quickReplies: [{ text: 'Kirim Referensi Transfer', id: prefix + 'daftarmuridbot paid ' + order.id + ' REF-ISI-MANUAL' }],
          footer: 'MURID BOT · SECURE REGISTRATION PAYMENT'
        });
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'paid') {
      try {
        const order = await service.submitReference(ctx.args[1], ctx.senderId, ctx.args.slice(2).join(' '));
        const ownerNumbers = ctx.app.config.ownerNumbers || [];
        await Promise.allSettled(ownerNumbers.map(number => ctx.sock.sendMessage(number + '@s.whatsapp.net', {
          text: [
            '*MURID BOT · REGISTRATION PAYMENT REVIEW*',
            'Invoice: ' + order.id,
            'Pendaftar: ' + order.userName,
            'User ID: ' + order.userId,
            'Total: ' + money(order.amount),
            'Metode: ' + order.paymentMethod,
            'Referensi: ' + order.paymentReference,
            'Referral: ' + (order.referralCode || 'Tidak ada'),
            '',
            'Verifikasi: .daftarmuridbot approve ' + order.id,
            'Tolak: .daftarmuridbot reject ' + order.id
          ].join('\n')
        })));
        return ctx.reply('Referensi pembayaran untuk invoice *' + order.id + '* diterima dan dikirim kepada owner untuk verifikasi. Simpan ID invoice untuk pelacakan.');
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'referral') {
      try {
        const order = service.getLatestOrder(ctx.senderId);
        if (!order) throw new Error('Buat invoice terlebih dahulu melalui .daftarmuridbot.');
        const updated = await service.attachReferral(order.id, ctx.senderId, ctx.args[1]);
        return ctx.reply('Kode referral *' + updated.referralCode + '* berhasil ditautkan ke invoice ' + updated.id + '. Komisi dicatat setelah pembayaran diverifikasi owner.');
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    const settings = ctx.app.premium.settings();
    const methods = (settings.methods || []).filter(item => item.enabled !== false);
    if (!methods.length) {
      return ctx.reply('Pendaftaran belum dapat membuat invoice karena metode pembayaran belum dikonfigurasi. Silakan hubungi pengelola program.');
    }

    const referralCode = action === 'home' ? '' : ctx.args[0];
    try {
      const { order, created } = await service.createOrder(ctx.senderId, ctx.senderName, referralCode);
      const remaining = Math.max(0, order.expiresAt - Date.now());
      const minutes = Math.ceil(remaining / 60000);
      return ctx.reply([
        '*MURID BOT · REGISTRATION INVOICE*',
        'Invoice: *' + order.id + '*',
        'Program: Premium Research & Development',
        'Status: ' + statusLabel(order),
        '',
        'Biaya pendaftaran: *' + money(MURIDBOT_REGISTRATION_PRICE) + '*',
        'Referral: ' + (order.referralCode || 'Tidak ada'),
        'Masa berlaku: ' + (order.status === 'payment_submitted' ? 'menunggu verifikasi' : minutes + ' menit'),
        '',
        created ? 'Invoice baru berhasil dibuat.' : 'Invoice aktif sebelumnya ditemukan dan digunakan kembali.',
        'Pilih metode pembayaran melalui tombol daftar di bawah.',
        '',
        'Perintah: .daftarmuridbot help'
      ].join('\n'), {
        nativeButtons: [{
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: 'Pilih Metode Pembayaran',
            sections: [{
              title: 'Metode yang dikonfigurasi',
              highlightLabel: 'INVOICE Rp40.000',
              rows: methodRows(ctx, order, methods)
            }]
          })
        }],
        footer: 'MURID BOT · REGISTRATION CHECKOUT'
      });
    } catch (error) {
      return ctx.reply(error.message, {
        quickReplies: [{ text: 'Lihat Program', id: prefix + 'muridbot' }]
      });
    }
  }
};
