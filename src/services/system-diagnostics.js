import os from 'node:os';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { formatBytes, formatDuration, getLocalClock } from '../utils/text.js';

const SPEEDTEST_BASE = 'https://speed.cloudflare.com';
const DOWNLOAD_BYTES = 5_000_000;
const UPLOAD_BYTES = 1_000_000;
const SPEEDTEST_TIMEOUT_MS = 30_000;

function getCloudflareServerDuration(headers) {
  const serverTiming = headers.get('server-timing') || '';
  const metric = serverTiming.split(',').find(value => /^\s*cfReqDur\b/i.test(value));
  if (!metric) return null;

  const match = metric.match(/(?:^|;)\s*dur=([\d.]+)/i)
    || metric.match(/=([\d.]+)/);
  if (!match) return null;

  const duration = Number(match[1]);
  return Number.isFinite(duration) && duration >= 0 ? duration : null;
}

async function measureRequest(url, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SPEEDTEST_TIMEOUT_MS);
  const startedAt = performance.now();

  try {
    const response = await fetch(url, {
      method,
      ...(body ? {
        headers: { 'Content-Type': 'application/octet-stream' },
        body
      } : {}),
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error('Cloudflare speed test returned HTTP ' + response.status + '.');
    }

    const payload = await response.arrayBuffer();
    return {
      bytes: payload.byteLength,
      elapsedMs: performance.now() - startedAt,
      serverMs: getCloudflareServerDuration(response.headers)
    };
  } finally {
    clearTimeout(timer);
  }
}

function toMbps(bytes, milliseconds) {
  if (!Number.isFinite(bytes) || !Number.isFinite(milliseconds) || milliseconds <= 0) return 0;
  return Number((bytes * 8 / milliseconds / 1_000).toFixed(2));
}

async function runSpeedtest() {
  try {
    const latency = await measureRequest(SPEEDTEST_BASE + '/__down?bytes=1');
    const download = await measureRequest(SPEEDTEST_BASE + '/__down?bytes=' + DOWNLOAD_BYTES);

    // Explicit bytes avoids Cloudflare's documented 4 GB default for upload requests.
    const upload = await measureRequest(SPEEDTEST_BASE + '/__up?bytes=' + UPLOAD_BYTES, {
      method: 'POST',
      body: new Uint8Array(UPLOAD_BYTES)
    });

    const latencyNetworkMs = Math.max(0, latency.elapsedMs - (latency.serverMs ?? 0));
    const downloadNetworkMs = Math.max(1, download.elapsedMs - (download.serverMs ?? 0));
    const uploadDurationMs = upload.serverMs > 0 ? upload.serverMs : upload.elapsedMs;

    return {
      downloadMbps: toMbps(download.bytes, downloadNetworkMs),
      uploadMbps: toMbps(UPLOAD_BYTES, uploadDurationMs),
      latencyMs: Number(latencyNetworkMs.toFixed(1)),
      server: 'Cloudflare Speed Test'
    };
  } catch (error) {
    return {
      error: error.name === 'AbortError'
        ? 'Speed test timed out.'
        : error.message || 'Cloudflare speed test failed.'
    };
  }
}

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
      speed = await runSpeedtest();
    }
    const uptime = process.uptime() * 1000;
    return {
      bot: { name: this.config.botName, pid: process.pid, node: process.version, platform: os.platform() + ' ' + os.release(), arch: os.arch(), uptimeMs: uptime, uptime: formatDuration(uptime), startedAt: new Date(Date.now() - uptime).toISOString() },
      cpu: { usagePercent: Number(this.cpuPercent.toFixed(1)), cores: cpus.length, model: cpus[0]?.model || 'unknown', loadAverage: os.loadavg() },
      ram: { total: totalMem, free: freeMem, used: totalMem - freeMem, usagePercent: Number(((totalMem - freeMem) / totalMem * 100).toFixed(1)), processRss: procMem.rss, heapUsed: procMem.heapUsed, heapTotal: procMem.heapTotal, external: procMem.external, summary: formatBytes(totalMem - freeMem) + ' / ' + formatBytes(totalMem) },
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
