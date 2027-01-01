import { PremiumService } from '../../services/premium-service.js';

const METHODS = [
  { code: 'DANA', label: 'DANA' },
  { code: 'OVO', label: 'OVO' },
  { code: 'GOPAY', label: 'GoPay' },
  { code: 'SHOPEEPAY', label: 'ShopeePay' },
  { code: 'BANK', label: 'Transfer Bank' }
];
const SESSION_TTL_MS = 10 * 60 * 1000;

function sessionDb(ctx) {
  return ctx.app.databases.get('payment-setup-sessions');
}

function sessionKey(ctx) {
  return String(ctx.senderId);
}

function messageIdOf(result) {
  if (typeof result === 'string') return result;
  return result?.key?.id || result?.messageId || result?.id || null;
}

function mainRows(ctx) {
  const prefix = ctx.prefix || '.';
  return [
    { title: 'Tambah rekening', description: 'Tambahkan DANA, OVO, GoPay, ShopeePay, atau bank', id: prefix + 'setpayment add' },
    { title: 'Hapus rekening', description: 'Pilih metode pembayaran yang akan dihapus', id: prefix + 'setpayment remove' },
    { title: 'Harga per hari', description: 'Ubah harga dasar membership premium', id: prefix + 'setpayment price' },
    { title: 'Biaya layanan', description: 'Atur persentase biaya layanan', id: prefix + 'setpayment fee' },
    { title: 'Diskon durasi', description: 'Atur diskon berdasarkan lama berlangganan', id: prefix + 'setpayment discounts' },
    { title: 'Lihat konfigurasi', description: 'Periksa harga, biaya, diskon, dan rekening tersimpan', id: prefix + 'setpayment list' }
  ];
}

async function showHome(ctx, notice = '') {
  const settings = ctx.app.premium.settings();
  const methods = settings.methods || [];
  const summary = [
    '*OCARLIZ · PAYMENT CONTROL*',
    notice,
    '',
    '*KONFIGURASI SAAT INI*',
    'Harga dasar: ' + PremiumService.money(settings.dailyRate) + '/hari',
    'Biaya layanan: ' + settings.serviceFeePercent + '%',
    'Metode aktif: ' + methods.filter(item => item.enabled !== false).length,
    'Skema diskon: ' + Math.max(0, (settings.discounts || []).filter(item => item.minDays > 1).length) + ' tingkat',
    '',
    'Pilih tindakan melalui tombol di bawah. Data akan tersimpan ke database.'
  ].filter(Boolean).join('\n');

  return ctx.reply(summary, {
    nativeButtons: [{
      name: 'single_select',
      buttonParamsJson: JSON.stringify({
        title: 'Payment Control',
        sections: [{ title: 'Pengaturan pembayaran', highlight_label: 'OWNER PAYMENT CONTROL', rows: mainRows(ctx) }]
      })
    }],
    footer: 'OCARLIZ BOT  •  OWNER PAYMENT SETTINGS'
  });
}

async function askForReply(ctx, state, prompt) {
  const cancelCommand = (ctx.prefix || '.') + 'setpayment cancel';
  const replyPrompt = prompt + '\n\nBalas pesan ini dengan jawaban Anda. Untuk membatalkan, tekan tombol “Batalkan proses” atau kirim ' + cancelCommand + '.';
  const sent = await ctx.reply(replyPrompt, {
    quickReplies: [{ text: 'Batalkan proses', id: (ctx.prefix || '.') + 'setpayment cancel' }],
    footer: 'OCARLIZ BOT  •  INPUT OWNER'
  });
  await sessionDb(ctx).set(sessionKey(ctx), {
    ...state,
    chatId: ctx.chatId,
    senderId: ctx.senderId,
    promptMessageId: messageIdOf(sent),
    promptText: replyPrompt,
    expiresAt: Date.now() + SESSION_TTL_MS,
    updatedAt: Date.now()
  });
  return sent;
}

function paymentMethodRows(ctx) {
  const prefix = ctx.prefix || '.';
  return METHODS.map(method => ({
    title: method.label,
    description: method.code === 'BANK' ? 'Rekening bank / virtual account' : 'Dompet digital ' + method.label,
    id: prefix + 'setpayment addmethod ' + method.code
  }));
}

