import fs from 'node:fs';
import { YouTubeService } from '../../services/youtube-service.js';

const yt = new YouTubeService();

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || seconds === '' || !Number.isFinite(Number(seconds))) return 'Tidak diketahui';
  const n = Number(seconds);
  return [Math.floor(n / 3600), Math.floor((n % 3600) / 60), Math.floor(n % 60)]
    .map((value, index) => index === 0 ? String(value) : String(value).padStart(2, '0'))
    .filter((value, index) => index !== 0 || value !== '0').join(':');
}
function formatNumber(value) {
  if (value === null || value === undefined || value === '') return 'Tidak tersedia';
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('id-ID') : 'Tidak tersedia';
}
function formatUploadDate(value) {
  const raw = String(value || '');
  if (!/^\d{8}$/.test(raw)) return 'Tidak tersedia';
  return raw.slice(6, 8) + '-' + raw.slice(4, 6) + '-' + raw.slice(0, 4);
}
function formatSize(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }
function parse(args = []) {
  const tokens = [...args];
  let quality = '720p', bitrate = '192k', limit = 5, page = 1;
  for (let i = 0; i < tokens.length;) {
    const key = String(tokens[i]).toLowerCase();
    if (['--quality', '--bitrate', '--limit', '--page'].includes(key) && tokens[i + 1]) {
      const value = String(tokens[i + 1]);
      if (key === '--quality') quality = value;
      if (key === '--bitrate') bitrate = value;
      if (key === '--limit') limit = Math.max(1, Math.min(10, Number(value) || 5));
      if (key === '--page') page = Math.max(1, Math.min(20, Number(value) || 1));
      tokens.splice(i, 2);
      continue;
    }
    i += 1;
  }
  return { query: tokens.join(' ').trim(), quality, bitrate, limit, page };
}
function websiteSearchUrl(ctx, query, page, videoId = '') {
  const base = String(ctx.publicUrl || ctx.app.publicBaseUrl || '').replace(/\/+$/, '');
  if (!base) return null;
  try {
    const parsed = new URL(base);
    if (['localhost', '127.0.0.1', '::1'].includes(parsed.hostname.toLowerCase())) return null;
    const params = new URLSearchParams({ type: 'youtube', q: query, page: String(page) });
    if (videoId) params.set('video', videoId);
    return base + '/search?' + params.toString();
  } catch { return null; }
}

