import { isPnJid } from '../../utils/jid.js';

export default {
  name: 'contact',
  aliases: ['kontak'],
  category: 'USER',
  usage: '[optin|optout|status]',
  description: 'Mengatur izin agar nomor dapat ditemukan melalui fitur Find Friend.',
  capabilities: ['database-heavy'],
  complexity: 1,

  async execute(ctx) {
    const action = String(ctx.args[0] || 'status').toLowerCase();
    const identity = {
      id: ctx.senderId,
      participantPn: ctx.serialized.senderPn,
      phoneNumber: ctx.serialized.senderPn,
      lid: ctx.serialized.senderLid
    };
    const contacts = ctx.app.contacts;

    if (action === 'optin' || action === 'optout') {
      if (ctx.serialized.isGroup) {
        return ctx.reply('Pengaturan izin Find Friend hanya dapat dilakukan melalui chat pribadi dengan bot.');
      }
      const phoneJid = ctx.serialized.senderPn || (isPnJid(ctx.senderId) ? ctx.senderId : null);
      if (!phoneJid || !isPnJid(phoneJid)) {
        return ctx.reply('Nomor WhatsApp belum tersedia sebagai PN terverifikasi. Saya tidak akan menebak nomor dari LID.');
      }
      await contacts?.upsert({ ...identity, phoneNumber: phoneJid }, {
        name: ctx.senderName,
        source: 'private'
      });
      const enabled = action === 'optin';
      const updated = await contacts?.setDiscoverable({ ...identity, phoneNumber: phoneJid }, enabled, ctx.senderName);
      if (!updated) return ctx.reply('Kontak belum dapat disimpan. Coba lagi setelah identitas nomor terdeteksi.');
      return ctx.reply(
        enabled
          ? 'Izin Find Friend aktif. Nama dan nomor Anda dapat muncul pada pencarian teman. Gunakan .contact optout untuk mencabut izin.'
          : 'Izin Find Friend dicabut. Nomor Anda tidak lagi ditampilkan pada pencarian. Indeks internal tetap dipakai untuk menjaga sinkronisasi anggota grup dan tidak dibagikan melalui Find Friend.',
        { quickReplies: enabled
          ? [{ text: 'Cabut izin', id: '.contact optout' }]
          : [{ text: 'Aktifkan izin', id: '.contact optin' }]
        }
      );
    }

    const current = contacts?.get(identity);
    const discoverable = Boolean(current?.optIn);
    const stats = contacts?.stats?.() || { total: 0, discoverable: 0 };
    return ctx.reply(
      [
        '*STATUS DIREKTORI KONTAK*',
        'Indeks tersimpan: ' + stats.total,
        'Izin Find Friend aktif: ' + stats.discoverable,
        'Status Anda: ' + (discoverable ? 'OPT-IN aktif' : 'belum memberikan izin tampil'),
        '',
        'Gunakan .contact optin untuk mengizinkan nomor ditampilkan, atau .contact optout untuk mencabut izin.'
      ].join('\n'),
      { quickReplies: discoverable
        ? [{ text: 'Cabut izin', id: '.contact optout' }]
        : [{ text: 'Aktifkan izin', id: '.contact optin' }]
      }
    );
  }
};
