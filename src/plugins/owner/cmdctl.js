const PROTECTED = new Set(['cmdctl', 'controls', 'menu', 'help', 'console', 'mode']);
export default {
  name: 'cmdctl', aliases: ['commandctl'], category: 'OWNER',
  usage: '[list|hidden|disabled|hide/show/disable/enable <command>]',
  description: 'Mengelola visibilitas dan status eksekusi command.', ownerOnly: true,
  capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const db = ctx.app.databases.get('owner-config'), cfg = db.get('global', {});
    const action = String(ctx.args[0] || 'list').toLowerCase();
    const raw = String(ctx.args[1] || '').toLowerCase().replace(/^\\./, '');
    const hidden = Array.isArray(cfg.hiddenCommands) ? cfg.hiddenCommands : [];
    const visible = Array.isArray(cfg.visibleCommands) ? cfg.visibleCommands : [];
    const disabled = Array.isArray(cfg.disabledCommands) ? cfg.disabledCommands : [];
    const all = ctx.app.registry.list({ includeHidden: true, includeOwner: true });
    const plugin = raw ? ctx.app.registry.get(raw) : null, name = plugin?.name;
    if (['list', 'hidden', 'disabled'].includes(action)) {
      const items = action === 'hidden' ? [...new Set([...all.filter(item => item.hidden && !visible.includes(item.name)).map(item => item.name), ...hidden])] : action === 'disabled' ? disabled : all.map(item => item.name);
      return ctx.reply('*COMMAND ' + action.toUpperCase() + '*\\n' + (items.length ? items.map(item => '• ' + item).join('\\n') : '(kosong)'));
    }
    if (!['hide', 'show', 'disable', 'enable'].includes(action) || !name) return ctx.reply('Gunakan .cmdctl list | hidden | disabled | hide/show/disable/enable <command>.');
    if (PROTECTED.has(name) || (plugin.ownerOnly && ['hide', 'disable'].includes(action))) return ctx.reply('Command inti/recovery owner tidak boleh disembunyikan atau dinonaktifkan.');
    const target = action === 'hide' || action === 'show' ? hidden : disabled, next = new Set(target);
    if (action === 'hide' || action === 'disable') next.add(name); else next.delete(name);
    if (action === 'hide') cfg.visibleCommands = visible.filter(item => item !== name);
    if (action === 'show') cfg.visibleCommands = [...new Set([...visible, name])];
    if (action === 'hide' || action === 'show') cfg.hiddenCommands = [...next]; else cfg.disabledCommands = [...next];
    cfg.updatedAt = Date.now(); await db.set('global', cfg);
    const labels = { hide: 'disembunyikan dari menu', show: 'ditampilkan kembali di menu', disable: 'dinonaktifkan untuk pengguna', enable: 'diaktifkan kembali' };
    return ctx.reply('Command .' + name + ' ' + labels[action] + '.');
  }
};