import { googleSearch as runGoogleSearch } from '../../services/google-search.js';

function parseArgs(args = []) {
  const tokens = [...args];
  let mode = 'posts';
  let limit = 7;
  for (let i = 0; i < tokens.length;) {
    const token = String(tokens[i]).toLowerCase();
    if (['posts', 'post', 'reels', 'reel', 'profiles', 'profile'].includes(token)) {
      mode = ({ post: 'posts', reel: 'reels', profile: 'profiles' })[token] || token;
      tokens.splice(i, 1);
      continue;
    }
    if (token === '--limit' && tokens[i + 1]) {
      const value = Number(tokens[i + 1]);
      limit = Number.isFinite(value) ? Math.max(1, Math.min(10, Math.trunc(value))) : 7;
      tokens.splice(i, 2);
      continue;
    }
    i += 1;
  }
  return { query: tokens.join(' ').trim(), mode, limit };
}

export default {
  name: 'igsearch',
  aliases: ['instagramsearch', 'igfind'],
  category: 'SEARCH',
  usage: '<kata kunci> [posts|reels|profiles] [--limit 1-10]',
  description: 'Pencarian konten Instagram publik yang terindeks mesin pencari; hasil ditampilkan dalam carousel.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 20,

  async execute(ctx) {
    const { query, mode, limit } = parseArgs(ctx.args || []);
    if (!query) {
      return ctx.reply([
        'Gunakan:',
        '.igsearch kuliner Medan posts',
        '.igsearch review gadget reels',
        '.igsearch coffee shop profiles',
        '.igsearch fashion --limit 5',
        '',
        'Hanya konten Instagram publik yang terindeks mesin pencari yang dapat ditemukan.'
      ].join('\n'));
    }

    try {
      if (typeof runGoogleSearch !== 'function') {
        throw new Error('Modul search tidak mengekspor fungsi yang diperlukan. Perbarui repository dan restart bot.');
      }
      await ctx.react('🔎');
      const result = await runGoogleSearch(query, { mode, limit });
      if (!Array.isArray(result.results) || result.results.length === 0) {
        return ctx.reply([
          '*INSTAGRAM DISCOVERY*',
          'Tidak ada konten publik terindeks untuk: ' + query,
          'Jenis: ' + mode.toUpperCase(),
          'Provider: ' + (result.meta?.providerUsed || 'tidak tersedia')
        ].join('\n'));
      }

      const cards = result.results.slice(0, 5).map((item, index) => ({
        title: String(item.title || 'Instagram result').slice(0, 60),
        subtitle: item.domain || 'instagram.com',
        body: [
          String(item.snippet || 'Konten publik ditemukan melalui indeks mesin pencari.').slice(0, 580),
          '',
          'Kategori: ' + mode.toUpperCase(),
          'Sumber: ' + (item.source || result.meta?.providerUsed || 'Search')
        ].join('\n'),
        url: item.url,
        imageUrl: 'https://www.google.com/s2/favicons?domain=instagram.com&sz=128',
        buttonText: 'Buka Instagram',
        footer: 'OCARLIZ BOT · INSTAGRAM DISCOVERY'
      }));

      if (cards.length === 1) {
        cards.push({
          title: 'SEARCH SUMMARY',
          subtitle: 'Satu konten ditemukan',
          body: 'Query: ' + query + '\nJenis: ' + mode.toUpperCase()
            + '\nProvider: ' + (result.meta?.providerUsed || 'auto'),
          buttons: [{ type: 'quick_reply', text: 'Cari lagi', id: '.igsearch ' + query + ' ' + mode }],
          footer: 'OCARLIZ BOT · INSTAGRAM SEARCH'
        });
      }

      return ctx.carousel({
        title: 'Instagram Discovery',
        body: 'Hasil Instagram publik untuk: *' + query + '*\nJenis: ' + mode.toUpperCase()
          + ' · ' + result.results.length + ' hasil'
          + (result.meta?.cacheHit ? ' · cache' : '')
          + '\nGeser kartu untuk membuka konten.',
        footer: 'OCARLIZ BOT · INSTAGRAM SEARCH',
        cards,
        fallbackText: cards.map(card => card.title + '\n' + (card.url || '')).join('\n\n')
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error, query, mode }, 'Instagram search command failed');
      return ctx.reply('Pencarian Instagram gagal: ' + String(error.message || error).slice(0, 500));
    }
  }
};
