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
      const result = await googleSearch(query, { mode, limit });
      if (!result.results.length) return ctx.reply('*INSTAGRAM DISCOVERY*\nTidak ada hasil terindeks. Coba kata kunci lebih spesifik.\nProvider: ' + (result.meta.providerUsed || 'tidak tersedia'));
      const lines = ['*INSTAGRAM DISCOVERY*', 'Mode: ' + mode.toUpperCase(), 'Query: ' + query, 'Provider: ' + (result.meta.providerUsed || 'tidak ditemukan') + (result.meta.cacheHit ? ' • cache' : '')];
      result.results.forEach((item, index) => lines.push('\n' + (index + 1) + '. *' + item.title.slice(0, 120) + '*\n' + item.url + (item.snippet ? '\n' + item.snippet.slice(0, 160) : '')));
      lines.push('\nHasil: ' + result.meta.count + ' • ' + result.meta.durationMs + ' ms');
      return ctx.reply(lines.join('\n'));
    } catch (error) {
      return ctx.reply('Pencarian Instagram gagal: ' + error.message);
    }
  }
};
