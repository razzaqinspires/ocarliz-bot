import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  normalizeBitrate, normalizeQuality, normalizeYouTubeUrl
} from './validators.js';

export function parseProgressLine(line = '') {
  const match = String(line).match(/\[download\]\s+(\d+(?:\.\d+)?)%(?:\s+of\s+~?\s*(\S+))?(?:\s+at\s+(\S+))?(?:\s+ETA\s+(\S+))?/i);
  if (!match) return null;
  return {
    percent: Number.parseFloat(match[1]),
    totalSize: match[2] || null,
    speed: match[3] || null,
    eta: match[4] || null,
    raw: String(line).trim()
  };
}

function appendJavaScriptRuntimeArgs(args) {
  const runtime = String(process.env.YT_DLP_JS_RUNTIME ?? 'node').trim();
  const remoteComponents = String(process.env.YT_DLP_REMOTE_COMPONENTS ?? 'ejs:github').trim();
  if (runtime && runtime.toLowerCase() !== 'off') {
    const runtimeArg = runtime === 'node' ? 'node:' + process.execPath : runtime;
    args.push('--js-runtimes', runtimeArg);
  }
  if (remoteComponents && remoteComponents.toLowerCase() !== 'off') {
    args.push('--remote-components', remoteComponents);
  }
  return args;
}

function commonArgs(args, { cookiesPath, proxyUrl } = {}) {
  args.push('--no-warnings', '--no-playlist');
  appendJavaScriptRuntimeArgs(args);
  if (cookiesPath) args.push('--cookies', cookiesPath);
  if (proxyUrl) args.push('--proxy', proxyUrl);
  return args;
}

export function buildSearchArgs(query, {
  limit = 10, page = 1, cookiesPath, proxyUrl
} = {}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) throw new Error('Query pencarian YouTube tidak boleh kosong.');
  if (cleanQuery.length > 200) throw new Error('Query YouTube maksimal 200 karakter.');
  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 10));
  const safePage = Math.min(20, Math.max(1, Number.parseInt(page, 10) || 1));
  const offset = (safePage - 1) * safeLimit;
  const end = offset + safeLimit + 1;
  const args = [
    '--dump-json',
    '--flat-playlist',
    '--skip-download',
    '--no-warnings',
    '--no-progress',
    '--ignore-errors',
    '--playlist-start', String(offset + 1),
    '--playlist-end', String(end)
  ];
  appendJavaScriptRuntimeArgs(args);
  if (cookiesPath) args.push('--cookies', cookiesPath);
  if (proxyUrl) args.push('--proxy', proxyUrl);
  // Keep the target last. spawn() receives an argv array; the query is never shell-expanded.
  args.push('ytsearch' + end + ':' + cleanQuery);
  return args;
}

export function buildMp3Args(url, {
  outputDir = './downloads', bitrate = '192k', embedThumbnail = false,
  cookiesPath, proxyUrl, outputTemplate = '%(title)s [%(id)s].%(ext)s'
} = {}) {
  const safeUrl = normalizeYouTubeUrl(url);
  const args = commonArgs([
    '-x', '--audio-format', 'mp3',
    '--audio-quality', normalizeBitrate(bitrate).replace('k', 'K'),
    '--add-metadata', '--newline',
    '-P', outputDir, '-o', outputTemplate,
    '--print', 'after_move:filepath'
  ], { cookiesPath, proxyUrl });
  if (embedThumbnail) args.push('--embed-thumbnail');
  args.push(safeUrl);
  return args;
}

