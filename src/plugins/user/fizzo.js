import { FizzoNovelError } from '../../services/fizzo-novel-service.js';

const MAX_LIMIT = 23;
const FOOTER = 'OCARLIZ BOT · FIZZO NOVEL · RIN IMUP';

export function parseFizzoCommandArgs(args = []) {
  const tokens = [...args].map(value => String(value));
  let action = 'detail';
  let helpTopic = '';
  let legacyAction = false;
  let limit = MAX_LIMIT;
  let hasLimit = false;
  let error = null;
  let help = false;

  if (tokens[0] && !tokens[0].startsWith('--')) {
    const first = tokens[0].toLowerCase();
    if (first === 'help') {
      help = true;
      helpTopic = String(tokens[1] || '').toLowerCase();
      tokens.splice(0, Math.min(2, tokens.length));
    } else if (first === 'detail') {
      legacyAction = true;
      tokens.shift();
    } else if (first === 'chapters') {
      legacyAction = true;
      action = 'chapters';
      tokens.shift();
    }
  }

  const positional = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === '-h' || token === '--help') {
      help = true;
      continue;
    }
    if (token === '--chapters') {
      action = 'chapters';
      continue;
    }
    if (token === '--limit' || token.startsWith('--limit=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --limit harus berupa angka 1 sampai 23.';
        break;
      }
      limit = Number(raw);
      hasLimit = true;
      if (limit < 1 || limit > MAX_LIMIT) {
        error = 'Batas --limit adalah 1 sampai 23 bab.';
        break;
      }
      continue;
    }
    if (token.startsWith('--')) {
      error = 'Opsi tidak dikenal: ' + token;
      break;
    }
    positional.push(token);
  }

  if (help && positional.length) error = 'Mode bantuan tidak menerima ID novel.';
  if (hasLimit && action !== 'chapters') error = '--limit hanya digunakan bersama --chapters.';
  if (helpTopic && !['input', 'chapters', 'source'].includes(helpTopic)) error = 'Topik bantuan tidak dikenal. Gunakan input, chapters, atau source.';
  if (tokens.some(token => token.toLowerCase() === 'chapters' || token.toLowerCase() === 'detail') && !legacyAction) {
    error ||= 'Pilih mode menggunakan flag --chapters, bukan subcommand terpisah.';
  }

  return {
    action, input: positional.join(' ').trim(), limit,
    help, helpTopic, error, legacyAction
  };
}

function helpText(prefix = '.', topic = '') {
  const usage = prefix + 'fizzo <book_id/link> [--chapters] [--limit 1-23]';
  if (topic === 'chapters') {
    return [
      '*FIZZO NOVEL · CHAPTER PREVIEW*',
      usage,
      '',
      'Tambahkan --chapters untuk menampilkan judul bab preview.',
      'Tambahkan --limit 10 untuk membatasi jumlah judul (maksimal 23).',
      'Tidak ada teks isi bab yang diambil atau dikirim.'
    ].join('\n');
  }
  if (topic === 'source') {
    return [
      '*FIZZO NOVEL · SOURCE & ATTRIBUTION*',
      'Creator: Rin imup',
      'Base: https://www.fizzo.org',
      'Source: https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m',
      'Watermark: preserve; gambar cover tidak diubah.'
    ].join('\n');
  }
  if (topic === 'input') {
    return [
      '*FIZZO NOVEL · INPUT GUIDE*',
      usage,
      '',
      'Masukkan ID angka atau link share dari fizzo.org.',
      'Tanpa flag, bot menampilkan detail novel.',
      'Dengan --chapters, bot menampilkan judul bab preview.'
    ].join('\n');
  }
  return [
    '*FIZZO NOVEL · PUBLIC CATALOG*',
    usage,
    '',
    'Tanpa flag: detail novel.',
    '--chapters: daftar judul bab preview.',
    '--limit: batas 1 sampai 23 judul jika mode chapters aktif.',
    '',
    'Gunakan .fizzo help input, .fizzo help chapters, atau .fizzo help source.'
  ].join('\n');
}

function safePublicUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : '';
  } catch {
    return '';
  }
}

function featureWebsiteUrl(ctx) {
  const base = String(ctx.publicUrl || ctx.app.publicBaseUrl || ctx.app.config.publicBaseUrl || '').replace(/\/+$/, '');
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return '';
    return url.origin + '/fizzo';
  } catch {
    return '';
  }
}

function menuButton() {
  const sections = [
    {
      title: '01 · KATALOG NOVEL',
      highlight_label: 'POPULAR',
      rows: [
        { header: 'HELP CENTER · OVERVIEW', title: '.fizzo help', description: 'Lihat format command, mode, dan panduan katalog novel.', id: '.fizzo help' },
        { header: 'INPUT GUIDE · BOOK ID', title: '.fizzo help input', description: 'Pelajari ID buku dan link share Fizzo yang didukung.', id: '.fizzo help input' }
      ]
    },
    {
      title: '02 · READING PREVIEW',
      highlight_label: 'CHAPTER MODE',
      rows: [
        { header: 'CHAPTERS · PREVIEW', title: '.fizzo help chapters', description: 'Lihat cara menampilkan maksimal 23 judul bab preview.', id: '.fizzo help chapters' }
      ]
    },
    {
      title: '03 · CREATOR & SOURCE',
      highlight_label: 'OFFICIAL SOURCE',
      rows: [
        { header: 'RIN IMUP · ATTRIBUTION', title: '.fizzo help source', description: 'Informasi creator, sumber modul, dan kebijakan watermark.', id: '.fizzo help source' }
      ]
    }
  ];
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({ title: 'Buka Fizzo Journal', sections })
  };
}

function formatDetail(data) {
  const lines = [
    '*FIZZO NOVEL · BOOK DETAIL*',
    'Judul: ' + data.title,
    'Penulis: ' + (data.author || 'Tidak tersedia'),
    'Bahasa: ' + (data.language || 'Tidak tersedia'),
    'Kategori: ' + (data.category || 'Tidak tersedia'),
    'Preview bab: ' + Number(data.totalChaptersPreview || 0),
    '',
    '*SINOPSIS*',
    String(data.synopsis || 'Sinopsis tidak tersedia.').slice(0, 1300)
  ];
  const cover = safePublicUrl(data.cover);
  const share = safePublicUrl(data.url);
  if (cover) lines.push('', 'Cover: ' + cover);
  if (share) lines.push('Link Fizzo: ' + share);
  lines.push('', String(data.note || ''));
  return lines.join('\n');
}

function formatChapters(data) {
  const lines = [
    '*FIZZO NOVEL · CHAPTER PREVIEW*',
    'Judul: ' + data.title,
    'Penulis: ' + (data.author || 'Tidak tersedia'),
    'Bab ditampilkan: ' + data.total + ' / ' + (data.availablePreview ?? data.total),
    ''
  ];
  for (const item of data.items || []) {
    const title = String(item.title || 'Tanpa judul').replace(/[\r\n]+/g, ' ').slice(0, 120);
    lines.push(String(item.no).padStart(2, '0') + '. ' + title);
  }
  const share = safePublicUrl(data.url);
  if (share) lines.push('', 'Baca di Fizzo: ' + share);
  lines.push('', String(data.note || ''));
  return lines.join('\n').slice(0, 3500);
}