function removeMethodRows(ctx) {
  const prefix = ctx.prefix || '.';
  return (ctx.app.premium.settings().methods || []).map(method => ({
    title: method.code === 'BANK' ? 'BANK · ' + (method.bankName || 'Rekening') : method.code,
    description: '••••' + String(method.accountNumber || '').replace(/\D/g, '').slice(-4) + ' · ' + (method.accountName || 'Pemilik rekening'),
    id: prefix + 'setpayment remove-method ' + method.code
  }));
}

function parseDiscounts(input) {
  const entries = String(input || '').split(',').map(item => {
    const parts = item.trim().split(':');
    return parts.length === 2 ? [Number(parts[0]), Number(parts[1])] : [NaN, NaN];
  });
  if (!entries.length || entries.some(([days, percent]) =>
    !Number.isInteger(days) || days < 2 || days > 3650 ||
    !Number.isFinite(percent) || percent < 0 || percent > 90
  )) throw new Error('Format tidak valid. Contoh: 30:5,90:12,180:20,365:30.');
  const days = entries.map(([minDays]) => minDays);
  if (new Set(days).size !== days.length) throw new Error('Jumlah hari tidak boleh berulang.');
  return [
    { minDays: 1, percent: 0 },
    ...entries.map(([minDays, percent]) => ({ minDays, percent }))
  ].sort((a, b) => a.minDays - b.minDays);
}

function validateAccountNumber(value) {
  const clean = String(value || '').trim();
  if (!/^[-+\d ]{6,32}$/.test(clean)) throw new Error('Nomor akun/rekening tidak valid. Balas dengan nomor yang terdiri dari 6–32 karakter angka, spasi, +, atau -.');
  return clean;
}

