const NODE_IDS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function formatNodeLine(node) {
  const marker = node.status === 'active' ? '▶' : node.status === 'done' ? '✓' : node.enabled ? '·' : '×';
  return marker + ' ' + node.id + ' — ' + node.label;
}

function commandMenu(prefix) {
  return [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'OWNER FLOW CONTROL',
      sections: [{
        title: '01 · GRAPH NAVIGATION',
        highlight_label: 'BIDIRECTIONAL A–Z',
        rows: [
          { header: 'FORWARD', title: prefix + 'flow next', description: 'Pindah ke node berikutnya.', id: prefix + 'flow next' },
          { header: 'BACKWARD', title: prefix + 'flow back', description: 'Kembali melalui riwayat node.', id: prefix + 'flow back' },
          { header: 'REDO', title: prefix + 'flow redo', description: 'Ulangi langkah yang dikembalikan.', id: prefix + 'flow redo' },
          { header: 'GRAPH', title: prefix + 'flow graph', description: 'Lihat koneksi node A sampai Z.', id: prefix + 'flow graph' },
          { header: 'STATUS', title: prefix + 'flow status', description: 'Lihat cursor, route, dan checkpoint.', id: prefix + 'flow status' }
        ]
      }, {
        title: '02 · AI RUNTIME',
        highlight_label: 'OCARLIZ AI + OLLAMA',
        rows: [
          { header: 'AI HEALTH', title: prefix + 'flow ai status', description: 'Periksa server remote dan Ollama lokal.', id: prefix + 'flow ai status' },
          { header: 'BOOTSTRAP', title: prefix + 'flow ai bootstrap', description: 'Pasang Ollama di Termux bila belum tersedia.', id: prefix + 'flow ai bootstrap' },
          { header: 'RECOVERY', title: prefix + 'flow ai auto on', description: 'Aktifkan start dan install otomatis saat fallback.', id: prefix + 'flow ai auto on' }
        ]
      }]
    })
  }];
}

