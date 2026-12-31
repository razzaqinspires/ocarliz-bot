export default {
  name: 'mode',
  aliases: ['accessmode', 'botmode'],
  category: 'OWNER',
  usage: '[status|self|public|ebot on|off]',
  description: 'Mengatur akses bot: self, public, dan izin ebot.',
  ownerOnly: true,
  hidden: true,
  capabilities: ['database-heavy'],
  complexity: 1,

  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config');
    const current = db.get('access-mode', { mode: 'self', ebotEnabled: true });
    const action = String(ctx.args[0] || 'status').toLowerCase();
    const value = String(ctx.args[1] || '').toLowerCase();
    const prefix = ctx.prefix || '.';

    const status = state => {
      const mode = state.mode === 'public' ? 'PUBLIC' : 'SELF';
      const ebot = state.mode === 'public'
        ? 'NONAKTIF (diblokir oleh mode public)'
        : state.ebotEnabled === false ? 'NONAKTIF (onboarding publik tetap tersedia)' : 'AKTIF';
      const access = state.mode === 'public'
        ? 'Owner dan semua pengguna; ebot diblokir.'
        : state.ebotEnabled === false ? 'Owner dan command onboarding publik (.menu, .help, .muridbot, .daftarmuridbot, .affiliate).' : 'Owner, ebot, dan command onboarding publik (.menu, .help, .muridbot, .daftarmuridbot, .affiliate).';
      return [
        '*OCARLIZ ACCESS MODE*',
        'Mode: *' + mode + '*',
        'Akses ebot: *' + ebot + '*',
        'Akses pengguna: ' + access
      ].join('\n');
    };

    if (action === 'status') {
      return ctx.reply(status(current), {
        quickReplies: [
          { text: 'Mode SELF', id: prefix + 'mode self' },
          { text: 'Mode PUBLIC', id: prefix + 'mode public' }
        ]
      });
    }

    if (action === 'self') {
      const next = { ...current, mode: 'self', updatedAt: Date.now() };
      await db.set('access-mode', next);
      return ctx.reply('Mode SELF diaktifkan. ' + (next.ebotEnabled === false
        ? 'Akses umum tetap dibatasi; command onboarding publik (.menu, .help, .muridbot, .daftarmuridbot, .affiliate) tetap tersedia. Aktifkan ebot dengan ' + prefix + 'mode ebot on.'
        : 'Owner, ebot, dan command onboarding publik dapat mengakses bot.'), {
        quickReplies: next.ebotEnabled === false
          ? [{ text: 'Aktifkan ebot', id: prefix + 'mode ebot on' }, { text: 'Status mode', id: prefix + 'mode status' }]
          : [{ text: 'Matikan ebot', id: prefix + 'mode ebot off' }, { text: 'Status mode', id: prefix + 'mode status' }]
      });
    }

    if (action === 'public') {
      const next = { ...current, mode: 'public', ebotEnabled: false, updatedAt: Date.now() };
      await db.set('access-mode', next);
      return ctx.reply('Mode PUBLIC diaktifkan. Owner dan semua pengguna dapat menggunakan command sesuai izin command. Ebot dinonaktifkan secara mutlak.', {
        quickReplies: [
          { text: 'Mode SELF', id: prefix + 'mode self' },
          { text: 'Status mode', id: prefix + 'mode status' }
        ]
      });
    }

    if (action === 'ebot') {
      if (!['on', 'off'].includes(value)) {
        return ctx.reply('Gunakan ' + prefix + 'mode ebot on atau ' + prefix + 'mode ebot off.');
      }
      if (current.mode === 'public' && value === 'on') {
        return ctx.reply('Ebot tidak dapat diaktifkan dalam mode PUBLIC. Ganti ke SELF terlebih dahulu.');
      }
      const next = { ...current, ebotEnabled: value === 'on', updatedAt: Date.now() };
      await db.set('access-mode', next);
      return ctx.reply(value === 'on'
        ? 'Akses ebot diaktifkan. Dalam mode SELF, owner dan ebot dapat menggunakan command.'
        : 'Akses ebot dimatikan. Dalam mode SELF, command umum dibatasi untuk owner; command onboarding publik tetap tersedia.', {
        quickReplies: [
          { text: value === 'on' ? 'Matikan ebot' : 'Aktifkan ebot', id: prefix + 'mode ebot ' + (value === 'on' ? 'off' : 'on') },
          { text: 'Status mode', id: prefix + 'mode status' }
        ]
      });
    }

    return ctx.reply('Penggunaan: ' + prefix + 'mode status | self | public | ebot on | ebot off', {
      quickReplies: [
        { text: 'Mode SELF', id: prefix + 'mode self' },
        { text: 'Mode PUBLIC', id: prefix + 'mode public' }
      ]
    });
  }
};