export default {
  name: 'setpayment',
  aliases: ['paymentconfig'],
  category: 'OWNER',
  ownerOnly: true,
  usage: '[panel interaktif]',
  description: 'Panel tombol untuk mengelola rekening pembayaran, harga premium, biaya layanan, dan diskon.',
  capabilities: ['database-heavy'],
  complexity: 3,

  async execute(ctx) {
    if (!ctx.isOwner) return ctx.reply('Akses ditolak. Panel pembayaran hanya dapat digunakan owner.');
    if (ctx.serialized?.isGroup) return ctx.reply('Demi keamanan nomor rekening, buka chat pribadi dengan bot lalu gunakan .setpayment.');

    const [rawAction = 'home', ...args] = ctx.args;
    const action = String(rawAction).toLowerCase();
    const service = ctx.app.premium;
    const sessions = sessionDb(ctx);
    const key = sessionKey(ctx);
    const prefix = ctx.prefix || '.';

    try {
      if (action === 'cancel') {
        await sessions.delete(key);
        return showHome(ctx, 'Proses input dibatalkan.');
      }

      if (action === 'home' || action === 'help') return showHome(ctx);

      if (action === 'add' && args.length) {
        const parts = args.join(' ').split('|').map(value => value.trim());
        const code = String(parts[0] || '').toUpperCase();
        const method = code === 'BANK'
          ? { code, bankName: parts[1], accountNumber: parts[2], accountName: parts[3] }
          : { code, accountNumber: parts[1], accountName: parts[2] };
        if (code === 'BANK' && parts.length < 4) return ctx.reply('Data bank belum lengkap.');
        if (code !== 'BANK' && (!METHODS.some(item => item.code === code) || parts.length < 3)) return ctx.reply('Data metode pembayaran belum lengkap.');
        method.accountNumber = validateAccountNumber(method.accountNumber);
        if (!method.accountName || method.accountName.length < 2 || method.accountName.length > 60) return ctx.reply('Nama pemilik akun tidak valid.');
        await service.addMethod(method);
        return showHome(ctx, 'Metode ' + code + ' berhasil disimpan.');
      }

      if (action === 'add') {
        return ctx.reply('*TAMBAH METODE PEMBAYARAN*\nPilih metode yang ingin ditambahkan.', {
          nativeButtons: [{
            name: 'single_select',
            buttonParamsJson: JSON.stringify({
              title: 'Pilih metode',
              sections: [{ title: 'Metode tersedia', highlight_label: 'ADD PAYMENT METHOD', rows: paymentMethodRows(ctx) }]
            })
          }],
          quickReplies: [{ text: 'Kembali', id: prefix + 'setpayment' }],
          footer: 'OCARLIZ BOT  •  ADD PAYMENT METHOD'
        });
      }

      if (action === 'addmethod') {
        const code = String(args[0] || '').toUpperCase();
        if (!METHODS.some(item => item.code === code)) return showHome(ctx, 'Metode pembayaran tidak dikenali.');
        const state = { kind: 'add-method', code };
        if (code === 'BANK') {
          return askForReply(ctx, { ...state, step: 'bankName' }, 'Masukkan nama bank (contoh: BCA, BRI, Mandiri).');
        }
        return askForReply(ctx, { ...state, step: 'accountNumber' }, 'Masukkan nomor akun ' + code + '.');
      }

      if (action === 'remove') {
        const rows = removeMethodRows(ctx);
        if (!rows.length) return showHome(ctx, 'Belum ada rekening pembayaran yang tersimpan.');
        return ctx.reply('*HAPUS METODE PEMBAYARAN*\nPilih rekening yang akan dihapus.', {
          nativeButtons: [{
            name: 'single_select',
            buttonParamsJson: JSON.stringify({
              title: 'Pilih rekening',
              sections: [{ title: 'Rekening tersimpan', highlight_label: 'SAVED ACCOUNTS · REMOVE', rows }]
            })
          }],
          quickReplies: [{ text: 'Kembali', id: prefix + 'setpayment' }],
          footer: 'OCARLIZ BOT  •  REMOVE PAYMENT METHOD'
        });
      }

      if (action === 'remove-method') {
        const code = String(args[0] || '').toUpperCase();
        if (!(service.settings().methods || []).some(item => item.code === code)) {
          return showHome(ctx, 'Metode ' + code + ' tidak ditemukan atau sudah dihapus.');
        }
        await service.removeMethod(code);
        return showHome(ctx, 'Metode pembayaran ' + code + ' berhasil dihapus.');
      }

      if (action === 'price') {
        const direct = args[0];
        if (direct !== undefined) {
          const value = Number(direct);
          if (!Number.isSafeInteger(value) || value < 1 || value > 100000000) return ctx.reply('Harga per hari harus angka bulat Rp1–Rp100.000.000.');
          await service.updateSettings({ dailyRate: value });
          return showHome(ctx, 'Harga dasar diperbarui menjadi ' + PremiumService.money(value) + '/hari.');
        }
        return askForReply(ctx, { kind: 'setting', step: 'price' }, 'Masukkan harga premium per hari dalam rupiah (angka saja). Contoh: 1500.');
      }

      if (action === 'fee') {
        const direct = args[0];
        if (direct !== undefined) {
          const value = Number(direct);
          if (!Number.isFinite(value) || value < 0 || value > 10) return ctx.reply('Biaya layanan harus 0 sampai 10 persen.');
          await service.updateSettings({ serviceFeePercent: value });
          return showHome(ctx, 'Biaya layanan diperbarui menjadi ' + value + '%.');
        }
        return askForReply(ctx, { kind: 'setting', step: 'fee' }, 'Masukkan biaya layanan dalam persen (0–10). Contoh: 2.5. Gunakan 0 untuk menonaktifkannya.');
      }

      if (action === 'discounts') {
        const direct = args.join('');
        if (direct) {
          const discounts = parseDiscounts(direct);
          await service.updateSettings({ discounts });
          return showHome(ctx, 'Skema diskon berhasil diperbarui.');
        }
        const current = service.settings().discounts
          .filter(item => item.minDays > 1)
          .map(item => item.minDays + ':' + item.percent)
          .join(',');
        return askForReply(ctx, { kind: 'setting', step: 'discounts' },
          'Masukkan skema diskon hari:persen, pisahkan dengan koma.\nContoh: 30:5,90:12,180:20,365:30\nKonfigurasi saat ini: ' + (current || 'belum ada diskon tambahan.'));
      }

      if (action === 'list') {
        const settings = service.settings();
        return ctx.reply([
          '*OCARLIZ · PAYMENT CONFIGURATION*',
          'Harga dasar: ' + PremiumService.money(settings.dailyRate) + '/hari',
          'Biaya layanan: ' + settings.serviceFeePercent + '%',
          'Diskon: ' + settings.discounts.map(item => item.minDays + ' hari → ' + item.percent + '%').join(' | '),
          '',
          '*METODE PEMBAYARAN*',
          ...(settings.methods.length ? settings.methods.map(item =>
            item.code + ' · ' + (item.bankName || item.code) + ' · ' + item.accountNumber + ' · ' + item.accountName + (item.enabled ? ' · aktif' : ' · nonaktif')
          ) : ['Belum ada rekening pembayaran.'])
        ].join('\n'), {
          nativeButtons: [{
            name: 'single_select',
            buttonParamsJson: JSON.stringify({
              title: 'Kelola pembayaran',
              sections: [{ title: 'Tindakan', highlight_label: 'PAYMENT SETTINGS · ACTIONS', rows: mainRows(ctx) }]
            })
          }],
          footer: 'OCARLIZ BOT  •  OWNER PAYMENT CONFIGURATION'
        });
      }

      return showHome(ctx, 'Pilih pengaturan melalui tombol. Gunakan tombol batal saat mengisi data untuk menghentikan proses.');
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'Premium payment configuration failed');
      return ctx.reply('Konfigurasi tidak dapat diproses: ' + error.message, {
        quickReplies: [{ text: 'Kembali ke Payment Control', id: prefix + 'setpayment' }]
      });
    }
  },

  async handlePendingReply(ctx, state, rawValue) {
    const sessions = sessionDb(ctx);
    const key = sessionKey(ctx);
    const value = String(rawValue || '').trim();
    if (!value) return askForReply(ctx, state, 'Jawaban tidak boleh kosong. Silakan balas kembali pesan ini.');

    if (!state || state.expiresAt <= Date.now()) {
      await sessions.delete(key);
      return showHome(ctx, 'Sesi input sudah kedaluwarsa. Silakan mulai kembali.');
    }

    try {
      if (state.kind === 'add-method') {
        if (state.step === 'bankName') {
          if (value.length < 2 || value.length > 50 || /[|\n\r]/.test(value)) throw new Error('Nama bank harus 2–50 karakter.');
          return askForReply(ctx, { ...state, bankName: value, step: 'accountNumber' }, 'Masukkan nomor rekening ' + value + '.');
        }

        if (state.step === 'accountNumber') {
          const accountNumber = validateAccountNumber(value);
          return askForReply(ctx, { ...state, accountNumber, step: 'accountName' }, 'Masukkan nama pemilik rekening/akun.');
        }

        if (state.step === 'accountName') {
          if (value.length < 2 || value.length > 60 || /[|\n\r]/.test(value)) throw new Error('Nama pemilik harus 2–60 karakter.');
          const method = {
            code: state.code,
            ...(state.code === 'BANK' ? { bankName: state.bankName } : {}),
            accountNumber: state.accountNumber,
            accountName: value
          };
          await ctx.app.premium.addMethod(method);
          await sessions.delete(key);
          return showHome(ctx, 'Metode ' + state.code + ' berhasil disimpan.');
        }
      }

      if (state.kind === 'setting' && state.step === 'price') {
        if (!/^\d+$/.test(value)) throw new Error('Masukkan angka bulat tanpa titik atau simbol mata uang.');
        const amount = Number(value);
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000000) throw new Error('Harga harus Rp1 sampai Rp100.000.000 per hari.');
        await ctx.app.premium.updateSettings({ dailyRate: amount });
        await sessions.delete(key);
        return showHome(ctx, 'Harga premium diperbarui menjadi ' + PremiumService.money(amount) + '/hari.');
      }

      if (state.kind === 'setting' && state.step === 'fee') {
        if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) throw new Error('Masukkan persentase antara 0 sampai 10. Contoh: 2.5.');
        const percent = Number(value.replace(',', '.'));
        if (!Number.isFinite(percent) || percent < 0 || percent > 10) throw new Error('Biaya layanan harus 0 sampai 10 persen.');
        await ctx.app.premium.updateSettings({ serviceFeePercent: percent });
        await sessions.delete(key);
        return showHome(ctx, 'Biaya layanan diperbarui menjadi ' + percent + '%.');
      }

      if (state.kind === 'setting' && state.step === 'discounts') {
        const discounts = parseDiscounts(value);
        await ctx.app.premium.updateSettings({ discounts });
        await sessions.delete(key);
        return showHome(ctx, 'Skema diskon durasi berhasil diperbarui.');
      }

      throw new Error('Sesi input tidak dikenali. Silakan buka panel pembayaran kembali.');
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'Payment setup reply validation failed');
      return askForReply(ctx, state, error.message + '\n\nSilakan kirim jawaban yang valid.');
    }
  }
};
