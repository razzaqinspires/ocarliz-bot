import { googleSearch as runGoogleSearch } from '../../services/google-search.js';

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
      options[token.slice(2)] = Number.isFinite(value) ? Math.max(1, Math.min(token === '--page' ? 20 : 10, Math.trunc(value))) : options[token.slice(2)];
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

function websiteSearchUrl(ctx, query, page, provider) {
  const base = String(ctx.publicUrl || ctx.app.publicBaseUrl || '').replace(/\/+$/, '');
  if (!base) return null;
  try {
    const url = new URL(base);
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return null;
    const params = new URLSearchParams({ type: provider === 'news' ? 'news' : 'google', q: query, page: String(page) });
    if (provider !== 'auto' && provider !== 'news') params.set('provider', provider);
    return base + '/search?' + params.toString();
  } catch { return null; }
}

function resultCard(ctx, item, result, query, page, index, provider) {
  const siteUrl = websiteSearchUrl(ctx, query, page, provider);
  const buttons = [];
  if (siteUrl) buttons.push({ type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ SEARCH', url: siteUrl });
  buttons.push({ type: 'webview', text: 'Buka sumber', title: 'Hasil pencarian', url: item.url });
  return {
    title: String(item.title || 'Hasil pencarian').slice(0, 60),
    subtitle: String(item.domain || 'Web result').slice(0, 60),
    body: [
      String(item.snippet || 'Ringkasan belum tersedia. Buka halaman sumber untuk membaca informasi lengkap.').slice(0, 650),
      '',
      'Sumber: ' + String(item.source || result.meta?.providerUsed || 'Web').toUpperCase(),
      item.publishedAt ? 'Diterbitkan: ' + item.publishedAt : '',
      'Hasil ' + (index + 1) + ' · Halaman ' + page
    ].filter(Boolean).join('\n'),
    url: item.url,
    imageUrl: item.imageUrl || null,
    buttons,
    footer: 'OCARLIZ BOT · GOOGLE SEARCH'
  };
}

export default {
  name: 'gsearch',
  aliases: ['search', 'googlesearch'],
  category: 'SEARCH',
  usage: '<kata kunci> [--news] [--provider auto|google|ddg|bing|news] [--limit 1-10] [--page 1-20]',
  description: 'Pencarian web Google, DuckDuckGo, Bing, dan Google News dengan carousel serta halaman pencarian Ocarliz.',
  capabilities: ['network'],
  complexity: 3,
  cooldown: 15,

  async execute(ctx) {
    const { query, options } = parseOptions(ctx.args || []);
    if (!query) {
      return ctx.reply([
        'Contoh penggunaan:',
        '.gsearch halo',
        '.gsearch berita teknologi Indonesia --news',
        '.gsearch teknologi Medan --provider google',
        '.gsearch teknologi --limit 5 --page 2'
      ].join('\n'));
    }

    try {
      await ctx.react('🔎');
      const result = await runGoogleSearch(query, options);
      if (!Array.isArray(result.results) || result.results.length === 0) {
        const siteUrl = websiteSearchUrl(ctx, query, options.page, options.provider);
        const attempts = (result.meta?.attempts || []).map(item =>
          item.provider.toUpperCase() + ': ' + (item.status === 'error' ? item.message : item.status)
        );
        const lines = [
          '*GOOGLE SEARCH*',
          'Belum ada hasil organik yang berhasil dibaca untuk: *' + query + '*',
          'Provider dicoba: ' + (attempts.join(' · ') || 'belum ada respons'),
          'Ini tidak selalu berarti hasil pencarian kosong; mesin pencari mungkin membatasi permintaan atau mengubah struktur halaman.'
        ];
        if (siteUrl) lines.push('', 'Pencarian melalui situs Ocarliz:', siteUrl);
        return ctx.reply(lines.join('\n'));
      }

      const page = result.page || options.page;
      const cards = result.results.slice(0, result.meta?.hasNextPage ? 9 : 10).map((item, index) =>
        resultCard(ctx, item, result, query, page, index, options.provider)
      );
      if (result.meta?.hasNextPage) {
        const nextPage = page + 1;
        const siteUrl = websiteSearchUrl(ctx, query, nextPage, options.provider);
        const nextButtons = [];
        if (siteUrl) nextButtons.push({ type: 'webview', text: 'Lanjut di Ocarliz', title: 'OCARLIZ SEARCH', url: siteUrl });
        nextButtons.push({
          type: 'quick_reply',
          text: 'Lanjutkan',
          id: '.gsearch ' + query + ' --page ' + nextPage + ' --limit ' + options.limit
            + (options.provider === 'news' ? ' --news' : options.provider !== 'auto' ? ' --provider ' + options.provider : '')
        });
        cards.push({
          title: 'LANJUTKAN PENCARIAN',
          subtitle: 'Halaman ' + nextPage,
          body: 'Masih ingin melihat hasil lain? Lanjutkan pencarian *' + query + '* ke halaman berikutnya.',
          buttons: nextButtons,
          footer: 'OCARLIZ BOT · NEXT PAGE'
        });
      } else if (cards.length === 1) {
        const siteUrl = websiteSearchUrl(ctx, query, page, options.provider);
        cards.push({
          title: 'PENCARIAN DI OCARLIZ',
          subtitle: 'Hasil terpilih',
          body: 'Buka halaman pencarian Ocarliz untuk melihat hasil dan mencari kata kunci lain.',
          buttons: siteUrl ? [{ type: 'webview', text: 'Buka Ocarliz', title: 'OCARLIZ SEARCH', url: siteUrl }] : [],
          footer: 'OCARLIZ BOT · SEARCH'
        });
      }

      return ctx.carousel({
        title: 'Google Search',
        body: 'Halo ' + (ctx.senderName || 'User') + ', hasil pencarian untuk: *' + query + '*\n'
          + 'Provider: ' + (result.meta?.providerUsed || 'auto')
          + ' · ' + result.meta.count + ' hasil · Halaman ' + page
          + (result.meta.cacheHit ? ' · cache' : '')
          + '\nGeser kartu untuk membaca ringkasan dan membuka sumber di dalam WhatsApp.',
        footer: 'OCARLIZ BOT · GOOGLE SEARCH',
        cards,
        fallbackText: cards.map(card => card.title + (card.url ? '\n' + card.url : '')).join('\n\n')
      });
    } catch (error) {
      ctx.app.logger.warn({ err: error, query }, 'Google Search command failed');
      return ctx.reply('Google Search gagal: ' + String(error.message || error).slice(0, 500));
    }
  }
};
