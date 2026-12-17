const DURATIONS = {
  '1d': 24 * 60 * 60 * 1000,
  '3d': 3 * 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000
};

function formatRemaining(until) {
  if (!until) return 'Tidak dijeda';
  const days = Math.ceil((until - Date.now()) / 86400000);
  return days + ' hari lagi';
}

export default {
  name: 'levelnotify',
  aliases: ['notifikasilevel', 'levelnotification'],
  category: 'ACCESSIBILITY',
  usage: '[status|on|mute|1d|3d|7d|30d|forever]',
  description: 'Mengatur notifikasi canvas saat akun naik level. Preferensi disimpan secara pribadi per pengguna.',
  capabilities: ['database-heavy'],
  complexity: 1,
  async execute(ctx) {
    const action = String(ctx.args[0] || 'status').toLowerCase();
    const service = ctx.app.levelNotifications;
    let current = service.getPreference(ctx.senderId);
    if (!current.permanent && current.mutedUntil && current.mutedUntil <= Date.now()) {
      current = await service.setPreference(ctx.senderId, { enabled: true, mutedUntil: 0, permanent: false });
    }

    if (action === 'mute' || action === 'off') {
      return ctx.sock.sendMessage(ctx.chatId, {
        text: '*PENGATURAN NOTIFIKASI LEVEL*\nPilih berapa lama notifikasi kenaikan level dinonaktifkan. Pengaturan ini hanya berlaku untuk akun Anda.',
        footer: 'OCARLIZ BOT  •  ACCESSIBILITY SETTINGS',
        title: 'JEDA NOTIFIKASI LEVEL',
        buttonText: 'Pilih durasi',
        sections: [{
          title: 'Durasi penonaktifan',
          rows: [
            { title: '1 hari', rowId: '.levelnotify 1d', description: 'Aktif kembali otomatis setelah 24 jam' },
            { title: '3 hari', rowId: '.levelnotify 3d', description: 'Aktif kembali otomatis setelah 3 hari' },
            { title: '7 hari', rowId: '.levelnotify 7d', description: 'Aktif kembali otomatis setelah 7 hari' },
            { title: '30 hari', rowId: '.levelnotify 30d', description: 'Aktif kembali otomatis setelah 30 hari' },
            { title: 'Sampai saya nyalakan kembali', rowId: '.levelnotify forever', description: 'Tetap nonaktif sampai Anda mengaktifkannya lagi' },
            { title: 'Batalkan / tetap aktif', rowId: '.levelnotify on', description: 'Tidak mengubah pengaturan saat ini' }
          ]
        }]
      }, { quoted: ctx.message });
    }

    if (Object.hasOwn(DURATIONS, action)) {
      const mutedUntil = Date.now() + DURATIONS[action];
      await service.setPreference(ctx.senderId, { enabled: false, mutedUntil, permanent: false });
      return ctx.reply('Notifikasi kenaikan level dinonaktifkan selama ' + action.replace('d', ' hari') + '. Sistem akan mengaktifkannya kembali secara otomatis.', {
        quickReplies: [{ text: 'Aktifkan sekarang', id: '.levelnotify on' }, { text: 'Lihat status', id: '.levelnotify status' }]
      });
    }

    if (action === 'forever') {
      await service.setPreference(ctx.senderId, { enabled: false, mutedUntil: 0, permanent: true });
      return ctx.reply('Notifikasi kenaikan level dinonaktifkan sampai Anda menyalakannya kembali.', {
        quickReplies: [{ text: 'Aktifkan notifikasi', id: '.levelnotify on' }, { text: 'Lihat status', id: '.levelnotify status' }]
      });
    }

    if (action === 'on' || action === 'enable') {
      await service.setPreference(ctx.senderId, { enabled: true, mutedUntil: 0, permanent: false });
      return ctx.reply('Notifikasi canvas kenaikan level telah diaktifkan kembali.', {
        quickReplies: [{ text: 'Lihat status', id: '.levelnotify status' }, { text: 'Matikan sementara', id: '.levelnotify mute' }]
      });
    }

    if (action !== 'status') return ctx.reply('Gunakan .levelnotify status, .levelnotify on, atau .levelnotify mute.');

    const active = current.permanent ? false : current.mutedUntil > Date.now() ? false : current.enabled !== false;
    const state = active ? 'AKTIF' : current.permanent ? 'NONAKTIF PERMANEN' : 'DIJEDA';
    const detail = current.permanent ? 'Sampai Anda mengaktifkannya kembali.' : current.mutedUntil > Date.now() ? 'Aktif otomatis: ' + formatRemaining(current.mutedUntil) : 'Canvas akan dikirim ke percakapan terakhir Anda.';
    return ctx.reply('*LEVEL NOTIFICATION SETTINGS*\nStatus: ' + state + '\n' + detail + '\n\nPreferensi tersimpan pada database akun Anda.', {
      quickReplies: active
        ? [{ text: 'Matikan notifikasi', id: '.levelnotify mute' }]
        : [{ text: 'Aktifkan notifikasi', id: '.levelnotify on' }]
    });
  }
};
