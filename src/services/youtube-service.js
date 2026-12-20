import path from 'node:path';
import { YouTubeToolkit, normalizeYouTubeUrl } from './youtube-toolkit/index.js';

const DEFAULT_OUTPUT_DIR = path.resolve(process.cwd(), 'data', 'downloads', 'youtube');

export { normalizeYouTubeUrl };

export class YouTubeService {
  constructor({
    outputDir = DEFAULT_OUTPUT_DIR,
    maxFileBytes = 50 * 1024 * 1024,
    concurrency = 2,
    ytDlpBin = process.env.YT_DLP_BIN || 'yt-dlp',
    ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg',
    cookiesPath = process.env.YOUTUBE_COOKIES || null,
    proxyUrl = process.env.YOUTUBE_PROXY || null
  } = {}) {
    this.toolkit = new YouTubeToolkit({
      engine: 'yt-dlp',
      outputDir,
      maxFileBytes,
      concurrency,
      ytDlpBin,
      ffmpegBin,
      cookiesPath,
      proxyUrl
    });
  }

  async search(query, options = {}) {
    return this.toolkit.search(query, {
      limit: options.limit || 5,
      page: options.page || 1,
      useCache: options.useCache !== false,
      signal: options.signal
    });
  }

  async info(url, options = {}) {
    const info = await this.toolkit.getInfo(url, options);
    return {
      ...info,
      views: info.viewCount ?? info.views ?? null,
      likes: info.likes ?? null
    };
  }

  async download(url, { type = 'mp3', quality = '720p', bitrate = '192k', ...options } = {}) {
    const normalized = normalizeYouTubeUrl(url);
    if (type === 'mp3') {
      return this.toolkit.downloadMp3(normalized, { ...options, bitrate });
    }
    if (type === 'mp4') {
      return this.toolkit.downloadMp4(normalized, { ...options, quality });
    }
    throw new Error('Format tidak didukung. Gunakan mp3 atau mp4.');
  }

  async doctor() {
    const result = await this.toolkit.doctor();
    return {
      'yt-dlp': result.ytDlp,
      ffmpeg: result.ffmpeg
    };
  }
}