export function buildMp4Args(url, {
  outputDir = './downloads', quality = '720p',
  cookiesPath, proxyUrl, outputTemplate = '%(title)s [%(id)s].%(ext)s'
} = {}) {
  const safeUrl = normalizeYouTubeUrl(url);
  const safeQuality = normalizeQuality(quality);
  const height = safeQuality === 'best' ? null : Number.parseInt(safeQuality, 10);
  const selector = height
    ? 'bestvideo[height<=' + height + '][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=' + height + ']+bestaudio/best[height<=' + height + ']/best'
    : 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best';
  const args = commonArgs([
    '-f', selector,
    '--merge-output-format', 'mp4',
    '--newline',
    '-P', outputDir, '-o', outputTemplate,
    '--print', 'after_move:filepath'
  ], { cookiesPath, proxyUrl });
  args.push(safeUrl);
  return args;
}

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function normalizeSearchItem(raw = {}) {
  const id = raw.id || null;
  const rawUrl = typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url : null;
  const url = raw.webpage_url || raw.original_url || rawUrl
    || (id ? 'https://www.youtube.com/watch?v=' + id : null);
  const thumbnails = Array.isArray(raw.thumbnails) ? raw.thumbnails.filter(item => item?.url) : [];
  const bestThumbnail = thumbnails.sort((a, b) =>
    (finite(a.width) || 0) * (finite(a.height) || 0) - (finite(b.width) || 0) * (finite(b.height) || 0)
  ).at(-1);
  const views = finite(raw.view_count ?? raw.views);
  return {
    id,
    title: raw.title || 'Tanpa judul',
    url,
    channel: raw.channel || raw.uploader || raw.channel_id || null,
    channelUrl: raw.channel_url || raw.uploader_url || null,
    durationSec: finite(raw.duration ?? raw.duration_seconds),
    viewCount: views,
    views,
    likes: finite(raw.like_count),
    uploadDate: raw.upload_date || null,
    thumbnail: raw.thumbnail || bestThumbnail?.url || null,
    description: String(raw.description || raw.description_snippet || '').trim().slice(0, 1800)
  };
}

