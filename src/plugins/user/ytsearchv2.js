import { YouTubeService, normalizeYouTubeUrl } from '../../services/youtube-service.js';
import { buildSearchListButton, consumeSearchListSelection, saveSearchListSelection } from '../../services/search-list-session.js';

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
function parse(args = []) {
  const tokens = [...args];
  let limit = 7, page = 1;
  for (let i = 0; i < tokens.length;) {
    const key = String(tokens[i]).toLowerCase();
    if (['--limit', '--page'].includes(key) && tokens[i + 1]) {
      const value = Number(tokens[i + 1]);
      if (Number.isFinite(value)) {
        if (key === '--limit') limit = Math.max(1, Math.min(10, Math.trunc(value)));
        else page = Math.max(1, Math.min(20, Math.trunc(value)));
      }
      tokens.splice(i, 2);
      continue;
    }
    i += 1;
  }
  return { query: tokens.join(' ').trim(), limit, page };
}
function commandId(ctx, token) {
  return (ctx.prefix || '.') + 'ytsearchv2 --open ' + token;
}
function save(ctx, payload) {
  return saveSearchListSelection({ chatId: ctx.chatId, senderId: ctx.senderId, kind: 'youtube-v2', payload });
}
async function searchAndSend(ctx, query, { limit, page }) {
  await ctx.react('🔎');
  const items = await yt.search(query, { limit, page });
  if (!Array.isArray(items) || !items.length) {
    return ctx.reply([
      '*YOUTUBE SEARCH V2*',
      'Tidak ditemukan hasil untuk: ' + query,
      'Halaman: ' + page,
      'Periksa ketersediaan yt-dlp dengan perintah .ytstatus.'
    ].join('\n'));
  }

  const hasNextPage = Boolean(items.hasNextPage && page < 20);
  const visible = items.slice(0, hasNextPage ? 9 : 10);
  const rows = visible.map((video, index) => {
    let url = '';
    try { url = normalizeYouTubeUrl(video.url); } catch { url = ''; }
    const token = save(ctx, { action: 'item', item: { ...video, url }, query, limit, page, index });
    return {
      header: String(video.channel || 'YouTube').slice(0, 60),
      title: String(video.title || 'Video YouTube').slice(0, 24),
      description: formatDuration(video.durationSec) + ' · ' + formatNumber(video.views) + ' views',
      id: commandId(ctx, token)
    };
  }).filter(row => row.id && row.title);

  if (hasNextPage) {
    const token = save(ctx, { action: 'page', query, limit, page: page + 1 });
    rows.push({
      header: 'PENCARIAN BERIKUTNYA',
      title: 'Lihat halaman ' + (page + 1),
      description: 'Ambil hasil YouTube berikutnya',
      id: commandId(ctx, token)
    });
  }

  if (!rows.length) return ctx.reply('YouTube mengembalikan hasil yang tidak dapat ditampilkan. Coba kata kunci lain.');
  const button = buildSearchListButton({
    title: 'Pilih video',
    sectionTitle: 'YOUTUBE · HALAMAN ' + page,
    rows
  });
  return ctx.reply([
    '*YOUTUBE SEARCH V2*',
    'Kata kunci: *' + query + '*',
    'Hasil: ' + items.length + ' · Halaman: ' + page,
    '',
    'Tekan tombol *Pilih video*, lalu pilih judul untuk melihat detail, membuka video, atau mengunduh audio/video.'
  ].join('\n'), {
    nativeButtons: [button],
    cta: false,
    footer: 'OCARLIZ BOT · YOUTUBE SEARCH V2'
  });
}

export default {
  name: 'ytsearchv2',
  aliases: ['ytsv2'],
  category: 'SEARCH',
  usage: '<kata kunci> [--limit 1-10] [--page 1-20]',
  description: 'YouTube Search V2 dengan tombol daftar native-flow dan detail hasil terpilih.',
  capabilities: ['network', 'media'],
  complexity: 3,
  cooldown: 12,

  async execute(ctx) {
    try {
      if (String(ctx.args?.[0] || '').toLowerCase() === '--open') {
        const payload = consumeSearchListSelection({
          token: ctx.args?.[1],
          chatId: ctx.chatId,
          senderId: ctx.senderId,
          kind: 'youtube-v2'
        });
        if (!payload) return ctx.reply('Pilihan YouTube sudah kedaluwarsa atau bukan berasal dari chat ini. Jalankan .ytsearchv2 lagi.');
        if (payload.action === 'page') return searchAndSend(ctx, payload.query, payload);
        const video = payload.item;
        if (!video?.url) return ctx.reply('Tautan video tidak valid atau sudah tidak tersedia.');
        const prefix = ctx.prefix || '.';
        return ctx.reply([
          '*YOUTUBE SEARCH V2 · DETAIL VIDEO*',
          'Judul: ' + String(video.title || 'Tidak tersedia'),
          'Channel: ' + String(video.channel || 'Tidak tersedia'),
          'Durasi: ' + formatDuration(video.durationSec),
          'Tayangan: ' + formatNumber(video.views),
          'Disukai: ' + formatNumber(video.likes),
          'Diunggah: ' + formatUploadDate(video.uploadDate),
          '',
          String(video.description || 'Deskripsi tidak tersedia.').slice(0, 1200)
        ].join('\n'), {
          urlButton: { text: 'Tonton video', url: video.url },
          quickReplies: [
            { text: 'Unduh MP3', id: prefix + 'ytmp3 ' + video.url },
            { text: 'Unduh MP4', id: prefix + 'ytmp4 ' + video.url }
          ],
          footer: 'OCARLIZ BOT · YOUTUBE TOOLKIT'
        });
      }

      const { query, limit, page } = parse(ctx.args || []);
      if (!query) return ctx.reply('Gunakan: .ytsearchv2 kata kunci [--limit 7] [--page 1]');
      return await searchAndSend(ctx, query, { limit, page });
    } catch (error) {
      ctx.app.logger?.error?.({ err: error, query: ctx.args?.join(' ') || '' }, 'YouTube Search V2 failed');
      return ctx.reply('YouTube Search V2 gagal: ' + String(error.message || error).slice(0, 450));
    }
  }
};
