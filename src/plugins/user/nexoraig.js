function formatResult(result) {
  return [result.stdout, result.stderr].filter(Boolean).join('\n').trim() || (result.ok ? '[OK]' : '[No output]');
}

export default {
  name: 'nexoraig',
  aliases: ['igcli', 'instagramcli'],
  category: 'OWNER',
  usage: 'status|login|doctor|search|permission status|enable|disable|queue|once|autopilot status|once|dry-run|start|stop',
  description: 'Owner controls for the local NEXORA Instagram CLI integration.',
  ownerOnly: true,
  hidden: false,
  menuCommands: [
    'status', 'login', 'doctor', 'search', 'permission status', 'permission enable',
    'permission disable', 'queue', 'once', 'autopilot status', 'autopilot once', 'autopilot dry-run', 'autopilot start', 'autopilot stop'
  ],
  capabilities: ['network'],
  complexity: 4,
  cooldown: 5,

  async execute(ctx) {
    const [action = 'status', ...values] = ctx.args;
    const [sub = ''] = values;
    const typedCommand = String(ctx.serialized?.text || ['.nexoraig', ...ctx.args].join(' '))
      .replace(/(--?(?:password|passwd|token|cookie|secret|session)\s+)\S+/gi, '$1[REDACTED]')
      .replace(/(password|passwd|token|cookie|secret|session)\s*([:=]\s*)[^\s]+/gi, '$1$2[REDACTED]')
      .slice(0, 320);
    ctx.app.logger?.info?.({
      component: 'nexora', source: 'whatsapp', typedCommand,
      senderName: String(ctx.senderName || 'unknown').slice(0, 80),
      senderId: ctx.senderId, chatId: ctx.chatId,
      chatType: ctx.serialized?.isGroup ? 'group' : 'private',
      action, subcommand: sub || null
    }, 'NEXORA WhatsApp command received');
    const service = ctx.app.nexoraInstagram;
    try {
      if (action === 'help') return ctx.reply([
        '*NEXORA INSTAGRAM CONTROL*',
        '.nexoraig status',
        '.nexoraig login',
        '.nexoraig doctor',
        '.nexoraig search <kata kunci> [--type all|reel|post|profile]',
        '.nexoraig permission status|enable|disable',
        '.nexoraig queue',
        '.nexoraig once',
        '.nexoraig autopilot status|once|dry-run|start|stop',
        '',
        '`autopilot once` runs one live cycle without separate queue confirmation. Gate ENABLED requires valid per-Reel permission records; Gate DISABLED is an owner override that bypasses those records and queue confirmation with local audit logging.',
        'Use Gate DISABLED only for media you own or already have permission to publish. Relevance, metadata, download, watermark, scheduling, and upload validation remain active.',
        '`autopilot dry-run` prepares media without publishing. `autopilot start` remains a recurring dry-run loop.',
        'Login is terminal-only; Instagram credentials and security challenges stay in the NEXORA host terminal.'
      ].join('\n'));

      await ctx.react('⏳');
      if (action === 'status') {
        const s = await service.status();
        return ctx.reply([
          '*NEXORA INSTAGRAM STATUS*',
          'Integration: ' + (s.enabled ? 'ENABLED' : 'DISABLED'),
          'Ready: ' + (s.ready ? 'YES' : 'NO'),
          'Root: ' + s.root,
          s.error || '',
          '', '*AUTH*', s.auth || 'N/A',
          '', '*PERMISSION GATE*', s.permission || 'N/A',
          '', '*QUEUE*', s.queue || 'N/A',
          '', '*AUTOPILOT*', JSON.stringify(s.autopilot, null, 2)
        ].filter(Boolean).join('\n'));
      }
      if (action === 'login') {
        const i = service.loginInstructions();
        return ctx.reply(['*NEXORA LOGIN · TERMINAL ONLY*', 'Run in the NEXORA host terminal:', '```bash', i.command, '```', i.note].join('\n'));
      }
      if (action === 'doctor') return ctx.reply('*NEXORA DOCTOR*\n' + formatResult(await service.doctor()));
      if (action === 'search') {
        if (!values.length) return ctx.reply('Gunakan: .nexoraig search <kata kunci> [--type all|reel|post|profile]');
        return ctx.reply('*NEXORA SEARCH*\n' + formatResult(await service.search(values)));
      }
      if (action === 'permission') return ctx.reply('*NEXORA PERMISSION GATE*\n' + formatResult(await service.permission(sub || 'status')));
      if (action === 'queue') return ctx.reply('*NEXORA QUEUE*\n' + formatResult(await service.queue()));
      if (action === 'once') return ctx.reply('*NEXORA AUTOPILOT · ONCE · DRY-RUN*\n' + formatResult(await service.once({ dryRun: true })));
      if (action === 'autopilot') {
        if (!sub || sub === 'status') return ctx.reply('*NEXORA AUTOPILOT*\n' + JSON.stringify(service.autopilotState, null, 2));
        if (sub === 'once') return ctx.reply('*NEXORA AUTOPILOT · LIVE · ONCE*\n' + formatResult(await service.publishOnce()));
        if (sub === 'dry-run') return ctx.reply('*NEXORA AUTOPILOT · DRY-RUN · ONCE*\n' + formatResult(await service.once({ dryRun: true })));
        if (sub === 'start') return ctx.reply('*NEXORA AUTOPILOT*\nDry-run loop started; 15-minute interval. No Instagram publishing.\n' + JSON.stringify(await service.startAutopilot(), null, 2));
        if (sub === 'stop') return ctx.reply('*NEXORA AUTOPILOT*\n' + JSON.stringify(service.stopAutopilot(), null, 2));
      }
      return ctx.reply('Unknown subcommand. Use .nexoraig help.');
    } catch (error) {
      ctx.app.logger?.warn?.({ err: error, action }, 'NEXORA Instagram command failed');
      return ctx.reply('NEXORA: ' + String(error.message || error).slice(0, 800));
    }
  }
};
