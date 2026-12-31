import { MURIDBOT_AFFILIATE_COMMISSION } from '../../services/muridbot-service.js';

function money(value) {
  return 'Rp' + Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID');
}

export default {
  name: 'affiliate',
  aliases: ['afiliasi', 'muridaffiliate'],
  category: 'USER',
  usage: '[daftar|status|income|payout <kode> <nominal>|help]',
  description: 'Registrasi affiliate Murid Bot, kode referral, dan ringkasan komisi dari pendaftaran yang telah diverifikasi.',
  capabilities: ['database-heavy'],
  complexity: 2,
  freeEnergy: true,

  async execute(ctx) {
    const prefix = ctx.prefix || '.';
    if (ctx.serialized?.isGroup) {
      return ctx.reply('Registrasi dan informasi affiliate hanya tersedia melalui chat pribadi dengan bot.');
    }

    const action = String(ctx.args[0] || 'status').toLowerCase();
    const service = ctx.app.muridbot;

    if (action === 'daftar' || action === 'register') {
      const { member, created } = await service.registerAffiliate(ctx.senderId, ctx.senderName);
      return ctx.reply([
        '*MURID BOT · AFFILIATE REGISTRATION*',
        created ? 'Registrasi affiliate berhasil.' : 'Akun Anda sudah terdaftar sebagai affiliate.',
        '',
        'Nama: ' + member.name,
        'Kode affiliate: *' + member.code + '*',
        'Status: ACTIVE',
        '',
        'Gunakan kode ini pada pendaftaran calon murid:',
        prefix + 'daftarmuridbot ' + member.code,
        '',
        'Komisi: *' + money(MURIDBOT_AFFILIATE_COMMISSION) + '* untuk setiap pendaftaran yang lunas dan disetujui owner.',
        'Komisi belum dihitung dari klik atau invoice yang belum dibayar. Pencairan dicatat secara manual.',
        'Tracking URL iklan belum aktif; kode referral saat ini dicantumkan pada invoice WhatsApp.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Buat Invoice Referral', id: prefix + 'daftarmuridbot ' + member.code },
          { text: 'Lihat Pendapatan', id: prefix + 'affiliate income' }
        ],
        footer: 'MURID BOT · AFFILIATE PROGRAM'
      });
    }

    if (action === 'income' || action === 'pendapatan' || action === 'komisi') {
      const summary = service.affiliateSummary(ctx.senderId);
      if (!summary) return ctx.reply('Akun affiliate belum terdaftar. Jalankan .affiliate daftar terlebih dahulu.');
      return ctx.reply([
        '*MURID BOT · AFFILIATE EARNINGS*',
        'Kode: ' + summary.member.code,
        'Pendaftaran valid: ' + summary.qualifiedReferrals,
        'Komisi per pendaftaran: ' + money(MURIDBOT_AFFILIATE_COMMISSION),
        'Total komisi tercatat: *' + money(summary.earned) + '*',
        'Telah dibayarkan: ' + money(summary.paid),
        'Menunggu pencairan: *' + money(summary.pending) + '*',
        '',
        'Komisi hanya dihitung dari invoice pendaftaran yang telah disetujui owner. Pembayaran komisi dilakukan melalui proses manual.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Status Affiliate', id: prefix + 'affiliate status' },
          { text: 'Info Program', id: prefix + 'muridbot query affiliate' }
        ]
      });
    }

    if (action === 'payout') {
      if (!ctx.isOwner) return ctx.reply('Pencatatan pencairan komisi hanya dapat dilakukan owner.');
      try {
        const summary = await service.markAffiliatePayout(ctx.args[1], ctx.args[2], ctx.senderId);
        await ctx.sock.sendMessage(summary.member.userId, {
          text: [
            '*MURID BOT · AFFILIATE PAYOUT UPDATE*',
            'Kode: ' + summary.member.code,
            'Nominal pencairan tercatat: ' + money(ctx.args[2]),
            'Total komisi: ' + money(summary.earned),
            'Telah dibayarkan: ' + money(summary.paid),
            'Sisa komisi: ' + money(summary.pending)
          ].join('\\n')
        }).catch(error => ctx.app.logger.warn({ err: error, affiliateCode: summary.member.code }, 'Affiliate payout notification failed'));
        return ctx.reply('Pencairan affiliate ' + summary.member.code + ' berhasil dicatat: ' + money(ctx.args[2]) + '. Sisa komisi: ' + money(summary.pending) + '.');
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    if (action === 'help') {
      return ctx.reply([
        '*MURID BOT · AFFILIATE GUIDE*',
        '.affiliate daftar — registrasi affiliate dan terbitkan kode',
        '.affiliate status — lihat status serta kode affiliate',
        '.affiliate income — lihat jumlah referral valid dan komisi',
        '.affiliate payout KODE NOMINAL — catat pencairan setelah transfer manual (owner)',
        '.daftarmuridbot KODE — cantumkan kode pada invoice pendaftar',
        '',
        'Komisi Rp10.000 hanya diperoleh dari pembayaran pendaftaran Rp40.000 yang disetujui owner. Jangan menjanjikan penghasilan pasti.',
        'Tracking URL iklan belum aktif dan akan dikembangkan pada fase affiliate automation.'
      ].join('\n'));
    }

    const member = service.getAffiliate(ctx.senderId);
    if (!member) {
      return ctx.reply([
        '*MURID BOT · AFFILIATE STATUS*',
        'Status: BELUM TERDAFTAR',
        'Daftar terlebih dahulu sebelum membagikan kode referral.',
        '',
        'Gunakan .affiliate daftar.'
      ].join('\n'), {
        quickReplies: [{ text: 'Daftar Affiliate', id: prefix + 'affiliate daftar' }]
      });
    }

    const summary = service.affiliateSummary(ctx.senderId);
    return ctx.reply([
      '*MURID BOT · AFFILIATE STATUS*',
      'Status: ACTIVE',
      'Kode: *' + member.code + '*',
      'Pendaftaran valid: ' + summary.qualifiedReferrals,
      'Komisi tercatat: ' + money(summary.earned),
      'Menunggu pencairan: ' + money(summary.pending),
      '',
      'Gunakan .affiliate income untuk rincian komisi.'
    ].join('\n'), {
      quickReplies: [
        { text: 'Ringkasan Pendapatan', id: prefix + 'affiliate income' },
        { text: 'Bagikan Kode', id: prefix + 'daftarmuridbot ' + member.code }
      ]
    });
  }
};
