function formatSearchResult(payload) {
  const groups = Array.isArray(payload?.hashtags) ? payload.hashtags : [];
  const lines = ['*NEXORA INSTAGRAM SEARCH*', 'Account: @' + (payload?.username || 'unknown'), ''];
  for (const group of groups) {
    lines.push('*' + group.hashtag + '* · ' + group.resultCount + ' result(s)');
    for (const item of (group.results || []).slice(0, 8)) {
      const views = Number.isFinite(Number(item.viewCount)) ? Number(item.viewCount).toLocaleString('en-US') + ' views' : 'views unavailable';
      lines.push('• ' + (item.title || 'Instagram Reel').slice(0, 100));
      lines.push('  @' + (item.username || 'unknown') + ' · ' + views);
      lines.push('  ' + item.url);
    }
    if (!group.results?.length) lines.push('• No matching Reel returned (' + group.status + ').');
    lines.push('');
  }
  return lines.join('\n').trim().slice(0, 12000);
}

export default {
  name: 'nexoraig',
  aliases: ['igcli', 'instagramcli'],
  category: 'OWNER',
  usage: 'status|doctor|session|search <hashtag...>',
  description: 'Owner controls for the NEXORA Instagram session and read-only search.',
  ownerOnly: true,
  hidden: false,
  menuCommands: ['status', 'doctor', 'session', 'search'],
  capabilities: ['network'],
  complexity: 3,
  cooldown: 5,

  async execute(ctx) {
    const [action = 'status', ...values] = ctx.args;
    const service = ctx.app.nexoraInstagram;
    try {
      if (action === 'help') return ctx.reply([
        '*NEXORA INSTAGRAM*',
        '.nexoraig status',
        '.nexoraig doctor',
        '.nexoraig session',
        '.nexoraig search <hashtag1> [hashtag2 ...]',
        '',
        'Search is read-only. No media is downloaded or published.'
      ].join('\n'));

      await ctx.react('⏳');
      if (action === 'status') {
        const status = await service.status();
        return ctx.reply([
          '*NEXORA SESSION STATUS*',
          'Session: ' + String(status.session || 'unavailable').toUpperCase(),
          'Ready: ' + (status.ready ? 'YES' : 'NO'),
          'Path: ' + status.root,
          status.sessionBytes === null ? '' : 'Size: ' + status.sessionBytes + ' bytes',
          status.permissions ? 'Permissions: ' + status.permissions : '',
          status.error || ''
        ].filter(Boolean).join('\n'));
      }
      if (action === 'doctor') {
        const result = await service.doctor();
        return ctx.reply([
          '*NEXORA DOCTOR*',
          'Status: ' + (result.ok ? 'OK' : 'FAILED'),
          'Python: ' + (result.python || 'unknown'),
          'instagrapi: ' + (result.instagrapi || 'not-installed'),
          'Required: ' + (result.required || '3.2.26'),
          result.stderr || ''
        ].filter(Boolean).join('\n'));
      }
      if (action === 'session') {
        const info = service.loginInstructions();
        return ctx.reply([
          '*NEXORA SESSION FILE*',
          info.path,
          '',
          info.note
        ].join('\n'));
      }
      if (action === 'search') {
        if (!values.length) return ctx.reply('Usage: .nexoraig search <hashtag1> [hashtag2 ...]');
        const payload = await service.searchHashtagReels(values);
        return ctx.reply(formatSearchResult(payload));
      }
      return ctx.reply('Unknown subcommand. Use .nexoraig help.');
    } catch (error) {
      ctx.app.logger.warn({ err: error, action }, 'NEXORA Instagram command failed');
      return ctx.reply('NEXORA: ' + String(error.message || error).slice(0, 800));
    }
  }
};
