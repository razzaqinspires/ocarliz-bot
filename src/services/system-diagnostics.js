import os from 'node:os';
import process from 'node:process';
import { formatBytes, formatDuration, getLocalClock } from '../utils/text.js';

export class SystemDiagnostics {
  constructor(config, databases, workerPool, logger) {
    this.config = config; this.databases = databases; this.workerPool = workerPool; this.logger = logger;
    this.cpuPrevious = this.#cpuTotals();
    this.cpuPercent = 0;
    this.cpuTimer = setInterval(() => this.#sampleCpu(), 1000);
    this.cpuTimer.unref?.();
  }
  #cpuTotals() {
    return os.cpus().reduce((total, cpu) => {
      const times = cpu.times;
      total.idle += times.idle;
      total.total += times.user + times.nice + times.sys + times.idle + times.irq;
      return total;
    }, { idle: 0, total: 0 });
  }
  #sampleCpu() {
    const current = this.#cpuTotals();
    const idle = current.idle - this.cpuPrevious.idle;
    const total = current.total - this.cpuPrevious.total;
    this.cpuPercent = total > 0 ? Math.max(0, Math.min(100, (1 - idle / total) * 100)) : 0;
    this.cpuPrevious = current;
  }
  async snapshot({ speedtest = false } = {}) {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const procMem = process.memoryUsage();
    const cpus = os.cpus();
    let systemInfo = null;
    if (this.config.systemInformationEnabled) {
      try {
        const si = await import('systeminformation');
        const [load, cpu, fs] = await Promise.all([si.currentLoad(), si.cpu(), si.fsSize()]);
        systemInfo = { load: Number(load.currentLoad.toFixed(1)), brand: cpu.brand, cores: cpu.cores, disks: fs.slice(0, 3).map(d => ({ mount: d.mount, used: d.use, size: d.size })) };
      } catch (error) { this.logger?.debug({ err: error }, 'systeminformation optional module unavailable'); }
    }
    let speed = null;
    if (speedtest && this.config.speedtestEnabled) {
      try {
        const module = await import('speedtest-net');
        const test = module.default || module;
        const result = await test({ acceptLicense: true, acceptGdpr: true, timeout: 30000 });
        speed = { downloadMbps: Number((result.download.bandwidth * 8 / 1e6).toFixed(2)), uploadMbps: Number((result.upload.bandwidth * 8 / 1e6).toFixed(2)), latencyMs: result.ping.latency, server: result.server?.name || 'Ookla server' };
      } catch (error) { speed = { error: error.message }; }
    }
    const uptime = process.uptime() * 1000;
    return {
      bot: { name: this.config.botName, pid: process.pid, node: process.version, platform: `${os.platform()} ${os.release()}`, arch: os.arch(), uptimeMs: uptime, uptime: formatDuration(uptime), startedAt: new Date(Date.now() - uptime).toISOString() },
      cpu: { usagePercent: Number(this.cpuPercent.toFixed(1)), cores: cpus.length, model: cpus[0]?.model || 'unknown', loadAverage: os.loadavg() },
      ram: { total: totalMem, free: freeMem, used: totalMem - freeMem, usagePercent: Number(((totalMem - freeMem) / totalMem * 100).toFixed(1)), processRss: procMem.rss, heapUsed: procMem.heapUsed, heapTotal: procMem.heapTotal, external: procMem.external, summary: `${formatBytes(totalMem - freeMem)} / ${formatBytes(totalMem)}` },
      cache: { note: 'In-memory cache metrics are supplied by application layer.' },
      workers: this.workerPool.stats(),
      systemInfo,
      speedtest: speed,
      clock: getLocalClock(this.config.timezone),
      db: this.databases.stats()
    };
  }
  close() { clearInterval(this.cpuTimer); }
}
