import { YouTubeService, normalizeYouTubeUrl } from '../../../services/youtube-service.js';

const youtube = new YouTubeService();

export default {
  id: 'youtube-yt-dlp',
  feature: 'youtube.download',
  version: '1.0.0',

  async execute(input = {}, { signal } = {}) {
    if (!input || typeof input !== 'object') {
      const error = new TypeError('Input YouTube provider harus berupa objek.');
      error.code = 'INVALID_INPUT';
      error.noFallback = true;
      throw error;
    }

    const url = normalizeYouTubeUrl(input.url);
    const type = String(input.type || 'mp4').toLowerCase();
    if (!['mp3', 'mp4'].includes(type)) {
      const error = new Error('Format YouTube tidak didukung. Pilih mp3 atau mp4.');
      error.code = 'INVALID_INPUT';
      error.noFallback = true;
      throw error;
    }

    return youtube.download(url, {
      type,
      quality: input.quality || '720p',
      bitrate: input.bitrate || '192k',
      signal
    });
  }
};
