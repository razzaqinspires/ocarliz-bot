import { MenfessService } from '../../services/menfess-service.js';

function menuButton() {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Menfess · Private Actions',
      sections: [{
        title: '01 · ANONYMOUS MESSAGING',
        highlight_label: 'PRIVATE · SESSION BASED',
        rows: [
          { header: 'SEND · NEW CONFESSION', title: 'Kirim Menfess', description: 'Kirim pesan anonim ke nomor WhatsApp tujuan.', id: '.menfess send <nomor> <pesan>' },
          { header: 'INBOX · ACTIVE SESSIONS', title: 'Inbox Menfess', description: 'Lihat ID sesi, status, dan jumlah pesan tanpa membuka identitas peserta.', id: '.menfess inbox' },
          { header: 'GUIDE · HOW TO REPLY', title: 'Panduan & Privasi', description: 'Pelajari cara membalas, menutup, dan menjaga privasi sesi.', id: '.menfess help' },
          { header: 'PRIVACY · OPT OUT', title: 'Nonaktifkan Menfess', description: 'Tolak penerimaan pesan anonim baru.', id: '.menfess optout' }
        ]
      }]
    })
  }];
}

function messageCard({ id, text, label, replyHint }) {
  return [
    '*OCARLIZ MENFESS*',
    label,
    'Session: ' + id,
    '',
    text,
    '',
    'Balas: .menfess reply ' + id + ' <pesan>',
    'Tutup: .menfess close ' + id,
    '',
    replyHint,
    'OCARLIZ BOT · ANONYMOUS MESSAGING'
  ].join('\n');
}

