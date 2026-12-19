import { googleSearch } from '../../services/google-search.js';

function parseOptions(args) {
  const tokens = [...args];
  const options = { mode: 'web', provider: 'auto', limit: 7 };
  for (let i = 0; i < tokens.length; i += 1) {
    const token = String(tokens[i]).toLowerCase();
    if (token === '--provider' && tokens[i + 1]) { options.provider = String(tokens[++i]).toLowerCase(); tokens.splice(i - 1, 2); i -= 2; }
    else if (token === '--limit' && tokens[i + 1]) { options.limit = Number(tokens[i + 1]); tokens.splice(i, 2); i -= 1; }
    else if (token === '--news') { options.mode = 'web'; options.provider = 'news'; tokens.splice(i, 1); i -= 1; }
  }
  return { options, query: tokens.join(' ').trim() };
}

export default {
  name: 'gsearch',
  aliases: ['search', 'googlesearch', 'igsearch'],
  category: 'SEARCH',
  usage: '<kata kunci> [--provider auto|google|ddg|news] [--limit 1-10]',
  description: 'Pencarian web multi-provider Google, DuckDuckGo, dan Google News; gunakan .igsearch untuk pencarian Instagram.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 15,
  async execute(ctx) {
    const isInstagram = ctx.command === 'igsearch' || ctx.matchedCommand === 'igsearch' || ctx.alias === 'igsearch';
    const { options, query } = parseOptions(ctx.args || []);
    if (!query) return ctx.reply('Contoh penggunaan:\n.gsearch berita teknologi Indonesia\n.gsearch AI Indonesia --news\n.igsearch kuliner Medan posts\n.igsearch kuliner Medan reels\n.igsearch akun kopi profiles');
    if (isInstagram) {
      const modeToken = query.match(/\s+(posts|post|reels|reel|profiles|profile)$/i);
      if (modeToken) {
        options.mode = ({ post: 'posts', reel: 'reels', profile: 'profiles' })[modeToken[1].toLowerCase()] || modeToken[1].toLowerCase();
        const clean = query.slice(0, modeToken.index).trim();
        if (!clean) return ctx.reply('Masukkan kata kunci sebelum mode posts/reels/profiles.');
        const result = await googleSearch(clean, { ...options, mode: options.mode });
        return ctx.reply(formatResults(result, 'instagram'));
      }
      options.mode = 'posts';
    }
    const result = await googleSearch(query, options);
    return ctx.reply(formatResults(result, isInstagram ? 'instagram' : 'web'));
  }
};

function formatResults(result, kind) {
  const title = kind === 'instagram' ? 'INSTAGRAM DISCOVERY' : 'WEB SEARCH';
  if (!result.results.length) return '*' + title + '*\nTidak ada hasil yang dapat ditampilkan. Coba kata kunci lain atau provider berbeda.\nProvider: ' + (result.meta.providerUsed || 'tidak tersedia');
  const lines = ['*' + title + '*', 'Query: ' + result.query, 'Provider: ' + (result.meta.providerUsed || 'tidak ditemukan') + (result.meta.cacheHit ? ' • cache' : '')];
  result.results.forEach((item, index) => {
    const snippet = item.snippet ? '\n' + item.snippet.slice(0, 170) : '';
    lines.push('\n' + (index + 1) + '. *' + item.title.slice(0, 120) + '*\n' + item.url + snippet);
  });
  lines.push('\nHasil: ' + result.meta.count + ' • ' + result.meta.durationMs + ' ms');
  return lines.join('\n');
}
