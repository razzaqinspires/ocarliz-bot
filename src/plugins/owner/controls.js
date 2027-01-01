export default {
  name: 'controls', aliases: ['ownercontrols'], category: 'OWNER',
  usage: '[status|reply status|reply quoted|false|freply|reply-template <teks>|energy on/off|cooldown on/off|antispam on/off|antistypo on/off|limit status]',
  description: 'Panel kontrol aksesibilitas dan middleware owner.', ownerOnly: true,
  capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config'), cfg = db.get('global', {});
    const action = String(ctx.args[0] || 'status').toLowerCase(), value = String(ctx.args[1] || '').toLowerCase();
    const flags = ['energy', 'cooldown', 'antiSpam', 'antiTypo'];
    const replyMode = ['quoted', 'false', 'freply'].includes(String(cfg.replyMode || '').toLowerCase()) ? String(cfg.replyMode).toLowerCase() : 'quoted';
    const labels = { energy: 'Energy', cooldown: 'Cooldown', antiSpam: 'Anti-spam global', antiTypo: 'Anti-typo' };
    if (action === 'status') {
      const lines = ['*OWNER CONTROL CENTER*'];
      for (const key of flags) lines.push(labels[key] + ': *' + (cfg[key] === false ? 'OFF' : 'ON') + '*');
      lines.push('Global AI Chat: *' + (cfg.aiChatEnabled === false ? 'OFF' : 'ON') + '*');
      lines.push('Default reply mode: *' + replyMode.toUpperCase() + '*');
      lines.push('Freply template: ' + String(cfg.freplyTemplate || 'OCARLIZ BOT · CUSTOM REPLY').slice(0, 80));
      lines.push('Atur dengan .controls reply quoted|false|freply atau .controls reply-template <teks>.');
      lines.push('Ubah dengan .aichat on/off.');
      lines.push('Limit: *BELUM AKTIF* (belum ada command yang mengonsumsi kuota).');
      lines.push('Anti-spam grup: .antispam on/off. Anti-badword: .badword. Anti-link: .antilink.');
      return ctx.reply(lines.join('\\n'));
    }
    if (action === 'limit') return ctx.reply('Limit belum memiliki consumer/enforcement di command mana pun; status kuota tidak dapat diaktifkan secara fungsional.');
    if (action === 'reply') {
      const mode = String(ctx.args[1] || '').toLowerCase();
      const replyOptions = {
        nativeButtons: [{
          name: 'single_select',
          buttonParamsJson: JSON.stringify({
            title: 'Reply Mode',
            sections: [{
              title: '01 · DEFAULT REPLY STYLE',
              highlight_label: 'OWNER CONFIGURATION',
              rows: [
                { header: 'STANDARD · QUOTED', title: 'quoted', description: 'Balasan mengutip pesan pemicu.', id: '.controls reply quoted' },
                { header: 'CLEAN · NO QUOTE', title: 'false', description: 'Kirim balasan tanpa quoted message.', id: '.controls reply false' },
                { header: 'CUSTOM · FREPLY', title: 'freply', description: 'Gunakan quoted envelope kustom dari OCARLIZ.', id: '.controls reply freply' }
              ]
            }]
          })
        }],
        footer: 'OCARLIZ BOT · OWNER REPLY SETTINGS'
      };
      if (!mode) return ctx.reply(
        'Mode reply aktif: *' + replyMode.toUpperCase() + '*\\nPilih mode default pada daftar berikut.',
        replyOptions
      );
      if (mode === 'status') return ctx.reply(
        'Default reply mode: *' + replyMode.toUpperCase() + '*\\nTemplate: ' + String(cfg.freplyTemplate || 'OCARLIZ BOT · CUSTOM REPLY'),
        replyOptions
      );
      if (!['quoted', 'false', 'freply'].includes(mode)) return ctx.reply(
        'Mode reply harus quoted, false, atau freply.',
        replyOptions
      );
      cfg.replyMode = mode;
      cfg.updatedAt = Date.now();
      await db.set('global', cfg);
      return ctx.reply('Default reply mode berhasil diubah menjadi *' + mode.toUpperCase() + '*.'); 
    }
    if (action === 'reply-template') {
      const template = ctx.args.slice(1).join(' ').trim();
      if (!template || template.length > 180) return ctx.reply('Template harus berisi 1–180 karakter. Placeholder: {bot}, {owner}, {command}, {date}, {time}.');
      cfg.freplyTemplate = template;
      cfg.replyMode = 'freply';
      cfg.updatedAt = Date.now();
      await db.set('global', cfg);
      return ctx.reply('Template freply disimpan dan mode default freply diaktifkan.\\nPreview: ' + template);
    }
    const key = action === 'antispam' ? 'antiSpam' : action === 'antistypo' ? 'antiTypo' : action;
    if (!flags.includes(key) || !['on', 'off'].includes(value)) return ctx.reply('Gunakan .controls status | reply quoted/false/freply | reply-template <teks> | energy on/off | cooldown on/off | antispam on/off | antistypo on/off | limit status.');
    cfg[key] = value === 'on'; cfg.updatedAt = Date.now(); await db.set('global', cfg);
    return ctx.reply(labels[key] + ' ' + (cfg[key] ? 'diaktifkan.' : 'dinonaktifkan.'));
  }
};