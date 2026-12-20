import { googleSearch as runGoogleSearch } from '../../services/google-search.js';
import { buildSearchListButton, consumeSearchListSelection, saveSearchListSelection } from '../../services/search-list-session.js';

function parseArgs(args = []) {
  const tokens = [...args];
  let mode = 'posts', limit = 7, page = 1;
  for (let i = 0; i < tokens.length;) {
    const token = String(tokens[i]).toLowerCase();
    if (['posts', 'post', 'reels', 'reel', 'profiles', 'profile'].includes(token)) {
      mode = ({ post: 'posts', reel: 'reels', profile: 'profiles' })[token] || token;
      tokens.splice(i, 1);
      continue;
    }
    if (['--limit', '--page'].includes(token) && tokens[i + 1]) {
      const value = Number(tokens[i + 1]);
      if (Number.isFinite(value)) {
        if (token === '--limit') limit = Math.max(1, Math.min(10, Math.trunc(value)));
        else page = Math.max(1, Math.min(20, Math.trunc(value)));
      }
      tokens.splice(i, 2);
      continue;
    }
    i += 1;
  }
  return { query: tokens.join(' ').trim(), mode, limit, page };
}
function commandId(ctx, token) {
  return (ctx.prefix || '.') + 'igsearchv2 --open ' + token;
}
function save(ctx, payload) {
  return saveSearchListSelection({ chatId: ctx.chatId, senderId: ctx.senderId, kind: 'instagram-v2', payload });
}
async function searchAndSend(ctx, query, { mode, limit, page }) {
  await ctx.react('🔎');
  const result = await runGoogleSearch(query, { mode, limit, page });
  if (!Array.isArray(result.results) || result.results.length === 0) {
    return ctx.reply([
      '*INSTAGRAM DISCOVERY V2*',
      'Tidak ada konten publik terindeks untuk: ' + query,
      'Jenis: ' + mode.toUpperCase(),
      'Provider: ' + (result.meta?.providerUsed || 'tidak tersedia'),
      'Catatan: hasil bergantung pada indeks publik mesin pencari; ini bukan pencarian internal Instagram.'
    ].join('\n'));
  }

  const currentPage = result.page || page;
  const hasNextPage = Boolean(result.meta?.hasNextPage && currentPage < 20);
  const visible = result.results.slice(0, hasNextPage ? 9 : 10);
  const rows = visible.map((item, index) => {
    const token = save(ctx, { action: 'item', item, query, mode, limit, page: currentPage, index });
    return {
      header: String(item.domain || 'instagram.com').slice(0, 60),
      title: String(item.title || 'Instagram result').slice(0, 24),
      description: String(item.snippet || 'Buka untuk melihat konten publik.').replace(/[\r\n]+/g, ' ').slice(0, 72),
      id: commandId(ctx, token)
    };
  });
  if (hasNextPage) {
    const token = save(ctx, { action: 'page', query, mode, limit, page: currentPage + 1 });
    rows.push({
      header: 'PENCARIAN BERIKUTNYA',
      title: 'Lihat halaman ' + (currentPage + 1),
      description: 'Ambil hasil Instagram berikutnya',
      id: commandId(ctx, token)
    });
  }
  const button = buildSearchListButton({
    title: 'Pilih konten',
    sectionTitle: 'INSTAGRAM · ' + mode.toUpperCase() + ' · ' + currentPage,
    rows
  });
  return ctx.reply([
    '*INSTAGRAM DISCOVERY V2*',
    'Kata kunci: *' + query + '*',
    'Jenis: ' + mode.toUpperCase(),
    'Hasil: ' + (result.meta?.count ?? result.results.length) + ' · Halaman: ' + currentPage,
    '',
    'Tekan tombol *Pilih konten*, lalu pilih judul untuk melihat ringkasan dan membuka Instagram.'
  ].join('\n'), {
    nativeButtons: [button],
    cta: false,
    footer: 'OCARLIZ BOT · INSTAGRAM SEARCH V2'
  });
}

export default {
  name: 'igsearchv2',
  aliases: ['igsv2'],
  category: 'SEARCH',
  usage: '<kata kunci> [posts|reels|profiles] [--limit 1-10] [--page 1-20]',
  description: 'Instagram Discovery V2 dengan tombol daftar native-flow untuk konten publik.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 15,

  async execute(ctx) {
    try {
      if (String(ctx.args?.[0] || '').toLowerCase() === '--open') {
        const payload = consumeSearchListSelection({
          token: ctx.args?.[1],
          chatId: ctx.chatId,
          senderId: ctx.senderId,
          kind: 'instagram-v2'
        });
        if (!payload) return ctx.reply('Pilihan Instagram sudah kedaluwarsa atau bukan berasal dari chat ini. Jalankan .igsearchv2 lagi.');
        if (payload.action === 'page') return searchAndSend(ctx, payload.query, payload);
        const item = payload.item || {};
        return ctx.reply([
          '*INSTAGRAM DISCOVERY V2 · DETAIL*',
          'Judul: ' + String(item.title || 'Tidak tersedia'),
          'Jenis: ' + String(payload.mode || 'posts').toUpperCase(),
          'Domain: ' + String(item.domain || 'instagram.com'),
          'Sumber indeks: ' + String(item.source || 'Search').toUpperCase(),
          '',
          String(item.snippet || 'Ringkasan tidak tersedia.').slice(0, 1200)
        ].join('\n'), {
          urlButton: item.url ? { text: 'Buka Instagram', url: item.url } : undefined,
          footer: 'OCARLIZ BOT · INSTAGRAM DISCOVERY'
        });
      }

      const { query, mode, limit, page } = parseArgs(ctx.args || []);
      if (!query) return ctx.reply('Gunakan: .igsearchv2 kuliner Medan posts [--limit 7] [--page 1]');
      return await searchAndSend(ctx, query, { mode, limit, page });
    } catch (error) {
      ctx.app.logger?.error?.({ err: error, query: ctx.args?.join(' ') || '' }, 'Instagram Search V2 failed');
      return ctx.reply('Instagram Search V2 gagal: ' + String(error.message || error).slice(0, 450));
    }
  }
};
