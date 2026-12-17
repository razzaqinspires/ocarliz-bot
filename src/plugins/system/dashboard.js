import { formatBytes } from '../../utils/text.js';

export default {
  name: 'dashboard', aliases: ['dash', 'system'], category: 'SYSTEM', usage: '[speedtest]', description: 'Menampilkan RAM, CPU, runtime, worker, database, cuaca, zona waktu, serta speed test opsional.', capabilities: ['network', 'database-heavy'], complexity: 4,
  async execute(ctx) {
    const runSpeed = ctx.args[0]?.toLowerCase() === 'speedtest';
    if (runSpeed && !ctx.isOwner) return ctx.reply('Speed test jaringan hanya dapat dijalankan oleh owner karena memakai bandwidth host.');
    const data = await ctx.app.diagnostics.snapshot({ speedtest: runSpeed });
    let weather = 'Tidak tersedia';
    try { const w = await ctx.app.weather.current(); weather = `${w.location} ${w.temperature}°C | terasa ${w.feelsLike}°C | kelembapan ${w.humidity}% | angin ${w.windSpeed} km/j`; } catch (error) { weather = `Offline: ${error.message}`; }
    const ram = data.ram;
    const text = [
      `*${ctx.app.config.botName} — SYSTEM DASHBOARD*`,
      `Timestamp: ${data.clock.formatted}`,
      `Zona waktu: ${data.clock.timezone}`,
      `Runtime: ${data.bot.uptime}`,
      `Node: ${data.bot.node} | PID: ${data.bot.pid}`,
      '',
      '*HARDWARE / PROCESS*',
      `CPU: ${data.cpu.usagePercent}% | ${data.cpu.cores} core | ${data.cpu.model}`,
      `Load average: ${data.cpu.loadAverage.map(v => v.toFixed(2)).join(' / ')}`,
      `RAM sistem: ${formatBytes(ram.used)} / ${formatBytes(ram.total)} (${ram.usagePercent}%)`,
      `RAM proses: ${formatBytes(ram.processRss)} | Heap: ${formatBytes(ram.heapUsed)} / ${formatBytes(ram.heapTotal)}`,
      '',
      `Workers: ${data.workers.busy}/${data.workers.threads} aktif | antrean ${data.workers.queued}`,
      `Database: ${data.db.length} namespace | ${data.db.reduce((n, item) => n + item.records, 0)} record`,
      `Cache grup: ${ctx.app.groups.stats().entries} entries`,
      `Cuaca: ${weather}`,
      `Speed test: ${runSpeed ? (data.speedtest?.error || `${data.speedtest?.downloadMbps} Mbps down / ${data.speedtest?.uploadMbps} Mbps up / ${data.speedtest?.latencyMs} ms`) : 'Tidak dijalankan. Gunakan .dashboard speedtest.'}`,
      '',
      `Dashboard web: ${ctx.publicUrl || (ctx.app.cloudflareTunnel?.enabled ? 'Cloudflare Tunnel ' + ctx.app.cloudflareTunnel.state : ctx.app.config.publicBaseUrl)}`
    ].join('\n');
    await ctx.reply(text, { quickReplies: ctx.isOwner ? [{ text: 'Jalankan speed test', id: '.dashboard speedtest' }, { text: 'Cek ping', id: '.ping' }] : [] });
  }
};
