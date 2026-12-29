import { FizzoNovelError } from '../../services/fizzo-novel-service.js';

const MAX_LIMIT = 23;

export function parseFizzoCommandArgs(args = []) {
  const tokens = [...args].map(value => String(value));
  let action = 'detail';
  let limit = MAX_LIMIT;
  let error = null;
  let help = false;

  if (tokens[0] && !tokens[0].startsWith('--')) {
    const first = tokens[0].toLowerCase();
    if (['detail', 'chapters', 'help'].includes(first)) {
      action = first;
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
    if (token === '--limit' || token.startsWith('--limit=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --limit harus berupa angka 1 sampai 23.';
        break;
      }
      limit = Number(raw);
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

  if (action !== 'chapters' && limit !== MAX_LIMIT) {
    error = '--limit hanya digunakan bersama action chapters.';
  }

  return {
    action,
    input: positional.join(' ').trim(),
    limit,
    help,
    error
  };
}

function helpText(prefix = '.') {
  return [
    '*FIZZO NOVEL — PUBLIC CATALOG*',
    prefix + 'fizzo detail <book_id/link share>',
    prefix + 'fizzo chapters <book_id/link share> [--limit 1-23]',
    '',
    'Detail menampilkan metadata novel publik.',
    'Chapters menampilkan judul bab preview yang tersedia di web share.',
    'Modul ini tidak mengambil atau mengirim teks isi bab.'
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

function formatDetail(data) {
  const lines = [
    '*FIZZO NOVEL — DETAIL*',
    'Judul: ' + data.title,
    'Penulis: ' + (data.author || 'Tidak tersedia'),
    'Bahasa: ' + (data.language || 'Tidak tersedia'),
    'Kategori: ' + (data.category || 'Tidak tersedia'),
    'Preview bab: ' + Number(data.totalChaptersPreview || 0),
    '',
    '*SINOPSIS*',
    String(data.synopsis || 'Sinopsis tidak tersedia.').slice(0, 1400)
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
    '*FIZZO NOVEL — CHAPTER PREVIEW*',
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
  return lines.join('\n').slice(0, 3900);
}

export default {
  name: 'fizzo',
  aliases: ['fizzonovel'],
  category: 'SEARCH',
  commandCategories: {
    fizzo: 'SEARCH',
    'fizzo detail': 'SEARCH',
    'fizzo chapters': 'SEARCH'
  },
  menuCommands: ['detail', 'chapters'],
  usage: 'detail <book_id/link share> | chapters <book_id/link share> [--limit 1-23]',
  description: 'Melihat detail novel dan daftar bab preview publik Fizzo Novel.',
  capabilities: ['network'],
  complexity: 2,
  cooldown: 10,

  async execute(ctx) {
    const parsed = parseFizzoCommandArgs(ctx.args || []);
    if (parsed.help) return ctx.reply(helpText(ctx.prefix || '.'));
    if (parsed.error) return ctx.reply(parsed.error);
    if (!parsed.input) return ctx.reply(helpText(ctx.prefix || '.'));

    const providers = ctx.app.featureProviders;
    if (!providers) return ctx.reply('Feature Provider Engine belum tersedia. Periksa startup bot.');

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
      return ctx.reply(message);
    } catch (error) {
      ctx.app.logger.warn({
        action: parsed.action,
        code: error.code || null,
        err: error
      }, 'Fizzo Novel command failed');
      return ctx.reply('Fizzo Novel: ' + String(error.message || error).slice(0, 700));
    }
  }
};
