import { FizzoNovelError, parseFizzoBookId } from '../../services/fizzo-novel-service.js';

const MAX_LIMIT = 23;
const FOOTER = 'OCARLIZ BOT · FIZZO NOVEL · RIN IMUP';

export function parseFizzoCommandArgs(args = []) {
  const tokens = [...args].map(value => String(value));
  let action = 'detail';
  let helpTopic = '';
  let legacyAction = false;
  let limit = MAX_LIMIT;
  let hasLimit = false;
  let list = false;
  let copyId = '';
  let openId = '';
  let page = 1;
  let hasPage = false;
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
    if (token === '--chapters') { action = 'chapters'; continue; }
    if (token === '--list') { action = 'chapters'; list = true; continue; }
    if (token === '--open' || token.startsWith('--open=')) {
      openId = token.includes('=') ? token.slice(token.indexOf('=') + 1) : String(tokens[++index] || '');
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(openId)) { error = 'Chapter ID tidak valid untuk dibuka.'; break; }
      continue;
    }
    if (token === '--copy' || token.startsWith('--copy=')) {
      copyId = token.includes('=') ? token.slice(token.indexOf('=') + 1) : String(tokens[++index] || '');
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(copyId)) { error = 'ID bab tidak valid untuk disalin.'; break; }
      continue;
    }
    if (token === '--page' || token.startsWith('--page=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) { error = 'Nilai --page harus berupa angka positif.'; break; }
      page = Number(raw); hasPage = true;
      if (page < 1 || page > 4) { error = 'Halaman Fizzo List tersedia dari 1 sampai 4.'; break; }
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
  if (hasLimit && action !== 'chapters') error = '--limit hanya digunakan bersama --chapters atau --list.';
  if (hasPage && !list) error = '--page hanya digunakan bersama --list.';
  if (copyId && (list || action === 'chapters' || hasLimit || hasPage || openId)) error = '--copy tidak dapat digabung dengan mode daftar, buka, atau batas preview.';
  if (openId && (list || action === 'chapters' || hasLimit || hasPage || copyId)) error = '--open hanya digunakan bersama Book ID dan satu Chapter ID.';
  if (helpTopic && !['input', 'chapters', 'list', 'source'].includes(helpTopic)) error = 'Topik bantuan tidak dikenal. Gunakan input, chapters, list, atau source.';
  if (!copyId && tokens.some(token => token.toLowerCase() === 'chapters' || token.toLowerCase() === 'detail') && !legacyAction) {
    error ||= 'Pilih mode menggunakan flag --chapters, bukan subcommand terpisah.';
  }

  return {
    action, input: positional.join(' ').trim(), limit, list, copyId, openId, page,
    help, helpTopic, error, legacyAction
  };
}

function helpText(prefix = '.', topic = '') {
  const usage = prefix + 'fizzo <book_id/link> [--list|--chapters] [--limit 1-23] [--page n]';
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
  if (topic === 'list') {
    return [
      '*FIZZO LIST · CHAPTER ID DIRECTORY*',
      prefix + 'fizzo <book_id/link> --list [--limit 1-23] [--page n]',
      '',
      'Tampilkan judul dan ID bab preview publik dalam daftar interaktif.',
      'Pilih satu bab untuk menerima tombol CTA Copy yang menyalin ID-nya.',
      'Daftar dibagi maksimal 6 bab per halaman.',
    'Pilih judul untuk melihat aksi baca, Book ID, dan CTA Copy.'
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
      'Dengan --chapters, bot menampilkan judul bab preview. Dengan --list, bot menampilkan judul dan ID bab interaktif.',
    'Kirim .fizzo <chapter_id> untuk membuka aksi bab yang sudah dipilih dari Fizzo List.'
    ].join('\n');
  }
  return [
    '*FIZZO NOVEL · PUBLIC CATALOG*',
    usage,
    '',
    'Tanpa flag: detail novel.',
    '--chapters: daftar judul bab preview.',
    '--list: daftar interaktif judul dan ID bab dengan CTA Copy.',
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
        { header: 'CHAPTER IDS · INTERACTIVE LIST', title: '.fizzo help list', description: 'Buka panduan Fizzo List, ID bab, pagination, dan CTA Copy.', id: '.fizzo help list' },
        { header: 'CHAPTERS · TEXT PREVIEW', title: '.fizzo help chapters', description: 'Lihat format preview judul bab tanpa daftar interaktif.', id: '.fizzo help chapters' }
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

function formatFizzoList(data, items, page, pageCount) {
  return [
    '*FIZZO LIST · CHAPTER ID DIRECTORY*',
    'Novel: ' + data.title,
    'Book ID: ' + data.bookId,
    'Halaman: ' + page + '/' + pageCount,
    'ID bab tersedia: ' + items.length,
    '',
    'Pilih judul untuk membuka menu aksi baca, menampilkan Book ID, dan menyalin Chapter ID.',
    'Setiap baris memuat Chapter ID yang dikembalikan oleh Fizzo.'
  ].join('\n');
}

function fizzoListButton(data, items, page, pageCount, limit) {
  const rows = items.map(item => ({
    header: 'CHAPTER ' + String(item.no).padStart(2, '0') + ' · PUBLIC PREVIEW',
    title: String(item.title || 'Untitled').replace(/[\r\n]+/g, ' ').slice(0, 72),
    description: 'ID: ' + item.itemId + ' · Pilih untuk membuka aksi baca dan salin.',
    id: '.fizzo ' + item.itemId
  }));
  if (page > 1) rows.push({ header: 'NAVIGATION · PREVIOUS PAGE', title: '← Halaman sebelumnya', description: 'Kembali ke halaman ' + (page - 1) + '.', id: '.fizzo ' + data.bookId + ' --list --limit ' + limit + ' --page ' + (page - 1) });
  if (page < pageCount) rows.push({ header: 'NAVIGATION · NEXT PAGE', title: 'Halaman berikutnya →', description: 'Lanjut ke halaman ' + (page + 1) + '.', id: '.fizzo ' + data.bookId + ' --list --limit ' + limit + ' --page ' + (page + 1) });
  return { name: 'single_select', buttonParamsJson: JSON.stringify({
    title: 'Fizzo List · Pilih Chapter ID',
    sections: [{ title: '01 · CHAPTER ID DIRECTORY', highlight_label: 'PAGE ' + page + '/' + pageCount + ' · COPY ID', rows }]
  }) };
}


function copyValueButton(displayText, id, value) {
  return {
    name: 'cta_copy',
    buttonParamsJson: JSON.stringify({ display_text: displayText, id, copy_code: value })
  };
}

function chapterActionButton(record) {
  const rows = [
    {
      header: 'READING · OFFICIAL FIZZO',
      title: 'Baca di aplikasi Fizzo',
      description: 'Buka novel melalui halaman share resmi, lalu pilih judul bab ini di Fizzo.',
      id: '.fizzo ' + record.bookId + ' --open ' + record.chapterId
    },
    {
      header: 'NAVIGATION · CHAPTER DIRECTORY',
      title: 'Kembali ke Fizzo List',
      description: 'Pilih bab lain dari daftar judul dan Chapter ID.',
      id: '.fizzo ' + record.bookId + ' --list'
    }
  ];
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Fizzo Chapter · Pilih Aksi',
      sections: [{
        title: '01 · READING & NAVIGATION',
        highlight_label: 'READ / OPEN',
        rows
      }]
    })
  };
}