export default {
  name: 'fizzo',
  aliases: ['fizzonovel'],
  category: 'SEARCH',
  commandCategories: { fizzo: 'SEARCH' },
  usage: '<book_id/link> [--chapters] [--limit 1-23]',
  description: 'Katalog publik Fizzo: detail novel dan judul bab preview dengan landscape card, button list, dan Fizzo Studio.',
  capabilities: ['network', 'render'],
  complexity: 3,
  cooldown: 10,

  async execute(ctx) {
    const parsed = parseFizzoCommandArgs(ctx.args || []);
    if (parsed.error) return ctx.reply(parsed.error);
    if (parsed.help) return ctx.reply(helpText(ctx.prefix || '.', parsed.helpTopic));

    const providers = ctx.app.featureProviders;
    if (!providers) return ctx.reply('Feature Provider Engine belum tersedia. Periksa startup bot.');

    const website = featureWebsiteUrl(ctx);
    const renderAndReply = async (message, payload = {}) => {
      let image = null;
      try {
        image = await ctx.app.canvas.fizzoNovelCard({
          mode: payload.mode || 'catalog',
          title: payload.title || 'FIZZO NOVEL',
          author: payload.author || '',
          category: payload.category || '',
          chapterCount: payload.chapterCount ?? null,
          synopsis: payload.synopsis || '',
          limit: payload.limit || MAX_LIMIT,
          bookId: payload.bookId || ''
        });
      } catch (error) {
        ctx.app.logger.warn({ err: error }, 'Fizzo landscape card rendering failed');
      }
      const options = {
        ...(image ? { image } : {}),
        footer: FOOTER,
        nativeButtons: [menuButton()],
        quickReplies: [{ text: 'Panduan Fizzo', id: '.fizzo help' }],
        ...(website ? { urlButtons: [{ text: 'Fizzo Studio', url: website }] } : {})
      };
      return ctx.reply(message, options);
    };

    if (!parsed.input) {
      return renderAndReply([
        '*FIZZO NOVEL · PUBLIC CATALOG*',
        'Creator: Rin imup',
        'Pilih panduan dari daftar interaktif, atau kirim ID/link novel untuk membuka katalog.',
        '',
        'Format: .fizzo <book_id/link> [--chapters] [--limit 1-23]',
        '',
        'Satu command utama · dua mode data publik · watermark preserved.'
      ].join('\n'), { mode: 'catalog' });
    }

    try {
      await ctx.react('🔎');
      const execution = await providers.execute('fizzo.novel.catalog', {
        action: parsed.action,
        bookId: parsed.input,
        limit: parsed.limit
      }, {
        validateResult(result) {
          if (!result || result.ok !== true || result.status !== 200
            || !result.data || typeof result.data !== 'object') {
            throw new FizzoNovelError('Respons provider Fizzo tidak valid.', {
              code: 'FIZZO_INVALID_PROVIDER_RESULT',
              statusCode: 502
            });
          }
          if (parsed.action === 'chapters' && !Array.isArray(result.data.items)) {
            throw new FizzoNovelError('Provider Fizzo tidak mengembalikan daftar bab.', {
              code: 'FIZZO_INVALID_PROVIDER_RESULT',
              statusCode: 502
            });
          }
        }
      });

      const data = execution.result.data;
      const message = parsed.action === 'chapters' ? formatChapters(data) : formatDetail(data);
      ctx.app.logger.info({
        action: parsed.action,
        providerId: execution.provider.id,
        attempts: execution.attempts.map(item => ({
          providerId: item.providerId,
          status: item.status,
          category: item.category || null
        }))
      }, 'Fizzo Novel command completed');
      return renderAndReply(message, {
        mode: parsed.action,
        title: data.title,
        author: data.author,
        category: data.category,
        chapterCount: parsed.action === 'chapters' ? data.total : data.totalChaptersPreview,
        synopsis: data.synopsis,
        bookId: data.bookId,
        limit: parsed.limit
      });
    } catch (error) {
      ctx.app.logger.warn({
        action: parsed.action,
        code: error.code || null,
        err: error
      }, 'Fizzo Novel command failed');
      return renderAndReply('Fizzo Novel: ' + String(error.message || error).slice(0, 600), {
        mode: 'error',
        title: 'DATA UNAVAILABLE',
        synopsis: 'Provider Fizzo belum dapat mengambil data. Periksa koneksi atau coba kembali setelah cooldown.'
      });
    }
  }
};
