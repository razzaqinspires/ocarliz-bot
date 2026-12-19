export default {
  name: 'aichat',
  aliases: ['aiglobal', 'aistatus'],
  category: 'OWNER',
  usage: '[status|on|off]',
  description: 'Mengaktifkan atau menghentikan percakapan AI otomatis secara global di DM dan grup.',
  ownerOnly: true,
  hidden: true,
  capabilities: ['database-heavy'],
  complexity: 1,

  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config');
    const settings = db.get('global', {});
    const action = String(ctx.args[0] || 'status').toLowerCase();
    const prefix = ctx.prefix || '.';
    const enabled = settings.aiChatEnabled !== false;

    if (action === 'status') {
      return ctx.reply([
        '*OCARLIZ GLOBAL AI CHAT*',
        'Status: *' + (enabled ? 'AKTIF' : 'NONAKTIF') + '*',
        'Cakupan: pesan pribadi dan grup.',
        'Mode OFF: pesan percakapan biasa, mention, dan reply ke bot tidak memicu AI.',
        'Perintah bot non-AI tetap dapat digunakan.',
        'Premium AI juga tidak memanggil model saat mode global OFF.'
      ].join('\n'), {
        quickReplies: [
          { text: 'Aktifkan AI', id: prefix + 'aichat on' },
          { text: 'Nonaktifkan AI', id: prefix + 'aichat off' }
        ],
        footer: 'OCARLIZ BOT · GLOBAL AI CONTROL'
      });
    }

    if (!['on', 'off'].includes(action)) {
      return ctx.reply('Gunakan ' + prefix + 'aichat status, ' + prefix + 'aichat on, atau ' + prefix + 'aichat off.');
    }

    const nextEnabled = action === 'on';
    settings.aiChatEnabled = nextEnabled;
    settings.aiChatUpdatedAt = Date.now();
    settings.aiChatUpdatedBy = ctx.senderId || 'owner';
    await db.set('global', settings);

    return ctx.reply([
      '*GLOBAL AI CHAT ' + (nextEnabled ? 'DIAKTIFKAN' : 'DINONAKTIFKAN') + '*',
      nextEnabled
        ? 'Ocarliz AI kembali merespons pesan biasa di DM dan pemicu AI di grup.'
        : 'Ocarliz AI berhenti merespons pesan biasa di DM maupun pemicu AI di grup.',
      nextEnabled
        ? 'Percakapan AI otomatis sudah dapat digunakan kembali.'
        : 'Command bot non-AI tetap aktif. Permintaan AI baru akan diabaikan tanpa balasan.',
      'Perubahan tersimpan secara persisten.'
    ].join('\n'), {
      quickReplies: [
        { text: 'Status AI', id: prefix + 'aichat status' },
        { text: nextEnabled ? 'Nonaktifkan AI' : 'Aktifkan AI', id: prefix + 'aichat ' + (nextEnabled ? 'off' : 'on') }
      ],
      footer: 'OCARLIZ BOT · GLOBAL AI CONTROL'
    });
  }
};
