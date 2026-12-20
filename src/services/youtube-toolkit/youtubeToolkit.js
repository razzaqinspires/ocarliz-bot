import { EventEmitter } from 'node:events';
import { TtlCache } from './cache.js';
import { DownloadQueue } from './queue.js';
import { YtDlpEngine } from './ytDlpEngine.js';
import { checkBinaries } from './binaryCheck.js';

export class YouTubeToolkit extends EventEmitter {
  constructor({
    engine = 'yt-dlp',
    outputDir = './downloads',
    concurrency = 2,
    cacheTtlMs = 3 * 60_000,
    ytDlpBin = process.env.YT_DLP_BIN || 'yt-dlp',
    ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg',
    cookiesPath = process.env.YOUTUBE_COOKIES || null,
    proxyUrl = process.env.YOUTUBE_PROXY || null,
    maxFileBytes = 50 * 1024 * 1024
  } = {}) {
    super();
    this.outputDir = outputDir;
    this.ytDlpBin = ytDlpBin;
    this.ffmpegBin = ffmpegBin;
    this.maxFileBytes = maxFileBytes;
    this.cache = new TtlCache({ ttlMs: cacheTtlMs });
    this.queue = new DownloadQueue({ concurrency });
    this.engines = {
      'yt-dlp': new YtDlpEngine({ ytDlpBin, cookiesPath, proxyUrl })
    };
    this.defaultEngineName = engine;
    // Avoid EventEmitter's special unhandled "error" behavior when no caller subscribes.
    this.on('error', () => {});
    for (const name of ['queued', 'start', 'retry', 'complete', 'jobError']) {
      this.queue.on(name, event => this.emit(name, event));
    }
  }

  getEngine(name = this.defaultEngineName) {
    const selected = this.engines[name];
    if (!selected) throw new Error('Engine tidak dikenal: "' + name + '". Engine yang tersedia: ' + [...Object.keys(this.engines)].join(', '));
    return selected;
  }

  async doctor() {
    return checkBinaries({ ytDlpBin: this.ytDlpBin, ffmpegBin: this.ffmpegBin });
  }

  async search(query, { limit = 10, page = 1, engine, useCache = true, signal } = {}) {
    const selected = this.getEngine(engine);
    const safeLimit = Math.max(1, Math.min(10, Math.trunc(Number(limit) || 10)));
    const safePage = Math.max(1, Math.min(20, Math.trunc(Number(page) || 1)));
    const key = 'search:' + selected.name + ':' + safePage + ':' + safeLimit + ':' + String(query).trim().toLowerCase();
    if (useCache) {
      const cached = this.cache.get(key);
      if (cached) {
        const restored = cached.items.map(item => item);
        Object.defineProperty(restored, 'hasNextPage', { value: cached.hasNextPage, enumerable: false });
        return restored;
      }
    }
    const found = await selected.search(query, { limit: safeLimit, page: safePage, signal });
    const hasNextPage = found.length > safeLimit;
    const results = found.slice(0, safeLimit);
    Object.defineProperty(results, 'hasNextPage', { value: hasNextPage, enumerable: false });
    if (useCache && results.length) this.cache.set(key, { items: results, hasNextPage });
    return results;
  }

  async getInfo(url, { engine, useCache = true, signal } = {}) {
    const selected = this.getEngine(engine);
    const key = 'info:' + selected.name + ':' + String(url);
    if (useCache) {
      const cached = this.cache.get(key);
      if (cached) return cached;
    }
    const info = await selected.getInfo(url, { signal });
    if (useCache) this.cache.set(key, info, 2 * 60_000);
    return info;
  }

  downloadMp3(url, options = {}) {
    const selected = this.getEngine(options.engine);
    return this.queue.enqueue(async () => {
      const result = await selected.downloadMp3(url, {
        ...options,
        outputDir: options.outputDir || this.outputDir,
        onProgress: progress => this.emit('progress', progress)
      });
      if (result.size > this.maxFileBytes) {
        const fs = await import('node:fs');
        fs.rmSync(result.filePath, { force: true });
        throw new Error('File ' + (result.size / 1048576).toFixed(1) + ' MB melewati batas WhatsApp ' + (this.maxFileBytes / 1048576).toFixed(0) + ' MB.');
      }
      return result;
    }, { type: 'mp3', url, engine: selected.name });
  }

  downloadMp4(url, options = {}) {
    const selected = this.getEngine(options.engine);
    return this.queue.enqueue(async () => {
      const result = await selected.downloadMp4(url, {
        ...options,
        outputDir: options.outputDir || this.outputDir,
        onProgress: progress => this.emit('progress', progress)
      });
      if (result.size > this.maxFileBytes) {
        const fs = await import('node:fs');
        fs.rmSync(result.filePath, { force: true });
        throw new Error('File ' + (result.size / 1048576).toFixed(1) + ' MB melewati batas WhatsApp ' + (this.maxFileBytes / 1048576).toFixed(0) + ' MB.');
      }
      return result;
    }, { type: 'mp4', url, engine: selected.name });
  }
}
