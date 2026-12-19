import { googleSearch as runGoogleSearch } from '../../services/google-search.js';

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
function websiteSearchUrl(ctx, query, mode, page) {
  const base = String(ctx.publicUrl || ctx.app.publicBaseUrl || '').replace(/\/+$/, '');
  if (!base) return null;
  try {
    const url = new URL(base);
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return null;
    const params = new URLSearchParams({ type: 'instagram', q: query, mode, page: String(page) });
    return base + '/search?' + params.toString();
  } catch { return null; }
}

export default {
  name: 'igsearch',
  aliases: ['instagramsearch', 'igfind'],
  category: 'SEARCH',
  usage: '<kata kunci> [posts|reels|profiles] [--limit 1-10] [--page 1-20]',
  description: 'Pencarian konten Instagram publik yang terindeks mesin pencari dengan carousel dan halaman Ocarliz.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 20,

  async execute(ctx) {
    const { query, mode, limit, page } = parseArgs(ctx.args || []);
    if (!query) {
      return ctx.reply([
        'Gunakan:',
        '.igsearch kuliner Medan posts',
        '.igsearch review gadget reels',
        '.igsearch coffee shop profiles',
        '.igsearch fashion --limit 5 --page 2',
        '',
        'Hanya konten Instagram publik yang terindeks mesin pencari yang dapat ditemukan.'
      ].join('\n'));
    }

    try {
      await ctx.react('🔎');
      const result = await runGoogleSearch(query, { mode, limit, page });
      if (!Array.isArray(result.results) || result.results.length === 0) {
        return ctx.reply([
          '*INSTAGRAM DISCOVERY*',
          'Tidak ada konten publik terindeks untuk: ' + query,
          'Jenis: ' + mode.toUpperCase(),
          'Provider: ' + (result.meta?.providerUsed || 'tidak tersedia')
        ].join('\n'));
      }

      const currentPage = result.page || page;
      const cards = result.results.slice(0, result.meta?.hasNextPage ? 9 : 10).map((item, index) => {
        const siteUrl = websiteSearchUrl(ctx, query, mode, currentPage);
        const buttons = [];
        if (siteUrl) buttons.push({ type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ INSTAGRAM SEARCH', url: siteUrl });
        buttons.push({ type: 'webview', text: 'Buka Instagram', title: 'INSTAGRAM · PUBLIC RESULT', url: item.url });
        return {
          title: String(item.title || 'Instagram result').slice(0, 60),
          subtitle: String(item.domain || 'instagram.com').slice(0, 60),
          body: [
            String(item.snippet || 'Konten publik ditemukan melalui indeks mesin pencari. Buka sumber untuk melihat konten lengkap.').slice(0, 620),
            '',
            'Jenis: ' + mode.toUpperCase(),
            'Sumber indeks: ' + String(item.source || result.meta?.providerUsed || 'Search').toUpperCase(),
            'Hasil ' + (index + 1) + ' · Halaman ' + currentPage
          ].join('\n'),
          url: item.url,
          imageUrl: item.imageUrl || null,
          buttons,
          footer: 'OCARLIZ BOT · INSTAGRAM DISCOVERY'
        };
      });

      if (result.meta?.hasNextPage) {
        const nextPage = currentPage + 1;
        const siteUrl = websiteSearchUrl(ctx, query, mode, nextPage);
        const buttons = [];
        if (siteUrl) buttons.push({ type: 'webview', text: 'Lanjut di Ocarliz', title: 'OCARLIZ INSTAGRAM SEARCH', url: siteUrl });
        buttons.push({
          type: 'quick_reply',
          text: 'Lanjutkan',
          id: '.igsearch ' + query + ' ' + mode + ' --page ' + nextPage + ' --limit ' + limit
        });
        cards.push({
          title: 'LANJUTKAN PENCARIAN',
          subtitle: 'Halaman ' + nextPage,
          body: 'Lihat konten publik lainnya untuk pencarian *' + query + '*.',
          buttons,
          footer: 'OCARLIZ BOT · NEXT PAGE'
        });
      } else if (cards.length === 1) {
        const siteUrl = websiteSearchUrl(ctx, query, mode, currentPage);
        cards.push({
          title: 'INSTAGRAM DISCOVERY',
          subtitle: 'Pencarian publik',
          body: 'Buka halaman Ocarliz untuk mencari kata kunci atau kategori Instagram lain.',
          buttons: siteUrl ? [{ type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ SEARCH', url: siteUrl }] : [],
          footer: 'OCARLIZ BOT · SEARCH'
        });
      }

      return ctx.carousel({
        title: 'Instagram Discovery',
        body: 'Hasil Instagram publik untuk: *' + query + '*\nJenis: ' + mode.toUpperCase()
          + ' · ' + result.results.length + ' hasil · Halaman ' + currentPage
          + (result.meta?.cacheHit ? ' · cache' : '')
          + '\nGeser kartu untuk membuka ringkasan dan konten.',
        footer: 'OCARLIZ BOT · INSTAGRAM SEARCH',
        cards,
        fallbackText: cards.map(card => card.title + (card.url ? '\n' + card.url : '')).join('\n\n')
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error, query, mode }, 'Instagram search command failed');
      return ctx.reply('Pencarian Instagram gagal: ' + String(error.message || error).slice(0, 500));
    }
  }
};
