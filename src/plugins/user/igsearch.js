import { googleSearch } from '../../services/google-search.js';

export default {
  name: 'igsearch',
  aliases: ['instagramsearch', 'igfind'],
  category: 'SEARCH',
  usage: '<kata kunci> [posts|reels|profiles] [--limit 1-10]',
  description: 'Menemukan postingan, reels, dan profil Instagram yang terindeks secara publik melalui Google dan DuckDuckGo.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 20,
  async execute(ctx) {
    const args = [...(ctx.args || [])];
    let mode = 'posts', limit = 7;
    for (let i = 0; i < args.length; i += 1) {
      const token = String(args[i]).toLowerCase();
      if (['posts','post','reels','reel','profiles','profile'].includes(token)) {
        mode = ({ post: 'posts', reel: 'reels', profile: 'profiles' })[token] || token;
        args.splice(i, 1); i -= 1;
      } else if (token === '--limit' && args[i + 1]) {
        limit = Number(args[i + 1]); args.splice(i, 2); i -= 1;
      }
    }
    const query = args.join(' ').trim();
    if (!query) return ctx.reply('Gunakan:\n.igsearch kuliner Medan posts\n.igsearch review gadget reels\n.igsearch coffee shop profiles\n\nCatatan: hanya konten Instagram publik yang terindeks mesin pencari yang dapat ditemukan.');
    try {
      await ctx.react('🔎');
      const result = await googleSearch(query, { mode, limit });
      if (!result.results?.length) {
        return ctx.reply('*INSTAGRAM DISCOVERY*\\nTidak ada hasil terindeks untuk query ini. Coba kata kunci lebih spesifik.\\nProvider: ' + (result.meta?.providerUsed || 'tidak tersedia'));
      }

      const cards = result.results.slice(0, 5).map(item => ({
        title: item.title || 'Instagram result',
        subtitle: item.domain || 'instagram.com',
        body: item.snippet || 'Konten publik yang ditemukan melalui indeks mesin pencari.',
        url: item.url,
        imageUrl: 'https://www.google.com/s2/favicons?domain=instagram.com&sz=128',
        buttonText: 'Buka Instagram',
        footer: 'OCARLIZ BOT · INSTAGRAM DISCOVERY'
      }));

      return ctx.carousel({
        title: 'Instagram Discovery',
        body: 'Hasil Instagram publik untuk: ' + query + '\\nJenis: ' + mode.toUpperCase()
          + ' · Provider: ' + (result.meta?.providerUsed || 'auto')
          + (result.meta?.cacheHit ? ' · cache' : ''),
        footer: 'OCARLIZ BOT · INSTAGRAM SEARCH',
        cards
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error }, 'Instagram search command failed');
      return ctx.reply('Pencarian Instagram gagal: ' + String(error.message || error).slice(0, 500));
    }
  }
};
