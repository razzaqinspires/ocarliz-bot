export default {
  name: 'ping', aliases: ['p'], category: 'SYSTEM', usage: '', description: 'Mengukur waktu respons bot dan status proses.', capabilities: [], complexity: 1,
  async execute(ctx) {
    const latency = Date.now() - ctx.serialized.timestamp;
    const uptime = process.uptime();
    await ctx.reply(`PONG\nLatency: ${Math.max(0, latency)} ms\nProcess: ${uptime.toFixed(1)} s\nWorker: ${ctx.app.workerPool.stats().threads} threads`);
  }
};
