function parseOptions(args) {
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
      const requestedLimit = Number(tokens[i + 1]);
      options.limit = Number.isFinite(requestedLimit)
        ? Math.max(1, Math.min(10, Math.trunc(requestedLimit)))
        : 7;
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

  return { options, query: tokens.join(' ').trim() };
}

export default {
  name: 'gsearch',
  aliases: ['search', 'googlesearch'],
  category: 'SEARCH',
  usage: '<kata kunci> [--provider auto|google|ddg|news] [--limit 1-10]',
  description: 'Pencarian web multi-provider Google, DuckDuckGo, dan Google News.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 15,

  async execute(ctx) {
    const { options, query } = parseOptions(ctx.args || []);

    if (!query) {
      return ctx.reply([
        'Contoh penggunaan:',
        '.gsearch berita teknologi Indonesia',
        '.gsearch AI Indonesia --news',
        '.gsearch teknologi Medan --provider google',
        '.igsearch kuliner Medan posts',
        '.igsearch kuliner Medan reels',
        '.igsearch akun kopi profiles'
      ].join('\n'));
    }

    const result = await googleSearch(query, options);
    return ctx.reply(formatResults(result));
  }
};

function formatResults(result) {
  const title = '*WEB SEARCH*';
  if (!Array.isArray(result?.results) || result.results.length === 0) {
    return [
      title,
      'Tidak ada hasil yang dapat ditampilkan. Coba kata kunci lain atau provider berbeda.',
      'Provider: ' + (result?.meta?.providerUsed || 'tidak tersedia')
    ].join('\n');
  }

  const lines = [
    title,
    'Query: ' + result.query,
    'Provider: ' + (result.meta?.providerUsed || 'tidak ditemukan')
      + (result.meta?.cacheHit ? ' • cache' : '')
  ];

  result.results.forEach((item, index) => {
    const snippet = item.snippet ? '\n' + String(item.snippet).slice(0, 170) : '';
    lines.push(
      '\n' + (index + 1) + '. *' + String(item.title || 'Tanpa judul').slice(0, 120) + '*\n'
      + item.url + snippet
    );
  });

  lines.push(
    '\nHasil: ' + (result.meta?.count ?? result.results.length)
    + ' • ' + (result.meta?.durationMs ?? 0) + ' ms'
  );
  return lines.join('\n');
}
