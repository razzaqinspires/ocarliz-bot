import { PremiumService } from '../../services/premium-service.js';

function help() {
  return [
    '*OWNER · PREMIUM PAYMENT CONFIGURATION*',
    '.setpayment add DANA|nomor|nama',
    '.setpayment add OVO|nomor|nama',
    '.setpayment add GOPAY|nomor|nama',
    '.setpayment add SHOPEEPAY|nomor|nama',
    '.setpayment add BANK|nama bank|nomor rekening|nama pemilik',
    '.setpayment remove METODE',
    '.setpayment price NOMINAL_PER_HARI',
    '.setpayment fee PERSEN',
    '.setpayment discounts 30:5,90:12,180:20,365:30',
    '.setpayment list',
    '',
    'Diskon adalah persentase potongan harga berdasarkan minimum hari berlangganan. Harga dan rekening tersimpan di database, bukan di source code.'
  ].join('\n');
}

export default {
  name: 'setpayment',
  aliases: ['paymentconfig'],
  category: 'OWNER',
  ownerOnly: true,
  usage: '[add|remove|price|fee|discounts|list]',
  description: 'Konfigurasi rekening pembayaran dan harga membership premium.',
  capabilities: ['database-heavy'],
  complexity: 3,
  async execute(ctx) {
    if (!ctx.isOwner) return ctx.reply('Akses ditolak. Perintah ini khusus owner.');
    const [action = 'help', ...args] = ctx.args;
    const service = ctx.app.premium;
    try {
      if (action === 'list') {
        const settings = service.settings();
        return ctx.reply([
          '*PAYMENT CONFIGURATION*',
          'Harga dasar: ' + PremiumService.money(settings.dailyRate) + '/hari',
          'Biaya layanan: ' + settings.serviceFeePercent + '%',
          'Diskon: ' + settings.discounts.map(item => item.minDays + ' hari → ' + item.percent + '%').join(' | '),
          '',
          '*METODE PEMBAYARAN*',
          ...(settings.methods.length ? settings.methods.map(item =>
            item.code + ' · ' + (item.bankName || item.code) + ' · ' + item.accountNumber + ' · ' + item.accountName + (item.enabled ? ' · aktif' : ' · nonaktif')
          ) : ['Belum ada rekening pembayaran.'])
        ].join('\n'));
      }
      if (action === 'add') {
        const parts = args.join(' ').split('|').map(value => value.trim());
        const code = String(parts[0] || '').toUpperCase();
        let method;
        if (code === 'BANK') {
          if (parts.length < 4) return ctx.reply('Format: .setpayment add BANK|nama bank|nomor rekening|nama pemilik');
          method = { code, bankName: parts[1], accountNumber: parts[2], accountName: parts[3] };
        } else {
          if (!['DANA', 'OVO', 'GOPAY', 'SHOPEEPAY'].includes(code) || parts.length < 3) return ctx.reply('Format: .setpayment add DANA|nomor|nama (atau OVO/GOPAY/SHOPEEPAY).');
          method = { code, accountNumber: parts[1], accountName: parts[2] };
        }
        if (!/^[-+\d ]{6,32}$/.test(method.accountNumber)) return ctx.reply('Nomor rekening/akun tidak valid. Periksa kembali.');
        await service.addMethod(method);
        return ctx.reply('Metode ' + code + ' berhasil disimpan dan tersedia pada checkout premium.');
      }
      if (action === 'remove') {
        if (!args[0]) return ctx.reply('Gunakan .setpayment remove METODE');
        await service.removeMethod(args[0]);
        return ctx.reply('Metode pembayaran ' + args[0].toUpperCase() + ' telah dihapus.');
      }
      if (action === 'price') {
        const value = Number(args[0]);
        if (!Number.isSafeInteger(value) || value < 1 || value > 100000000) return ctx.reply('Harga per hari harus berupa angka bulat Rp1–Rp100.000.000.');
        await service.updateSettings({ dailyRate: value });
        return ctx.reply('Harga dasar premium diperbarui menjadi ' + PremiumService.money(value) + '/hari.');
      }
      if (action === 'fee') {
        const value = Number(args[0]);
        if (!Number.isFinite(value) || value < 0 || value > 10) return ctx.reply('Biaya layanan harus 0 sampai 10 persen.');
        await service.updateSettings({ serviceFeePercent: value });
        return ctx.reply('Biaya layanan diperbarui menjadi ' + value + '%.');
      }
      if (action === 'discounts') {
        const entries = String(args.join('')).split(',').map(item => item.split(':').map(Number));
        if (!entries.length || entries.some(([days, percent]) => !Number.isInteger(days) || days < 1 || days > 3650 || !Number.isFinite(percent) || percent < 0 || percent > 90)) {
          return ctx.reply('Format diskon tidak valid. Contoh: .setpayment discounts 30:5,90:12,180:20,365:30');
        }
        const discounts = [{ minDays: 1, percent: 0 }, ...entries.map(([minDays, percent]) => ({ minDays, percent }))];
        discounts.sort((a, b) => a.minDays - b.minDays);
        await service.updateSettings({ discounts });
        return ctx.reply('Skema diskon durasi berhasil diperbarui: ' + discounts.map(item => item.minDays + ' hari=' + item.percent + '%').join(', '));
      }
      return ctx.reply(help());
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'Premium payment configuration failed');
      return ctx.reply('Konfigurasi gagal: ' + error.message);
    }
  }
};
