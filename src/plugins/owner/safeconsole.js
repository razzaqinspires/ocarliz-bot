const SAFE_ACTIONS = new Set(['help', 'health', 'memory', 'uptime', 'workers', 'db']);

export default {
  name: 'console', aliases: ['exec'], category: 'OWNER', usage: '[$ help|health|memory|uptime|workers|db]', description: 'Konsol diagnostik owner dengan allowlist; tidak menjalankan shell arbitrer.', ownerOnly: true, hidden: true, capabilities: ['database-heavy'], complexity: 1,
  async execute(ctx) {
    const action = (ctx.args[0] || 'help').toLowerCase();
    if (!SAFE_ACTIONS.has(action)) return ctx.reply('Perintah shell arbitrer dinonaktifkan. Allowlist: help, health, memory, uptime, workers, db.');
    const mem = process.memoryUsage();
    const snapshot = await ctx.app.diagnostics.snapshot();
    const lines = {
      help: '$ help | $ health | $ memory | $ uptime | $ workers | $ db',
      health: `health: ok | node ${process.version} | cpu ${snapshot.cpu.usagePercent}%`,
      memory: `rss ${Math.round(mem.rss/1024/1024)} MB | heap ${Math.round(mem.heapUsed/1024/1024)} MB`,
      uptime: `uptime ${snapshot.bot.uptime}`,
      workers: JSON.stringify(ctx.app.workerPool.stats()),
      db: ctx.app.databases.stats().map(db => `${db.name}: ${db.records} records`).join('\n')
    };
    await ctx.reply(lines[action]);
  }
};