export default {
  name: 'menfess',
  aliases: ['confess'],
  category: 'SOCIAL',
  usage: 'send <nomor> <pesan> · reply <ID> <pesan> · inbox · close <ID>',
  description: 'Kirim dan balas pesan anonim melalui sesi DM pribadi yang memiliki batas waktu.',
  capabilities: ['database-heavy', 'network', 'render'],
  complexity: 3,
  cooldown: 8,
  freeEnergy: true,
  async execute(ctx) {
    if (ctx.serialized?.isGroup || !ctx.serialized?.isPrivate) {
      return ctx.reply('Menfess hanya dapat digunakan melalui chat pribadi dengan OCARLIZ BOT. Isi pesan tidak akan dikirim dari grup.');
    }

    const service = ctx.app.menfess;
    const action = String(ctx.args[0] || 'help').toLowerCase();
    const actor = ctx.serialized?.senderPn || ctx.senderId;

    if (action === 'help' || action === 'home') {
      let image = null;
      try {
        image = await ctx.app.featureCanvas.menfessCard({
          title: 'ANONYMOUS MESSAGING',
          subtitle: 'Private DM sessions · No message-body history stored'
        });
      } catch (error) {
        ctx.app.logger.warn({ err: error }, 'Menfess card rendering failed');
      }
      return ctx.reply([
        '*OCARLIZ MENFESS · CONFESS*',
        'Kirim pesan anonim kepada pengguna WhatsApp melalui DM terpisah.',
        '',
        'Kirim: .menfess send <nomor> <pesan>',
        'Balas: .menfess reply <ID> <pesan>',
        'Inbox: .menfess inbox',
        'Tutup: .menfess close <ID>',
        'Privasi: .menfess optout atau .menfess optin',
        '',
        'Sesi berlaku 7 hari, maksimal 5 sesi baru per 24 jam dan 30 pesan per sesi.',
        'Nomor pengirim tidak ditampilkan dalam isi pesan. Bot tetap memproses metadata rute pengiriman.',
        'Penerima dapat menonaktifkan Menfess kapan saja dengan .menfess optout.',
        'Isi pesan tidak disimpan ke database atau log aplikasi.'
      ].join('\n'), {
        ...(image ? { image } : {}),
        nativeButtons: menuButton(),
        quickReplies: [{ text: 'Buka Inbox', id: '.menfess inbox' }],
        footer: 'OCARLIZ BOT · PRIVATE CONFESSION SERVICE'
      });
    }

    if (action === 'send') {
      const target = ctx.args[1];
      const body = ctx.args.slice(2).join(' ').trim();
      if (!target || !body) return ctx.reply('Format: .menfess send <nomor> <pesan>. Contoh: .menfess send 62812xxxxxxx Halo, aku ingin menyampaikan sesuatu.');
      if (body.length > 1500) return ctx.reply('Pesan Menfess maksimal 1.500 karakter.');

      let session;
      try {
        session = await service.createSession(actor, target);
      } catch (error) {
        return ctx.reply(error.message);
      }

      const forwarded = messageCard({
        id: session.id,
        text: body,
        label: 'Pesan anonim untuk Anda.',
        replyHint: 'Identitas pengirim tidak ditampilkan kepada penerima.'
      });
      try {
        await ctx.sock.sendMessage(session.recipientId, { text: forwarded });
      } catch (error) {
        ctx.app.logger.warn({ sessionId: session.id, code: 'MENFESS_INITIAL_DELIVERY_UNCERTAIN' }, 'Menfess initial delivery outcome is uncertain');
        return ctx.reply('Status pengiriman belum dapat dipastikan. Jangan kirim ulang dahulu karena pesan mungkin sudah diterima. Session ID: *' + session.id + '*. Periksa dengan penerima; sesi tetap tersedia selama masa berlakunya.');
      }
      let tracking = 'Delivery tercatat.';
      try { await service.recordDelivery(session.id, actor); }
      catch (error) {
        tracking = 'Pesan sudah terkirim, tetapi pembaruan hitungan sesi tertunda. Simpan ID sesi ini.';
        ctx.app.logger.warn({ sessionId: session.id, code: 'MENFESS_DELIVERY_TRACKING_DEFERRED' }, 'Menfess session tracking deferred after successful delivery');
      }
      ctx.app.logger.info({ sessionId: session.id, code: 'MENFESS_INITIAL_DELIVERY_SENT' }, 'Menfess message delivered');
      return ctx.reply('Menfess berhasil dikirim. Session ID: *' + session.id + '*. ' + tracking + ' Gunakan ID tersebut untuk melanjutkan percakapan.', {
        quickReplies: [
          { text: 'Inbox Menfess', id: '.menfess inbox' },
          { text: 'Kirim lagi', id: '.menfess' }
        ],
        footer: 'OCARLIZ BOT · MESSAGE DELIVERED'
      });
    }

    if (action === 'reply') {
      const id = String(ctx.args[1] || '').toUpperCase();
      const body = ctx.args.slice(2).join(' ').trim();
      if (!id || !body) return ctx.reply('Format: .menfess reply <ID> <pesan>.');
      if (body.length > 1500) return ctx.reply('Balasan Menfess maksimal 1.500 karakter.');

      const session = service.getSession(id);
      if (!session || session.status !== 'active' || Number(session.expiresAt) <= Date.now()) {
        return ctx.reply('Sesi Menfess tidak ditemukan atau sudah kedaluwarsa.');
      }
      const isSender = session.senderId === actor;
      const isRecipient = session.recipientId === actor;
      if (!isSender && !isRecipient) return ctx.reply('Sesi ini bukan milik akun Anda.');
      const destination = isSender ? session.recipientId : session.senderId;
      try {
        await ctx.sock.sendMessage(destination, {
          text: messageCard({
            id: session.id,
            text: body,
            label: isSender ? 'Pesan lanjutan anonim.' : 'Balasan dari penerima.',
            replyHint: 'Gunakan ID sesi yang sama untuk membalas.'
          })
        });
      } catch (error) {
        ctx.app.logger.warn({ sessionId: id, code: 'MENFESS_REPLY_DELIVERY_FAILED' }, 'Menfess reply delivery failed');
        return ctx.reply('Status pengiriman balasan belum dapat dipastikan. Jangan kirim ulang otomatis karena pesan mungkin sudah diterima. Sesi tetap aktif selama belum kedaluwarsa.');
      }
      try { await service.recordDelivery(id, actor); }
      catch (error) {
        ctx.app.logger.warn({ sessionId: id, code: 'MENFESS_REPLY_TRACKING_DEFERRED' }, 'Menfess reply tracking deferred after successful delivery');
      }
      ctx.app.logger.info({ sessionId: id, code: 'MENFESS_REPLY_DELIVERED' }, 'Menfess reply delivered');
      return ctx.reply('Balasan untuk sesi *' + id + '* berhasil dikirim secara pribadi.', {
        quickReplies: [{ text: 'Inbox Menfess', id: '.menfess inbox' }],
        footer: 'OCARLIZ BOT · PRIVATE REPLY SENT'
      });
    }


    if (action === 'optout' || action === 'optin') {
      try {
        const preferences = await service.setOptOut(actor, action === 'optout');
        return ctx.reply(preferences.optOut
          ? 'Menfess dinonaktifkan. Pengguna lain tidak dapat membuat sesi pengiriman baru kepada akun ini. Sesi lama tetap mengikuti masa berlakunya.'
          : 'Menfess diaktifkan kembali. Akun ini dapat menerima sesi baru sesuai batas layanan.', {
            quickReplies: [{ text: 'Inbox Menfess', id: '.menfess inbox' }],
            footer: 'OCARLIZ BOT · MENFESS PRIVACY SETTINGS'
          });
      } catch (error) { return ctx.reply(error.message); }
    }

    if (action === 'inbox') {
      await service.pruneExpired();
      const entries = service.listForUser(actor, 10);
      const rows = entries.map(item => ({
        header: item.role === 'sender' ? 'ROLE · SENDER' : 'ROLE · RECIPIENT',
        title: item.id + ' · ' + item.status.toUpperCase(),
        description: item.messageCount + ' pesan · ' + (item.status === 'active' ? 'berakhir ' + new Date(item.expiresAt).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }) : 'sesi tidak aktif'),
        id: '.menfess show ' + item.id
      }));
      if (!rows.length) {
        return ctx.reply('Inbox Menfess kosong. Gunakan .menfess send <nomor> <pesan> untuk memulai sesi.', {
          quickReplies: [{ text: 'Kirim Menfess', id: '.menfess' }],
          footer: 'OCARLIZ BOT · PRIVATE INBOX'
        });
      }
      return ctx.reply([
        '*MENFESS · PRIVATE INBOX*',
        'Sesi ditampilkan tanpa nomor atau nama peserta lain.',
        '',
        ...entries.map(item => item.id + ' · ' + item.status.toUpperCase() + ' · ' + item.messageCount + ' pesan'),
        '',
        'Pilih sesi pada tombol daftar untuk melihat panduan tindakan.'
      ].join('\n'), {
        nativeButtons: [{
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: 'Pilih Sesi Menfess',
            sections: [{
              title: '01 · PRIVATE SESSIONS',
              highlight_label: 'YOUR SESSIONS',
              rows
            }]
          })
        }],
        footer: 'OCARLIZ BOT · SESSION DIRECTORY'
      });
    }

    if (action === 'show') {
      const id = String(ctx.args[1] || '').toUpperCase();
      const session = service.getSession(id);
      if (!session || ![session.senderId, session.recipientId].includes(actor)) return ctx.reply('Sesi tidak ditemukan untuk akun Anda.');
      const role = session.senderId === actor ? 'PENGIRIM' : 'PENERIMA';
      return ctx.reply([
        '*MENFESS · SESSION DETAIL*',
        'ID: ' + session.id,
        'Peran Anda: ' + role,
        'Status: ' + session.status.toUpperCase(),
        'Jumlah pesan: ' + Number(session.messageCount || 0),
        'Batas waktu: ' + new Date(session.expiresAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        '',
        'Balas dengan .menfess reply ' + session.id + ' <pesan>',
        'Tutup dengan .menfess close ' + session.id
      ].join('\n'), {
        quickReplies: session.status === 'active'
          ? [{ text: 'Balas', id: '.menfess reply ' + session.id }, { text: 'Tutup sesi', id: '.menfess close ' + session.id }]
          : [{ text: 'Inbox', id: '.menfess inbox' }],
        footer: 'OCARLIZ BOT · SESSION DETAIL'
      });
    }

    if (action === 'close') {
      const id = String(ctx.args[1] || '').toUpperCase();
      try {
        const session = await service.closeSession(id, actor);
        return ctx.reply('Sesi *' + session.id + '* berhasil ditutup. Pesan baru tidak dapat dikirim melalui sesi ini.', {
          quickReplies: [{ text: 'Inbox Menfess', id: '.menfess inbox' }],
          footer: 'OCARLIZ BOT · SESSION CLOSED'
        });
      } catch (error) {
        return ctx.reply(error.message);
      }
    }

    return ctx.reply([
      '*MENFESS · COMMAND GUIDE*',
      'Kirim: .menfess send <nomor> <pesan>',
      'Balas: .menfess reply <ID> <pesan>',
      'Inbox: .menfess inbox',
      'Tutup: .menfess close <ID>'
    ].join('\n'), { nativeButtons: menuButton(), footer: 'OCARLIZ BOT · MENFESS GUIDE' });
  }
};
