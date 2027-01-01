const SAFE_ACTIONS = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);

export default {
  name: 'console',
  aliases: ['exec'],
  category: 'OWNER',
  usage: '[$ help|health|memory|uptime|workers|db]',
  description: 'Konsol diagnostik owner dan pintu masuk Owner CLI sandbox.',
  ownerOnly: true,
  hidden: true,
  capabilities: ['database-heavy'],
  complexity: 1,

  async execute(ctx) {
    const action = String(ctx.args[0] || 'help').toLowerCase();
    if (!SAFE_ACTIONS.has(action)) {
      return ctx.reply('Aksi diagnostik tidak dikenal. Gunakan $ help untuk daftar diagnostik dan CLI sandbox.');
    }

    const mem = process.memoryUsage();
    const snapshot = await ctx.app.diagnostics.snapshot();
    const lines = {
      help: [
        'OWNER DIAGNOSTICS',
        '$ health | $ memory | $ uptime | $ workers | $ db',
        '',
        'SANDBOXED PROJECT CLI · BATCH MODE',
        '$ EXEC',
        '$ cd ~/ocarliz-bot',
        '$ git switch fix/nexora-local-engine-bootstrap',
        '$ git pull --ff-only origin fix/nexora-local-engine-bootstrap',
        '$ npm run check',
        '$ npm test',
        '',
        'Jika git status -sb menunjukkan perubahan lokal, jangan switch branch sebelum perubahan diamankan.',
        'Kirim seluruh blok di atas sebagai SATU pesan pribadi ke bot.',
        'Setiap baris boleh diawali "$". Baris kosong diabaikan.',
        'Langkah dijalankan berurutan; kegagalan menghentikan langkah berikutnya.',
        'Output, exit code, dan status setiap langkah dikirim kembali ke chat.',
        'Maksimal 12 langkah per batch. Batch kedua ditolak selama batch pertama berjalan.',
        'Shell aman aktif: quote, &&, pipe, input/output redirect, 2>&1, backtick, dan $(...) terbatas.',
        'Executable tetap memakai allowlist; shell bebas, proses background, dan akses file rahasia tetap diblokir.',
        'Diagnostik: git branch --show-current | git rev-parse HEAD | git status -sb.',
        'Pencarian source: grep -nE \'pola1|pola2\' src/services/file.js.',
        '',
        'Perintah tambahan: $ pwd | $ ls | $ git status | $ git status --short | $ git status --short --branch | $ git status -sb | $ git log -1 --oneline',
        '$ npm start hanya sebagai langkah terakhir untuk restart terkoordinasi.'
      ].join('\n'),
      health: 'health: ok | node ' + process.version + ' | cpu ' + snapshot.cpu.usagePercent + '%',
      memory: 'rss ' + Math.round(mem.rss / 1024 / 1024) + ' MB | heap ' + Math.round(mem.heapUsed / 1024 / 1024) + ' MB',
      uptime: 'uptime ' + snapshot.bot.uptime,
      workers: JSON.stringify(ctx.app.workerPool.stats()),
      db: ctx.app.databases.stats().map(db => db.name + ': ' + db.records + ' records').join('\n')
    };
    await ctx.reply(lines[action]);
  }
};
