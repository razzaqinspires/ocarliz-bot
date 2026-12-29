export default {
  name: 'providers',
  aliases: ['provider'],
  category: 'OWNER',
  ownerOnly: true,
  hidden: true,
  usage: '.providers [status|reload|reset <provider-id>]',
  description: 'Pantau registry provider fitur, intake tim, fallback health, dan cooldown.',
  capabilities: ['system'],
  complexity: 1,
  cooldown: 3,
  async execute(ctx) {
    const engine = ctx.app.featureProviders;
    if (!engine) return ctx.reply('Feature Provider Engine belum diinisialisasi.');
    const action = String(ctx.args?.[0] || 'status').toLowerCase();
    if (action === 'reload') {
      const report = await engine.reloadAll();
      return ctx.reply([
        '*FEATURE PROVIDER REGISTRY RELOADED*',
        'Active: ' + report.loaded,
        'Pending review: ' + report.pending,
        'Rejected: ' + report.rejected,
        'Removed: ' + report.removed
      ].join('\n'));
    }
    if (action === 'reset') {
      const id = String(ctx.args?.[1] || '').trim();
      if (!id) return ctx.reply('Gunakan: .providers reset <provider-id>');
      const reset = await engine.resetHealth(id);
      return ctx.reply(reset
        ? 'Health/cooldown provider ' + id + ' direset.'
        : 'Provider aktif ' + id + ' tidak ditemukan.');
    }
    if (!['status', 'list', 'health'].includes(action)) {
      return ctx.reply('Gunakan: .providers [status|reload|reset <provider-id>]');
    }

    const report = await engine.getStatus();
    const lines = [
      '*OCARLIZ FEATURE PROVIDER REGISTRY*',
      'Folder watcher: ' + (report.watching ? 'ACTIVE' : 'INACTIVE'),
      'Provider aktif: ' + report.active.length,
      'Kandidat intake: ' + report.intake.length,
      '',
      '*ACTIVE PROVIDERS*'
    ];
    if (!report.active.length) lines.push('Belum ada provider aktif.');
    for (const provider of report.active.slice(0, 12)) {
      const cooling = provider.state === 'cooldown'
        ? ' · COOLDOWN ' + Math.max(1, Math.ceil((provider.cooldownUntil - Date.now()) / 1000)) + 's'
        : '';
      const stale = provider.staleValidatedCode ? ' · SOURCE UPDATE REJECTED' : '';
      lines.push(
        '• *' + provider.name + '* [' + provider.id + ']',
        '  ' + provider.feature + ' · ' + provider.versionTag + ' · ' + provider.team,
        '  ' + provider.state.toUpperCase() + cooling + stale,
        '  Failures: ' + provider.failureCount + (provider.lastErrorCategory ? ' · ' + provider.lastErrorCategory : '')
      );
    }
    lines.push('', '*INCOMING / REVIEW QUEUE*');
    if (!report.intake.length) lines.push('Tidak ada kandidat tertunda.');
    for (const item of report.intake.slice(0, 12)) {
      lines.push(
        '• *' + (item.name || item.id) + '* [' + item.id + ']',
        '  ' + item.feature + ' · ' + (item.team || 'Unknown team'),
        '  ' + String(item.state || 'unknown').toUpperCase(),
        item.reason || ''
      );
    }
    lines.push('', 'Default: fallback antar-provider aktif. --v2 hanya mencoba versi v2.');
    lines.push('.providers reset <id> untuk reset cooldown setelah provider diperbaiki.');
    return ctx.reply(lines.filter(Boolean).join('\n'));
  }
};