export default {
  name: 'flow',
  aliases: ['ownerflow', 'architectflow'],
  category: 'OWNER',
  usage: '[status|graph|nodes|next|back|redo|route|goto|link|unlink|checkpoint|return|reset|node|ai]',
  description: 'A–Z Owner Flow Orchestrator dua arah dengan checkpoint dan AI runtime recovery.',
  ownerOnly: true,
  hidden: true,
  capabilities: ['system', 'ai', 'database-heavy'],
  complexity: 2,
  cooldown: 2,

  async execute(ctx) {
    const engine = ctx.app.ownerFlow;
    if (!engine) return ctx.reply('Owner Flow Engine belum diinisialisasi.');
    const args = Array.isArray(ctx.args) ? ctx.args.map(value => String(value)) : [];
    const action = String(args[0] || 'help').toLowerCase();
    const prefix = ctx.prefix || '.';
    const menu = { nativeButtons: commandMenu(prefix), footer: 'OCARLIZ BOT · OWNER FLOW ORCHESTRATOR' };

    if (action === 'help') {
      return ctx.reply([
        '*OWNER FLOW ORCHESTRATOR · PROTOTYPE*',
        'Graf A–Z menyimpan node, edge, cursor, history, route, dan checkpoint secara persisten.',
        '',
        '*NAVIGASI*',
        prefix + 'flow status | graph | nodes',
        prefix + 'flow next | back | redo',
        prefix + 'flow route <A–Z> | goto <A–Z>',
        prefix + 'flow link <A> <B> [both|oneway]',
        prefix + 'flow unlink <A> <B> [both|oneway]',
        prefix + 'flow node <A> label <teks>',
        prefix + 'flow node <A> description <teks>',
        prefix + 'flow node <A> enable|disable',
        prefix + 'flow checkpoint <nama> | return <nama> | reset',
        '',
        '*OLLAMA / AI RUNTIME*',
        prefix + 'flow ai status',
        prefix + 'flow ai bootstrap',
        prefix + 'flow ai auto on|off',
        prefix + 'flow ai model pull <nama-model>',
        '',
        'Link default bersifat dua arah. "oneway" membuat jalur satu arah.',
        'Reset hanya mengembalikan cursor ke A; node, label, koneksi, dan checkpoint tidak dihapus.',
        'Bootstrap Termux memakai paket TUR. Model LLM diunduh terpisah melalui perintah model pull.'
      ].join('\n'), menu);
    }

    if (action === 'status') {
      const state = await engine.getStatus();
      return ctx.reply([
        '*OWNER FLOW STATUS*',
        'Cursor: *' + state.cursor + '* · ' + state.node.label,
        'Outgoing: ' + (state.outgoing.length ? state.outgoing.join(', ') : '—'),
        'Route: ' + (state.route.length ? state.route.join(' → ') : 'tidak ada'),
        'History: ' + state.historyDepth + ' · Redo: ' + state.redoDepth,
        'Checkpoint: ' + (state.checkpoints.length ? state.checkpoints.join(', ') : '—'),
        'Node: ' + state.nodeCount + ' · Edge: ' + state.edgeCount,
        '',
        'Gunakan .flow next / .flow back untuk navigasi.'
      ].join('\n'), menu);
    }

    if (action === 'graph' || action === 'nodes') {
      const graph = await engine.getGraph();
      const lines = graph.map(node => {
        const destinations = node.outgoing.length ? node.outgoing.join(',') : '—';
        return formatNodeLine(node) + '  →  ' + destinations;
      });
      return ctx.reply([
        '*OWNER FLOW GRAPH · A–Z*',
        ...lines,
        '',
        'Arrow menunjukkan edge keluar. Edge dua arah tampil pada kedua node.'
      ].join('\n'), menu);
    }

    if (action === 'next' || action === 'forward') {
      const result = await engine.next();
      return ctx.reply('FLOW FORWARD · ' + result.from + ' → ' + result.to + '\nCursor aktif: *' + result.cursor + '*.', menu);
    }

    if (action === 'back' || action === 'previous' || action === 'undo' || action === 'return') {
      if (args[1]) {
        const restored = await engine.returnToCheckpoint(args[1]);
        return ctx.reply('CHECKPOINT RESTORED · ' + restored.name + '\nCursor kembali ke *' + restored.cursor + '*.', menu);
      }
      const result = await engine.back();
      return ctx.reply('FLOW BACKWARD · ' + result.from + ' → ' + result.to + '\nCursor aktif: *' + result.cursor + '*.', menu);
    }

    if (action === 'redo') {
      const result = await engine.redo();
      return ctx.reply('FLOW REDO · ' + result.from + ' → ' + result.to + '\nCursor aktif: *' + result.cursor + '*.', menu);
    }

    if (action === 'route') {
      const target = String(args[1] || '').toUpperCase();
      const path = await engine.planRoute(target);
      return ctx.reply('ROUTE PLANNED · ' + path.join(' → ') + '\nJalur tersimpan. Gunakan .flow next untuk melangkah satu node atau .flow goto ' + target + ' untuk menelusuri seluruh jalur.', menu);
    }

    if (action === 'goto' || action === 'jump') {
      const target = String(args[1] || '').toUpperCase();
      const result = await engine.goTo(target);
      return ctx.reply('FLOW TRAVERSED · ' + result.path.join(' → ') + '\nCursor sekarang *' + result.cursor + '*.', menu);
    }

    if (action === 'link' || action === 'connect') {
      const from = String(args[1] || '').toUpperCase();
      const to = String(args[2] || '').toUpperCase();
      const mode = String(args[3] || 'both').toLowerCase();
      const result = await engine.connect(from, to, mode);
      return ctx.reply('EDGE ADDED · ' + result.from + ' → ' + result.to
        + (result.mode === 'both' ? ' dan ' + result.to + ' → ' + result.from : ' (one-way)')
        + '\nTotal edge: ' + result.edgeCount + '.', menu);
    }

    if (action === 'unlink' || action === 'disconnect') {
      const from = String(args[1] || '').toUpperCase();
      const to = String(args[2] || '').toUpperCase();
      const mode = String(args[3] || 'both').toLowerCase();
      const result = await engine.disconnect(from, to, mode);
      return ctx.reply('EDGE REMOVED · ' + result.from + ' / ' + result.to
        + '\nRemoved: ' + result.removed + ' · mode: ' + result.mode + '.', menu);
    }

    if (action === 'checkpoint' || action === 'savepoint') {
      const result = await engine.checkpoint(args[1]);
      return ctx.reply('CHECKPOINT SAVED · ' + result.name + '\nCursor: ' + result.cursor + ' · Total checkpoint: ' + result.count + '.', menu);
    }

    if (action === 'reset') {
      const result = await engine.resetPosition();
      return ctx.reply('FLOW POSITION RESET · ' + result.previous + ' → A\nGraph, label, koneksi, visit counter, dan checkpoint tetap dipertahankan.', menu);
    }

    if (action === 'node') {
      const id = String(args[1] || '').toUpperCase();
      const field = String(args[2] || '').toLowerCase();
      if (field === 'enable' || field === 'disable') {
        const node = await engine.setNode(id, 'enabled', field === 'enable');
        return ctx.reply('NODE ' + id + ' · ' + (node.enabled ? 'ENABLED' : 'DISABLED') + '.', menu);
      }
      if (!['label', 'description'].includes(field)) {
        return ctx.reply('Gunakan .flow node <A–Z> label|description <teks> atau .flow node <A–Z> enable|disable.', menu);
      }
      const value = args.slice(3).join(' ').trim();
      const node = await engine.setNode(id, field, value);
      return ctx.reply('NODE UPDATED · ' + node.id + '\n' + field.toUpperCase() + ': ' + node[field], menu);
    }

    if (action === 'ai') {
      const aiAction = String(args[1] || 'status').toLowerCase();
      const runtime = ctx.app.ollamaRuntime;
      if (!runtime) return ctx.reply('Ollama Runtime Manager belum terhubung ke aplikasi.');
      if (aiAction === 'status' || aiAction === 'health') {
        const report = await ctx.app.ai.health();
        const remote = report.providers.ocarlizAi;
        const ollama = report.providers.ollama;
        const tgpt = report.providers.tgpt;
        const gemini = report.providers.gemini;
        return ctx.reply([
          '*OCARLIZ AI RUNTIME STATUS*',
          'Remote AI: ' + (remote.available ? 'READY' : remote.gatewayAvailable ? 'GATEWAY UP / INFERENCE NOT READY' : remote.configured ? 'UNREACHABLE' : 'NOT CONFIGURED'),
          remote.configured ? 'Remote host: ' + safeHost(ctx.app.config.ai.apiUrl) : 'Remote endpoint belum dikonfigurasi.',
          'Ollama API: ' + (ollama.available ? 'CONNECTED' : 'DISCONNECTED'),
          'Ollama binary: ' + (ollama.installed ? 'INSTALLED' : 'MISSING'),
          'Version: ' + (ollama.version || '—'),
          'Platform: ' + (ollama.platform || process.platform) + ' / ' + (ollama.architecture || process.arch),
          'Configured model: ' + (ollama.model || ctx.app.config.ai.model),
          'Model installed: ' + (ollama.modelInstalled ? 'YES' : 'NO'),
          'Available models: ' + (ollama.models?.length ? ollama.models.join(', ') : '—'),
          'Auto recovery: ' + (ollama.autoStartOnFallback ? 'ON' : 'OFF'),
          'Auto install after bootstrap: ' + (ollama.autoInstallOnFallback ? 'ON' : 'OFF'),
          'Other fallback: tgpt ' + (tgpt.available ? 'READY' : 'UNAVAILABLE') + ' · Gemini ' + (gemini.available ? 'READY' : 'UNAVAILABLE'),
          'Active provider: ' + report.provider,
          report.lastError ? 'Last error: ' + safeText(report.lastError, 180) : ''
        ].filter(Boolean).join('\n'), menu);
      }
      if (aiAction === 'bootstrap' || aiAction === 'install') {
        const result = await runtime.bootstrap();
        if (!result.ready) return ctx.reply([
          '*OLLAMA BOOTSTRAP INCOMPLETE*',
          result.reason || 'Ollama belum siap.',
          'Platform: ' + (runtime.isTermux ? 'Termux' : process.platform + '/' + process.arch),
          runtime.isTermux ? 'Periksa ketersediaan paket TUR dan ruang penyimpanan.' : 'Pasang Ollama secara manual dari https://docs.ollama.com/linux.'
        ].join('\n'), menu);
        return ctx.reply([
          '*OLLAMA BACKGROUND RUNTIME READY*',
          'API: ' + ctx.app.config.ai.baseUrl,
          'Status: CONNECTED',
          'Auto recovery/install: ENABLED',
          'Installed model: ' + (result.modelInstalled ? ctx.app.config.ai.model : 'BELUM ADA'),
          result.modelInstalled
            ? 'Model lokal siap dipanggil.'
            : 'Model runtime belum tersedia. Jalankan .flow ai model pull ' + ctx.app.config.ai.model,
          'Model belum diunduh otomatis untuk mencegah penggunaan data dan penyimpanan tanpa perintah khusus.'
        ].join('\n'), menu);
      }
      if (aiAction === 'auto') {
        const value = String(args[2] || '').toLowerCase();
        if (!['on', 'off'].includes(value)) return ctx.reply('Gunakan .flow ai auto on|off.', menu);
        const settings = await runtime.setRecovery(value === 'on');
        return ctx.reply('OLLAMA AUTO RECOVERY · ' + (settings.autoStartOnFallback ? 'ON' : 'OFF')
          + '\nAuto install on fallback: ' + (settings.autoInstallOnFallback ? 'ON' : 'OFF')
          + '\nServer yang sudah berjalan tidak dihentikan oleh perubahan ini.', menu);
      }
      if (aiAction === 'model' && String(args[2] || '').toLowerCase() === 'pull') {
        const model = args[3];
        if (!model) return ctx.reply('Gunakan .flow ai model pull <model-name>.', menu);
        const result = await runtime.pullModel(model);
        return ctx.reply('MODEL READY · ' + result.model + '\nUnduhan model selesai dan dapat diperiksa melalui .flow ai status.', menu);
      }
      return ctx.reply('Gunakan .flow ai status | bootstrap | auto on/off | model pull <nama>.', menu);
    }

    return ctx.reply('Subcommand tidak dikenal. Gunakan .flow help.', menu);
  }
};

function safeHost(value) {
  try { return new URL(value).host; } catch { return 'invalid-url'; }
}
