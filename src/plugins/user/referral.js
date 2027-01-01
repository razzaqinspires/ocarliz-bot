import { MURIDBOT_REGISTRATION_PRICE, MURIDBOT_REFERRAL_COMMISSION, MURIDBOT_PROGRAM_SHARE } from '../../services/muridbot-service.js';

function money(value) {
  return 'Rp' + Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID');
}

export default {
  name: 'referral',
  aliases: ['referal', 'muridreferral'],
  category: 'USER',
  usage: '[daftar|status|income|payout <kode> <nominal>|help]',
  description: 'Program rujukan khusus Murid Bot: kode referral, komisi pendaftaran terverifikasi, dan pencairan manual.',
  capabilities: ['database-heavy'],
  complexity: 2,
  freeEnergy: true,

  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    if (ctx.serialized?.isGroup) {
      return ctx.reply('Pengelolaan referral Murid Bot hanya tersedia melalui chat pribadi dengan bot.');
    }

    const action = String(ctx.args[0] || 'status').toLowerCase();
    const service = ctx.app.muridbotReferral;

    if (action === 'daftar' || action === 'register') {
      const { member, created } = await service.registerReferral(ctx.senderId, ctx.senderName);
      return ctx.reply([
        '*MURID BOT · REFERRAL REGISTRATION*',
        created ? 'Registrasi referral berhasil.' : 'Akun Anda sudah terdaftar sebagai referral partner Murid Bot.',
        '',
        'Nama: ' + member.name,
        'Kode referral: *' + member.code + '*',
        'Status: ACTIVE',
        '',
        'Gunakan kode pada invoice pendaftar:',
        prefix + 'daftarmuridbot ' + member.code,
        '',
        'Komisi: *' + money(MURIDBOT_REFERRAL_COMMISSION) + '* untuk setiap pendaftaran ' + money(MURIDBOT_REGISTRATION_PRICE) + ' yang dibayar dan disetujui owner.',
        'Pembagian biaya ' + money(MURIDBOT_REGISTRATION_PRICE) + ': ' + money(MURIDBOT_REFERRAL_COMMISSION) + ' komisi partner + ' + money(MURIDBOT_PROGRAM_SHARE) + ' mentor/program.',
        'Program ini khusus referral pendaftaran Murid Bot; tidak sama dengan Affiliate Marketing.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Buat Invoice Referral', id: prefix + 'daftarmuridbot ' + member.code },
          { text: 'Lihat Komisi', id: prefix + 'referral income' }
        ],
        footer: 'MURID BOT · REFERRAL PROGRAM'
      });
    }

    if (action === 'income' || action === 'pendapatan' || action === 'komisi') {
      const summary = service.referralSummary(ctx.senderId);
      if (!summary) return ctx.reply('Anda belum menjadi referral partner. Gunakan .referral daftar terlebih dahulu.');
      return ctx.reply([
        '*MURID BOT · REFERRAL EARNINGS*',
        'Kode: ' + summary.member.code,
        'Pendaftaran valid: ' + summary.qualifiedReferrals,
        'Komisi per pendaftaran: ' + money(MURIDBOT_REFERRAL_COMMISSION),
        'Total komisi tercatat: *' + money(summary.earned) + '*',
        'Telah dibayarkan: ' + money(summary.paid),
        'Menunggu pencairan: *' + money(summary.pending) + '*',
        '',
        'Komisi hanya dihitung setelah invoice referral dibayar dan disetujui owner. Pencairan dicatat secara manual.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Status Referral', id: prefix + 'referral status' },
          { text: 'Info Program', id: prefix + 'muridbot query referral' }
        ]
      });
    }

    if (action === 'payout') {
      if (!ctx.isOwner) return ctx.reply('Pencatatan pencairan referral hanya dapat dilakukan owner.');
      try {
        const summary = await service.markReferralPayout(ctx.args[1], ctx.args[2], ctx.senderId);
        await ctx.sock.sendMessage(summary.member.userId, {
          text: [
            '*MURID BOT · REFERRAL PAYOUT UPDATE*',
            'Kode: ' + summary.member.code,
            'Nominal pencairan tercatat: ' + money(ctx.args[2]),
            'Total komisi: ' + money(summary.earned),
            'Telah dibayarkan: ' + money(summary.paid),
            'Sisa komisi: ' + money(summary.pending)
          ].join('\n')
        }).catch(error => ctx.app.logger.warn({ err: error, referralCode: summary.member.code }, 'Referral payout notification failed'));
        return ctx.reply('Pencairan referral ' + summary.member.code + ' dicatat: ' + money(ctx.args[2]) + '. Sisa komisi: ' + money(summary.pending) + '.');
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'help') {
      return ctx.reply([
        '*MURID BOT · REFERRAL GUIDE*',
        '.referral daftar — daftar sebagai referral partner Murid Bot',
        '.referral status — lihat kode dan status referral',
        '.referral income — lihat komisi pendaftaran',
        '.daftarmuridbot KODE — cantumkan kode pada invoice pendaftar',
        '.referral payout KODE NOMINAL — owner mencatat pencairan manual',
        '',
        'Komisi ' + money(MURIDBOT_REFERRAL_COMMISSION) + ' berasal dari pendaftaran Murid Bot ' + money(MURIDBOT_REGISTRATION_PRICE) + ' yang dibayar dan disetujui owner.',
        'Referral tidak sama dengan program Affiliate Marketing. Gunakan .affiliate untuk promosi katalog/URL dan wallet affiliate.'
      ].join('\n'));
    }

    const member = service.getReferral(ctx.senderId);
    if (!member) {
      return ctx.reply([
        '*MURID BOT · REFERRAL STATUS*',
        'Status: BELUM TERDAFTAR',
        'Daftar referral hanya untuk program ajak-murid Murid Bot.',
        '',
        '*SKEMA KOMISI*',
        'Biaya pendaftaran: ' + money(MURIDBOT_REGISTRATION_PRICE),
        'Komisi partner: *' + money(MURIDBOT_REFERRAL_COMMISSION) + '* per pendaftaran valid.',
        'Alokasi mentor/program: ' + money(MURIDBOT_PROGRAM_SHARE),
        'Contoh: 5 pendaftaran valid = ' + money(MURIDBOT_REFERRAL_COMMISSION * 5) + '.',
        'Pendaftaran dihitung setelah pembayaran diterima dan disetujui owner.',
        '',
        'Daftar dan dapatkan kode: .referral daftar',
        'Referral berbeda dari Affiliate Marketing: .affiliate.'
      ].join('\n'), {
        quickReplies: [{ text: 'Daftar Referral', id: prefix + 'referral daftar' }]
      });
    }

    const summary = service.referralSummary(ctx.senderId);
    return ctx.reply([
      '*MURID BOT · REFERRAL STATUS*',
      'Status: ACTIVE',
      'Kode: *' + member.code + '*',
      'Pendaftaran valid: ' + summary.qualifiedReferrals,
      'Komisi per pendaftaran valid: ' + money(MURIDBOT_REFERRAL_COMMISSION),
      'Komisi tercatat: ' + money(summary.earned),
      'Telah dibayarkan: ' + money(summary.paid),
      'Menunggu pencairan: ' + money(summary.pending),
      '',
      'Bagikan kode melalui: .daftarmuridbot ' + member.code,
      'Rincian: .referral income · Program lain: .affiliate.'
    ].join('\n'), {
      quickReplies: [
        { text: 'Lihat Komisi', id: prefix + 'referral income' },
        { text: 'Bagikan Kode', id: prefix + 'daftarmuridbot ' + member.code },
        { text: 'Affiliate Marketing', id: prefix + 'affiliate' }
      ]
    });
  }
};