function validStoredChapter(record, chapterId, now = Date.now()) {
  if (!record || record.chapterId !== chapterId
    || !/^[A-Za-z0-9_-]{1,80}$/.test(String(record.chapterId || ''))
    || !/^[0-9]{10,30}$/.test(String(record.bookId || ''))
    || Number(record.expiresAt) <= now) return false;

  try {
    const share = new URL(String(record.shareUrl || ''));
    return share.protocol === 'https:'
      && share.hostname.toLowerCase() === 'www.fizzo.org'
      && share.pathname === '/page/share/';
  } catch {
    return false;
  }
}

function chapterCopyButton(itemId) {
  return { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: 'Copy Chapter ID', id: 'copy_fizzo_chapter_id', copy_code: itemId }) };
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
  usage: '<book_id/link> [--list|--chapters] [--limit 1-23] [--page n]',
  description: 'Katalog publik Fizzo: detail novel dan judul bab preview dengan landscape card, button list, dan Fizzo Studio.',
  capabilities: ['network', 'render'],
  complexity: 3,
  cooldown: 10,

  async execute(ctx) {
    const parsed = parseFizzoCommandArgs(ctx.args || []);
    if (parsed.error) return ctx.reply(parsed.error);
    if (parsed.help) return ctx.reply(helpText(ctx.prefix || '.', parsed.helpTopic));

    const chapterIndex = ctx.app.databases.get('fizzo-chapter-index');
    const website = featureWebsiteUrl(ctx);
    const renderSelectedChapter = async record => renderAndReply([
      '*FIZZO NOVEL · CHAPTER SELECTED*',
      'Novel: ' + record.bookTitle,
      'Bab: ' + record.chapterNo + ' · ' + record.chapterTitle,
      '',
      'Book ID: ' + record.bookId,
      'Chapter ID: ' + record.chapterId,
      '',
      'Pilih Baca di aplikasi Fizzo untuk membuka novel melalui tautan resminya. Isi bab dibaca di aplikasi Fizzo.'
    ].join('\n'), {
      cardMode: 'list', mode: 'action', title: record.bookTitle, bookId: record.bookId,
      items: [{ no: record.chapterNo, title: record.chapterTitle, itemId: record.chapterId }],
      nativeButtons: [
        chapterActionButton(record),
        copyValueButton('Copy Chapter ID', 'copy_fizzo_chapter_id', record.chapterId),
        copyValueButton('Copy Book ID', 'copy_fizzo_book_id', record.bookId)
      ],
      quickReplies: [],
      urlButtons: []
    });
    const renderAndReply = async (message, payload = {}) => {
      let image = null;
      try {
        image = payload.cardMode === 'list'
          ? await ctx.app.canvas.fizzoNovelListCard({ mode: payload.mode || 'list', title: payload.title || 'FIZZO LIST', bookId: payload.bookId || '', items: payload.items || [], page: payload.page || 1, pageCount: payload.pageCount || 1 })
          : await ctx.app.canvas.fizzoNovelCard({
          mode: payload.mode || 'catalog',
          title: payload.title || 'FIZZO NOVEL',
          author: payload.author || '',
          category: payload.category || '',
          chapterCount: payload.chapterCount ?? null,
          synopsis: payload.synopsis || '',
          limit: payload.limit || MAX_LIMIT,
          bookId: payload.bookId || '',
          chapterId: payload.chapterId || ''
        });
      } catch (error) {
        ctx.app.logger.warn({ err: error }, 'Fizzo landscape card rendering failed');
      }
      const options = {
        ...(image ? { image } : {}),
        footer: FOOTER,
        nativeButtons: Object.hasOwn(payload, 'nativeButtons') ? payload.nativeButtons : [menuButton()],
        quickReplies: Object.hasOwn(payload, 'quickReplies') ? payload.quickReplies : [{ text: 'Panduan Fizzo', id: '.fizzo help' }],
        ...(payload.urlButtons ? { urlButtons: payload.urlButtons } : website ? { urlButtons: [{ text: 'Fizzo Studio', url: website }] } : {})
      };
      return ctx.reply(message, options);
    };

    if (parsed.openId) {
      let bookId;
      try { bookId = parseFizzoBookId(parsed.input); }
      catch (error) { return ctx.reply(String(error.message || error)); }
      const record = chapterIndex.get(parsed.openId);
      if (!validStoredChapter(record, parsed.openId) || record.bookId !== bookId) {
        return ctx.reply('Konteks Chapter ID tidak ditemukan atau sudah kedaluwarsa. Buka ulang .fizzo ' + bookId + ' --list.');
      }
      return renderAndReply([
        '*FIZZO NOVEL · OPEN READING IN APP*',
        'Novel: ' + record.bookTitle,
        'Bab pilihan: ' + record.chapterNo + ' · ' + record.chapterTitle,
        'Book ID: ' + record.bookId,
        'Chapter ID: ' + record.chapterId,
        '',
        'Tautan membuka halaman share resmi novel. Pilih bab yang sama di aplikasi Fizzo untuk membaca.',
        'OCARLIZ tidak mengambil teks isi bab dari endpoint preview.'
      ].join('\n'), {
        cardMode: 'list', mode: 'open', title: record.bookTitle, bookId: record.bookId,
        items: [{ no: record.chapterNo, title: record.chapterTitle, itemId: record.chapterId }],
        nativeButtons: [copyValueButton('Copy Chapter ID', 'copy_fizzo_chapter_id', record.chapterId)],
        quickReplies: [{ text: 'Fizzo List', id: '.fizzo ' + bookId + ' --list' }],
        urlButtons: [{ text: 'Buka Novel di Fizzo', url: record.shareUrl }]
      });
    }

    if (parsed.copyId) {
      let bookId;
      try { bookId = parseFizzoBookId(parsed.input); }
      catch (error) { return ctx.reply(String(error.message || error)); }
      const record = chapterIndex.get(parsed.copyId);
      if (!validStoredChapter(record, parsed.copyId) || record.bookId !== bookId) {
        return ctx.reply('Chapter ID belum memiliki konteks novel. Buka Fizzo List untuk memilih bab kembali.');
      }
      return renderSelectedChapter(record);
    }

    // A bare numeric .fizzo <chapter_id> resolves from the persistent index.
    if (parsed.input && !parsed.list && parsed.action === 'detail') {
      const stored = chapterIndex.get(parsed.input);
      if (validStoredChapter(stored, parsed.input)) return renderSelectedChapter(stored);
      if (stored) await chapterIndex.delete(parsed.input);
    }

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
      if (parsed.list) {
        const items = (data.items || []).filter(item => /^[A-Za-z0-9_-]{1,80}$/.test(String(item.itemId || '')));
        if (!items.length) throw new FizzoNovelError('Fizzo tidak menyediakan Chapter ID yang dapat disalin pada preview ini.', { code: 'FIZZO_CHAPTER_IDS_EMPTY', statusCode: 404 });
        const pageSize = 6;
        const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
        if (parsed.page > pageCount) throw new FizzoNovelError('Halaman ' + parsed.page + ' tidak tersedia. Maksimal halaman saat ini: ' + pageCount + '.', { code: 'FIZZO_LIST_PAGE_NOT_FOUND', statusCode: 404 });
        const pageItems = items.slice((parsed.page - 1) * pageSize, parsed.page * pageSize);
        const bookId = parseFizzoBookId(data.bookId || parsed.input);
        const shareUrl = safePublicUrl(data.url);
        if (!shareUrl || new URL(shareUrl).hostname.toLowerCase() !== 'www.fizzo.org') {
          throw new FizzoNovelError('Share URL resmi Fizzo tidak valid.', { code: 'FIZZO_INVALID_SHARE_URL', statusCode: 502 });
        }
        const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
        await Promise.all(items.map(item => chapterIndex.set(String(item.itemId), {
          chapterId: String(item.itemId),
          bookId,
          bookTitle: String(data.title || 'Fizzo Novel'),
          chapterTitle: String(item.title || 'Untitled chapter'),
          chapterNo: Number(item.no) || 0,
          shareUrl,
          updatedAt: Date.now(),
          expiresAt
        })));
        return renderAndReply(formatFizzoList(data, items, parsed.page, pageCount), {
          cardMode: 'list', mode: 'list', title: data.title, author: data.author,
          bookId, items: pageItems, page: parsed.page, pageCount,
          nativeButtons: [fizzoListButton({ ...data, bookId }, pageItems, parsed.page, pageCount, parsed.limit)],
          quickReplies: [{ text: 'Detail Novel', id: '.fizzo ' + bookId }]
        });
      }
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