function outputPathFrom(stdout, outputDir, prefix) {
  const lines = String(stdout || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const line of lines.reverse()) {
    const candidate = path.resolve(line.replace(/^['"]|['"]$/g, ''));
    if (candidate.startsWith(path.resolve(outputDir) + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  const found = fs.readdirSync(outputDir)
    .filter(name => name.startsWith(prefix))
    .map(name => path.join(outputDir, name))
    .filter(file => fs.existsSync(file) && fs.statSync(file).isFile())
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0] || null;
}

export class YtDlpEngine {
  name = 'yt-dlp';

  constructor({ ytDlpBin = process.env.YT_DLP_BIN || 'yt-dlp', cookiesPath = process.env.YOUTUBE_COOKIES || null, proxyUrl = process.env.YOUTUBE_PROXY || null } = {}) {
    this.ytDlpBin = ytDlpBin;
    this.cookiesPath = cookiesPath;
    this.proxyUrl = proxyUrl;
  }

  run(args, { timeoutMs = 120000, onLine, signal } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        const error = new Error('Proses YouTube dibatalkan.');
        error.noRetry = true;
        reject(error);
        return;
      }
      const child = spawn(this.ytDlpBin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let stdout = '';
      let stderr = '';
      let outBuffer = '';
      let errBuffer = '';
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        error ? reject(error) : resolve(value);
      };
      const onAbort = () => {
        child.kill('SIGTERM');
        const error = new Error('Proses YouTube dibatalkan.');
        error.noRetry = true;
        finish(error);
      };
      const onChunk = (chunk, stream) => {
        const text = chunk.toString();
        if (stream === 'stdout') {
          stdout += text;
          outBuffer += text;
        } else {
          stderr = (stderr + text).slice(-16000);
          errBuffer += text;
        }
        const buffer = stream === 'stdout' ? outBuffer : errBuffer;
        const lines = buffer.split(/\r?\n/);
        const remainder = lines.pop() || '';
        if (stream === 'stdout') outBuffer = remainder;
        else errBuffer = remainder;
        for (const line of lines) {
          try { onLine?.(line); } catch {}
        }
      };
      child.stdout.on('data', chunk => onChunk(chunk, 'stdout'));
      child.stderr.on('data', chunk => onChunk(chunk, 'stderr'));
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        finish(new Error('Proses YouTube melewati batas waktu ' + Math.round(timeoutMs / 1000) + ' detik.'));
      }, timeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });
      child.once('error', error => {
        const wrapped = new Error('Tidak dapat menjalankan ' + this.ytDlpBin + '. Pastikan yt-dlp terpasang dan tersedia di PATH. ' + error.message);
        wrapped.noRetry = true;
        finish(wrapped);
      });
      child.once('close', code => {
        if (outBuffer.trim()) { try { onLine?.(outBuffer); } catch {} }
        if (errBuffer.trim()) { try { onLine?.(errBuffer); } catch {} }
        if (code !== 0) {
          const detail = (stderr || stdout).trim().slice(-1800);
          finish(new Error('yt-dlp keluar dengan kode ' + code + ': ' + (detail || 'Tidak ada detail error.')));
          return;
        }
        finish(null, { stdout, stderr });
      });
    });
  }

  async search(query, { limit = 10, page = 1, signal } = {}) {
    const args = buildSearchArgs(query, {
      limit, page, cookiesPath: this.cookiesPath, proxyUrl: this.proxyUrl
    });
    const { stdout } = await this.run(args, { signal, timeoutMs: 90000 });
    return stdout.split(/\r?\n/).filter(line => line.trim()).map(line => {
      try { return normalizeSearchItem(JSON.parse(line)); } catch { return null; }
    }).filter(item => item?.url);
  }

  async getInfo(url, { signal } = {}) {
    const safeUrl = normalizeYouTubeUrl(url);
    const args = commonArgs(['--dump-single-json', '--skip-download', '--no-progress'], {
      cookiesPath: this.cookiesPath, proxyUrl: this.proxyUrl
    });
    args.push(safeUrl);
    const { stdout } = await this.run(args, { signal, timeoutMs: 90000 });
    const raw = JSON.parse(stdout);
    const normalized = normalizeSearchItem(raw);
    return {
      ...normalized,
      url: raw.webpage_url || safeUrl,
      formatsCount: Array.isArray(raw.formats) ? raw.formats.length : 0,
      availableHeights: [...new Set((raw.formats || []).map(format => format.height).filter(Boolean))].sort((a, b) => b - a)
    };
  }

  async downloadMp3(url, options = {}) {
    const outputDir = path.resolve(options.outputDir || './downloads');
    fs.mkdirSync(outputDir, { recursive: true });
    const jobPrefix = 'ocarliz-' + randomUUID() + '-';
    const outputTemplate = jobPrefix + '%(title).100B [%(id)s].%(ext)s';
    const args = buildMp3Args(url, {
      outputDir, bitrate: options.bitrate || '192k',
      embedThumbnail: Boolean(options.embedThumbnail),
      cookiesPath: options.cookiesPath || this.cookiesPath,
      proxyUrl: options.proxyUrl || this.proxyUrl,
      outputTemplate
    });
    const result = await this.run(args, {
      signal: options.signal, timeoutMs: options.timeoutMs || 15 * 60_000,
      onLine: line => { const progress = parseProgressLine(line); if (progress) options.onProgress?.({ type: 'mp3', url, ...progress }); }
    });
    const { stdout } = result;
    const filePath = outputPathFrom(stdout, outputDir, jobPrefix);
    if (!filePath) throw new Error('File MP3 selesai diunduh tetapi jalur hasil tidak ditemukan.');
    return { engine: this.name, type: 'mp3', url: normalizeYouTubeUrl(url), filePath, size: fs.statSync(filePath).size, outputDir };
  }

  async downloadMp4(url, options = {}) {
    const outputDir = path.resolve(options.outputDir || './downloads');
    fs.mkdirSync(outputDir, { recursive: true });
    const jobPrefix = 'ocarliz-' + randomUUID() + '-';
    const outputTemplate = jobPrefix + '%(title).100B [%(id)s].%(ext)s';
    const args = buildMp4Args(url, {
      outputDir, quality: options.quality || '720p',
      cookiesPath: options.cookiesPath || this.cookiesPath,
      proxyUrl: options.proxyUrl || this.proxyUrl,
      outputTemplate
    });
    const result = await this.run(args, {
      signal: options.signal, timeoutMs: options.timeoutMs || 15 * 60_000,
      onLine: line => { const progress = parseProgressLine(line); if (progress) options.onProgress?.({ type: 'mp4', url, ...progress }); }
    });
    const filePath = outputPathFrom(result.stdout, outputDir, jobPrefix);
    if (!filePath) throw new Error('File MP4 selesai diunduh tetapi jalur hasil tidak ditemukan.');
    return { engine: this.name, type: 'mp4', url: normalizeYouTubeUrl(url), filePath, size: fs.statSync(filePath).size, outputDir };
  }
}