export default {
  name: 'ytsearch',
  aliases: ['youtube', 'yt', 'ytmp3', 'ytmp4', 'ytinfo', 'ytstatus'],
  category: 'SEARCH',
  commandCategories: {
    ytsearch: 'SEARCH', youtube: 'SEARCH', yt: 'SEARCH',
    ytmp3: 'DOWNLOADER', ytmp4: 'DOWNLOADER', ytinfo: 'DOWNLOADER', ytstatus: 'DOWNLOADER'
  },
  usage: '.ytsearch <kata kunci> [--page 1-20] | .ytinfo <url> | .ytmp3 <url> | .ytmp4 <url>',
  description: 'Cari YouTube dengan metadata lengkap, thumbnail, carousel, dan halaman pencarian Ocarliz.',
  capabilities: ['network', 'media'],
  complexity: 3,
  cooldown: 12,

  async execute(ctx) {
    const command = ctx.serialized.command || ctx.plugin.name;
    try {
      if (command === 'ytstatus') {
        const doctor = await yt.doctor();
        return ctx.reply(
          '*YOUTUBE TOOLKIT*\n'
          + 'yt-dlp: ' + (doctor['yt-dlp']?.available ? 'READY ' + doctor['yt-dlp'].version : 'NOT INSTALLED') + '\n'
          + 'FFmpeg: ' + (doctor.ffmpeg?.available ? 'READY' : 'NOT INSTALLED') + '\n'
          + 'JavaScript runtime: ' + (doctor.javascriptRuntime?.available ? 'READY ' + doctor.javascriptRuntime.version : 'REQUIRES NODE 22+') + '\n'
          + 'EJS remote components: ' + (process.env.YT_DLP_REMOTE_COMPONENTS === 'off' ? 'DISABLED' : 'ENABLED') + '\n'
          + 'Batas file: 50 MB'
        );
      }

      if (['ytsearch', 'youtube', 'yt'].includes(command)) {
        const { query, limit, page } = parse(ctx.args);
        if (!query) return ctx.reply('Gunakan: .ytsearch halo [--limit 5] [--page 2]');
        await ctx.react('🔎');
        const items = await yt.search(query, { limit, page });
        if (!items.length) return ctx.reply('Tidak ditemukan video untuk: ' + query + ' (halaman ' + page + ').');

        const cards = items.slice(0, items.hasNextPage ? 9 : 10).map((video, index) => {
          const siteUrl = websiteSearchUrl(ctx, query, page, video.id);
          const buttons = [];
          if (siteUrl) buttons.push({
            type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ YOUTUBE SEARCH', url: siteUrl
          });
          buttons.push({
            type: 'webview', text: 'Tonton', title: 'YOUTUBE · WATCH', url: video.url
          });
          buttons.push({
            type: 'quick_reply', text: 'Unduh MP3', id: '.ytmp3 ' + video.url
          });

          return {
            title: (index + 1) + '. ' + String(video.title || 'YouTube video').slice(0, 54),
            subtitle: String(video.channel || 'YouTube').slice(0, 60),
            body: [
              'Durasi: ' + formatDuration(video.durationSec),
              'Tayangan: ' + formatNumber(video.views),
              'Disukai: ' + formatNumber(video.likes),
              'Diunggah: ' + formatUploadDate(video.uploadDate),
              '',
              String(video.description || 'Deskripsi video tidak disediakan oleh YouTube.').slice(0, 720)
            ].join('\n'),
            url: video.url,
            imageUrl: video.thumbnail || null,
            buttons,
            footer: 'OCARLIZ BOT · YOUTUBE SEARCH'
          };
        });

        if (items.hasNextPage) {
          const nextPage = page + 1;
          const siteNext = websiteSearchUrl(ctx, query, nextPage);
          const nextButtons = [];
          if (siteNext) nextButtons.push({
            type: 'webview', text: 'Lanjut di Ocarliz', title: 'OCARLIZ YOUTUBE SEARCH', url: siteNext
          });
          nextButtons.push({
            type: 'quick_reply',
            text: 'Lanjutkan',
            id: '.ytsearch ' + query + ' --page ' + nextPage + ' --limit ' + limit
          });
          cards.push({
            title: 'LANJUTKAN PENCARIAN',
            subtitle: 'Halaman ' + nextPage,
            body: 'Lihat video lainnya untuk pencarian *' + query + '*. Tekan Lanjutkan untuk mengambil kumpulan video berikutnya.',
            buttons: nextButtons,
            footer: 'OCARLIZ BOT · NEXT PAGE'
          });
        } else if (cards.length === 1) {
          const siteUrl = websiteSearchUrl(ctx, query, page);
          cards.push({
            title: 'OCARLIZ SEARCH STUDIO',
            subtitle: 'Pencarian video',
            body: 'Buka Search Studio untuk mencari video lain atau melihat detail hasil ini.',
            buttons: siteUrl ? [{ type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ YOUTUBE SEARCH', url: siteUrl }] : [],
            footer: 'OCARLIZ BOT · SEARCH'
          });
        }

        return ctx.carousel({
          title: 'YouTube Search',
          body: 'Halo ' + (ctx.senderName || 'User') + ', hasil YouTube untuk: *' + query + '*\n'
            + items.length + ' video · Halaman ' + page
            + '\nGeser kartu untuk melihat deskripsi, jumlah tayangan, dan aksi video.',
          footer: 'OCARLIZ BOT · YOUTUBE TOOLKIT',
          cards,
          fallbackText: cards.map(card => card.title + (card.url ? '\n' + card.url : '')).join('\n\n')
        });
      }

      const parsed = parse(ctx.args);
      const raw = parsed.query;
      if (!raw) return ctx.reply('Sertakan URL YouTube. Contoh: .ytmp3 https://youtu.be/VIDEO_ID');

      if (command === 'ytinfo') {
        const info = await yt.info(raw);
        return ctx.reply([
          '*YOUTUBE VIDEO INFO*',
          'Judul: ' + info.title,
          'Channel: ' + info.channel,
          'Durasi: ' + formatDuration(info.durationSec),
          'Tayangan: ' + formatNumber(info.views),
          'Disukai: ' + formatNumber(info.likes),
          'Diunggah: ' + formatUploadDate(info.uploadDate),
          'Kualitas tersedia: ' + (info.availableHeights || []).join(', '),
          '',
          String(info.description || 'Deskripsi tidak tersedia.').slice(0, 1400)
        ].join('\n'));
      }

      if (!['ytmp3', 'ytmp4'].includes(command)) {
        return ctx.reply('Perintah tidak dikenal. Gunakan .ytsearch, .ytinfo, .ytmp3, .ytmp4, atau .ytstatus.');
      }

      const type = command === 'ytmp3' ? 'mp3' : 'mp4';
      await ctx.react('⏳');
      await ctx.reply('Permintaan ' + type.toUpperCase() + ' diterima. Unduhan sedang diproses.');
      const result = await yt.download(raw, { type, quality: parsed.quality, bitrate: parsed.bitrate });
      try {
        const payload = type === 'mp3'
          ? { audio: fs.readFileSync(result.filePath), mimetype: 'audio/mpeg', fileName: 'YouTube-' + Date.now() + '.mp3' }
          : { video: fs.readFileSync(result.filePath), mimetype: 'video/mp4', fileName: 'YouTube-' + Date.now() + '.mp4', caption: '*YOUTUBE VIDEO*\nUkuran: ' + formatSize(result.size) };
        await ctx.sock.sendMessage(ctx.chatId, payload, { quoted: ctx.message });
        await ctx.react('✅');
      } finally {
        fs.rmSync(result.filePath, { force: true });
      }
    } catch (error) {
      ctx.app.logger.warn({ err: error, command }, 'YouTube command failed');
      return ctx.reply('YouTube Toolkit: ' + String(error.message || error).slice(0, 900));
    }
  }
};
