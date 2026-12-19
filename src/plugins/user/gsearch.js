import { googleSearch as runGoogleSearch } from '../../services/google-search.js';

function parseOptions(args = []) {
  const tokens = [...args];
  const options = { mode: 'web', provider: 'auto', limit: 7 };

  for (let i = 0; i < tokens.length;) {
    const token = String(tokens[i]).toLowerCase();
    if (token === '--provider' && tokens[i + 1]) {
      options.provider = String(tokens[i + 1]).toLowerCase();
      tokens.splice(i, 2);
      continue;
    }
    if (token === '--limit' && tokens[i + 1]) {
      const value = Number(tokens[i + 1]);
      options.limit = Number.isFinite(value) ? Math.max(1, Math.min(10, Math.trunc(value))) : 7;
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

function resultCards(result) {
  const cards = (result.results || []).slice(0, 5).map((item, index) => ({
    title: String(item.title || 'Hasil pencarian').slice(0, 60),
    subtitle: item.domain || 'Web result',
    body: [
      String(item.snippet || 'Buka hasil untuk membaca halaman lengkap.').slice(0, 600),
      '',
      'Sumber: ' + (item.source || result.meta?.providerUsed || 'Web')
    ].join('\n'),
    url: item.url,
    imageUrl: item.domain
      ? 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(item.domain) + '&sz=128'
      : null,
    buttonText: 'Buka halaman',
    footer: 'OCARLIZ BOT · GOOGLE SEARCH'
  }));

  // Native carousel clients expect multiple cards; add a query summary for one-result searches.
  if (cards.length === 1) {
    cards.push({
      title: 'SEARCH SUMMARY',
      subtitle: 'Satu hasil ditemukan',
      body: 'Query: ' + result.query + '\nProvider: ' + (result.meta?.providerUsed || 'auto')
        + '\nDurasi: ' + (result.meta?.durationMs || 0) + ' ms',
      buttons: [{ type: 'quick_reply', text: 'Cari lagi', id: '.gsearch ' + result.query }],
      footer: 'OCARLIZ BOT · SEARCH'
    });
  }
  return cards;
}

export default {
  name: 'gsearch',
  aliases: ['search', 'googlesearch'],
  category: 'SEARCH',
  usage: '<kata kunci> [--provider auto|google|ddg|news] [--news] [--limit 1-10]',
  description: 'Pencarian web Google, DuckDuckGo, dan Google News dengan hasil carousel.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 15,

  async execute(ctx) {
    const { query, options } = parseOptions(ctx.args || []);
    if (!query) {
      return ctx.reply([
        'Contoh penggunaan:',
        '.gsearch berita teknologi Indonesia',
        '.googlesearch AI Indonesia --news',
        '.gsearch teknologi Medan --provider google',
        '.gsearch berita ekonomi --limit 5'
      ].join('\n'));
    }

    try {
      if (typeof runGoogleSearch !== 'function') {
        throw new Error('Modul google-search tidak mengekspor fungsi googleSearch. Perbarui repository dan restart bot.');
      }
      await ctx.react('🔎');
      const result = await runGoogleSearch(query, options);
      if (!Array.isArray(result.results) || result.results.length === 0) {
        return ctx.reply([
          '*WEB SEARCH*',
          'Tidak ada hasil yang dapat ditampilkan untuk: ' + query,
          'Provider: ' + (result.meta?.providerUsed || 'tidak tersedia'),
          'Coba kata kunci atau provider berbeda.'
        ].join('\n'));
      }

      const cards = resultCards(result);
      return ctx.carousel({
        title: 'Google Search',
        body: 'Halo ' + (ctx.senderName || 'User') + ', hasil pencarian untuk: *' + query + '*\n'
          + 'Provider: ' + (result.meta?.providerUsed || 'auto')
          + ' · ' + result.meta.count + ' hasil'
          + (result.meta.cacheHit ? ' · cache' : '')
          + '\nGeser kartu untuk membuka hasil.',
        footer: 'OCARLIZ BOT · GOOGLE SEARCH',
        cards,
        fallbackText: cards.map(card => card.title + '\n' + (card.url || '')).join('\n\n')
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error, query }, 'Google Search command failed');
      return ctx.reply('Google Search gagal: ' + String(error.message || error).slice(0, 500));
    }
  }
};
