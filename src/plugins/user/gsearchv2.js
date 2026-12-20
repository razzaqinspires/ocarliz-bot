import { googleSearch as runGoogleSearch } from '../../services/google-search.js';
import { buildSearchListButton, consumeSearchListSelection, saveSearchListSelection } from '../../services/search-list-session.js';

function parseOptions(args = []) {
  const tokens = [...args];
  const options = { mode: 'web', provider: 'auto', limit: 7, page: 1 };
  for (let i = 0; i < tokens.length;) {
    const token = String(tokens[i]).toLowerCase();
    if (token === '--provider' && tokens[i + 1]) {
      options.provider = String(tokens[i + 1]).toLowerCase();
      tokens.splice(i, 2);
      continue;
    }
    if (['--limit', '--page'].includes(token) && tokens[i + 1]) {
      const value = Number(tokens[i + 1]);
      options[token.slice(2)] = Number.isFinite(value)
        ? Math.max(1, Math.min(token === '--page' ? 20 : 10, Math.trunc(value)))
        : options[token.slice(2)];
      tokens.splice(i, 2);
      continue;
    }
    if (token === '--news') {
      options.provider = 'news';
      tokens.splice(i, 1);
      continue;
    }
    i += 1;
  }
  return { query: tokens.join(' ').trim(), options };
}
function commandId(ctx, token) {
  return (ctx.prefix || '.') + 'gsearchv2 --open ' + token;
}
function save(ctx, payload) {
  return saveSearchListSelection({ chatId: ctx.chatId, senderId: ctx.senderId, kind: 'google-v2', payload });
}
async function searchAndSend(ctx, query, options) {
  await ctx.react('🔎');
  const result = await runGoogleSearch(query, options);
  if (!Array.isArray(result.results) || result.results.length === 0) {
    const attempts = (result.meta?.attempts || []).map(item =>
      String(item.provider || 'provider').toUpperCase() + ': ' + (item.status === 'error' ? item.message : item.status)
    );
    return ctx.reply([
      '*GOOGLE SEARCH V2*',
      'Belum ada hasil yang dapat dibaca untuk: *' + query + '*',
      'Provider: ' + (attempts.join(' · ') || result.meta?.providerUsed || 'belum tersedia'),
      'Mesin pencari mungkin membatasi permintaan atau mengubah struktur halaman. Coba lagi beberapa saat atau buka Search Studio.'
    ].join('\n'));
  }

  const page = result.page || options.page || 1;
  const hasNextPage = Boolean(result.meta?.hasNextPage && page < 20);
  const visible = result.results.slice(0, hasNextPage ? 9 : 10);
  const rows = visible.map((item, index) => {
    const token = save(ctx, { action: 'item', item, query, options, page, index });
    return {
      header: String(item.domain || item.source || 'Web result').slice(0, 60),
      title: String(item.title || 'Hasil pencarian').slice(0, 24),
      description: String(item.snippet || 'Buka untuk ringkasan lengkap.').replace(/[\r\n]+/g, ' ').slice(0, 72),
      id: commandId(ctx, token)
    };
  });
  if (hasNextPage) {
    const token = save(ctx, { action: 'page', query, options: { ...options, page: page + 1 } });
    rows.push({
      header: 'PENCARIAN BERIKUTNYA',
      title: 'Lihat halaman ' + (page + 1),
      description: 'Ambil hasil web selanjutnya',
      id: commandId(ctx, token)
    });
  }
  const button = buildSearchListButton({
    title: 'Pilih hasil',
    sectionTitle: (options.provider === 'news' ? 'GOOGLE NEWS' : 'GOOGLE SEARCH') + ' · HALAMAN ' + page,
    rows
  });
  return ctx.reply([
    '*GOOGLE SEARCH V2*',
    'Kata kunci: *' + query + '*',
    'Provider: ' + String(result.meta?.providerUsed || options.provider || 'auto').toUpperCase(),
    'Hasil: ' + (result.meta?.count ?? result.results.length) + ' · Halaman: ' + page,
    '',
    'Tekan tombol *Pilih hasil*, lalu pilih judul untuk membaca ringkasan dan membuka sumber.'
  ].join('\n'), {
    nativeButtons: [button],
    cta: false,
    footer: 'OCARLIZ BOT · GOOGLE SEARCH V2'
  });
}

export default {
  name: 'gsearchv2',
  aliases: ['gsv2'],
  category: 'SEARCH',
  usage: '<kata kunci> [--news] [--provider auto|google|ddg|bing|news] [--limit 1-10] [--page 1-20]',
  description: 'Google Search V2 dengan tombol daftar native-flow untuk hasil web dan berita.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 12,

  async execute(ctx) {
    try {
      if (String(ctx.args?.[0] || '').toLowerCase() === '--open') {
        const payload = consumeSearchListSelection({
          token: ctx.args?.[1],
          chatId: ctx.chatId,
          senderId: ctx.senderId,
          kind: 'google-v2'
        });
        if (!payload) return ctx.reply('Pilihan Google Search sudah kedaluwarsa atau bukan berasal dari chat ini. Jalankan .gsearchv2 lagi.');
        if (payload.action === 'page') return searchAndSend(ctx, payload.query, payload.options);
        const item = payload.item || {};
        return ctx.reply([
          '*GOOGLE SEARCH V2 · DETAIL HASIL*',
          'Judul: ' + String(item.title || 'Tidak tersedia'),
          'Domain: ' + String(item.domain || 'Tidak tersedia'),
          'Provider: ' + String(item.source || payload.options?.provider || 'web').toUpperCase(),
          item.publishedAt ? 'Diterbitkan: ' + item.publishedAt : '',
          '',
          String(item.snippet || 'Ringkasan tidak tersedia.').slice(0, 1400)
        ].filter(Boolean).join('\n'), {
          urlButton: item.url ? { text: 'Buka sumber', url: item.url } : undefined,
          footer: 'OCARLIZ BOT · GOOGLE SEARCH'
        });
      }

      const { query, options } = parseOptions(ctx.args || []);
      if (!query) return ctx.reply('Gunakan: .gsearchv2 kata kunci [--news] [--limit 7] [--page 1]');
      return await searchAndSend(ctx, query, options);
    } catch (error) {
      ctx.app.logger?.error?.({ err: error, query: ctx.args?.join(' ') || '' }, 'Google Search V2 failed');
      return ctx.reply('Google Search V2 gagal: ' + String(error.message || error).slice(0, 450));
    }
  }
};
