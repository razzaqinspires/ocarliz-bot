export default {
  name: 'controls', aliases: ['ownercontrols'], category: 'OWNER',
  usage: '[status|energy on/off|cooldown on/off|antispam on/off|antistypo on/off|limit status]',
  description: 'Panel kontrol aksesibilitas dan middleware owner.', ownerOnly: true,
  capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config'), cfg = db.get('global', {});
    const action = String(ctx.args[0] || 'status').toLowerCase(), value = String(ctx.args[1] || '').toLowerCase();
    const flags = ['energy', 'cooldown', 'antiSpam', 'antiTypo'];
    const labels = { energy: 'Energy', cooldown: 'Cooldown', antiSpam: 'Anti-spam global', antiTypo: 'Anti-typo' };
    if (action === 'status') {
      const lines = ['*OWNER CONTROL CENTER*'];
      for (const key of flags) lines.push(labels[key] + ': *' + (cfg[key] === false ? 'OFF' : 'ON') + '*');
      lines.push('Global AI Chat: *' + (cfg.aiChatEnabled === false ? 'OFF' : 'ON') + '*');
      lines.push('Ubah dengan .aichat on/off.');
      lines.push('Limit: *BELUM AKTIF* (belum ada command yang mengonsumsi kuota).');
      lines.push('Anti-spam grup: .antispam on/off. Anti-badword: .badword. Anti-link: .antilink.');
      return ctx.reply(lines.join('\\n'));
    }
    if (action === 'limit') return ctx.reply('Limit belum memiliki consumer/enforcement di command mana pun; status kuota tidak dapat diaktifkan secara fungsional.');
    const key = action === 'antispam' ? 'antiSpam' : action === 'antistypo' ? 'antiTypo' : action;
    if (!flags.includes(key) || !['on', 'off'].includes(value)) return ctx.reply('Gunakan .controls status | energy on/off | cooldown on/off | antispam on/off | antistypo on/off | limit status.');
    cfg[key] = value === 'on'; cfg.updatedAt = Date.now(); await db.set('global', cfg);
    return ctx.reply(labels[key] + ' ' + (cfg[key] ? 'diaktifkan.' : 'dinonaktifkan.'));
  }
};