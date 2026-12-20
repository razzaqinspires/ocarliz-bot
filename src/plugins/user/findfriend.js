export default {
  name: 'findfriend',
  aliases: ['cariteman', 'temanacak'],
  category: 'SOCIAL',
  usage: '[nama atau nomor]',
  description: 'Mencari profil anggota yang memberikan izin Find Friend dari indeks kontak semua grup dan chat pribadi.',
  capabilities: ['database-heavy'],
  complexity: 2,

  async execute(ctx) {
    const directory = ctx.app.contacts;
    if (!directory) return ctx.reply('Direktori kontak belum siap.');

    const query = String(ctx.query || ctx.args.join(' ') || '').trim();
    const exclude = {
      jid: ctx.senderId,
      pn: ctx.serialized.senderPn,
      lid: ctx.serialized.senderLid
    };
    const matches = directory.findDiscoverable(query, { exclude, limit: query ? 5 : 1 });
    if (!matches.length) {
      const stats = directory.stats();
      if (!stats.discoverable) {
        return ctx.reply([
          'Belum ada anggota yang mengaktifkan izin Find Friend.',
          'Indeks internal saat ini memuat ' + stats.total + ' kontak dari ' + stats.groupMembers + ' anggota grup dan ' + stats.privateContacts + ' chat pribadi.',
          '',
          'Untuk ikut ditemukan, gunakan .contact optin di chat pribadi dengan bot.'
        ].join('\n'));
      }
      return ctx.reply(query
        ? 'Tidak ditemukan profil yang cocok dengan "' + query + '". Hasil Find Friend hanya menampilkan kontak yang telah opt-in.'
        : 'Belum ada teman lain yang tersedia untuk ditampilkan.');
    }

    if (!query) {
      const selected = matches[0];
      return ctx.reply([
        '*TEMAN DITEMUKAN*',
        'Nama: ' + (selected.name || 'Kontak Ocarliz'),
        'WhatsApp: https://wa.me/' + selected.phone,
        'Sumber: ' + (selected.groups?.length ? selected.groups.length + ' grup' : 'chat pribadi'),
        '',
        'Profil ini tampil karena pemilik nomor telah mengaktifkan izin Find Friend.'
      ].join('\n'));
    }

    const lines = ['*HASIL FIND FRIEND*', 'Ditemukan ' + matches.length + ' profil yang cocok:', ''];
    for (const item of matches) {
      lines.push('• ' + (item.name || 'Kontak Ocarliz'));
      lines.push('  WhatsApp: https://wa.me/' + item.phone);
      lines.push('  Sumber: ' + (item.groups?.length ? item.groups.length + ' grup' : 'chat pribadi'));
    }
    lines.push('', 'Hasil hanya memuat profil yang pemiliknya telah opt-in.');
    return ctx.reply(lines.join('\n'));
  }
};
