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
        'SANDBOXED PROJECT CLI',
        '$ cd ~/ocarliz-bot && git pull --ff-only origin main',
        '$ git pull --ff-only origin fix/nexora-local-engine-bootstrap',
        '$ npm run check',
        '$ npm test',
        '$ npm start  (restart terkoordinasi)',
        '$ git status --short',
        '',
        'Gunakan baris baru atau && untuk menjalankan rangkaian secara berurutan.',
        'Git pull hanya diizinkan dari remote origin dengan flag --ff-only dan nama branch valid.',
        'Perintah lain tetap harus terdaftar pada allowlist sandbox.'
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
