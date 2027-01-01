import { FizzoNovelError, parseFizzoBookId } from '../../services/fizzo-novel-service.js';
import { googleSearch } from '../../services/google-search.js';
import { loadFizzoCuratedCatalog, getFizzoCatalogPage } from '../../services/fizzo-curated-catalog.js';
import { FizzoPublicIndexService } from '../../providers/fizzo-novel/public-index/index.js';

const MAX_LIMIT = 23;
const FOOTER = 'OCARLIZ BOT · FIZZO NOVEL';
const PUBLIC_INDEX = new FizzoPublicIndexService();

export function parseFizzoCommandArgs(args = []) {
  const tokens = [...args].map(value => String(value));
  let view = tokens.length ? 'search' : 'home';
  let action = 'detail';
  let help = false;
  let helpTopic = '';
  let legacyAction = false;
  let categoryId = '';
  let catalogQuery = '';
  let limit = MAX_LIMIT;
  let hasLimit = false;
  let page = 1;
  let pages = 2;
  let delayMs = 2500;
  let provider = 'auto';
  let exact = false;
  let scope = 'share';
  let verify = false;
  let list = false;
  let copyId = '';
  let openId = '';
  let error = null;
  const positional = [];
  let index = 0;

  const first = String(tokens[0] || '').toLowerCase();
  if (first === 'help') {
    help = true;
    helpTopic = String(tokens[1] || '').toLowerCase();
    index = Math.min(2, tokens.length);
  } else if (first === 'catalog' || first === 'categories') {
    view = 'categories';
    index = 1;
    const next = String(tokens[index] || '').toLowerCase();
    if (next === 'all') {
      view = 'curated';
      index++;
    } else if (next === 'search') {
      view = 'curated-search';
      index++;
    } else if (/^[a-z0-9-]{2,60}$/.test(next) && !next.startsWith('--')) {
      categoryId = next;
      view = 'category';
      index++;
    }
  } else if (first === 'category') {
    view = 'category';
    categoryId = String(tokens[1] || '').toLowerCase();
    index = 2;
  } else if (first === 'search') {
    view = 'search';
    index = 1;
  } else if (first === 'list') {
    view = 'curated';
    index = 1;
    if (String(tokens[index] || '').toLowerCase() === 'search') {
      view = 'search';
      index++;
    }
  } else if (first === 'detail') {
    legacyAction = true;
    view = 'book';
    index = 1;
  } else if (first === 'chapters') {
    legacyAction = true;
    action = 'chapters';
    view = 'book';
    index = 1;
  } else if (/^\d{10,30}$/.test(first) || /^https?:\/\//i.test(tokens[0] || '')) {
    view = 'book';
  } else if (first.startsWith('--')) {
    view = 'search';
  }

  for (; index < tokens.length; index++) {
    const token = tokens[index];
    const lower = token.toLowerCase();
    if (token === '-h' || lower === '--help') {
      help = true;
      continue;
    }
    if (lower === '--chapters') {
      action = 'chapters';
      continue;
    }
    if (lower === '--list') {
      action = 'chapters';
      list = true;
      continue;
    }
    if (lower === '--exact') {
      exact = true;
      continue;
    }
    if (lower === '--verify') {
      verify = true;
      continue;
    }
    if (lower === '--open' || lower.startsWith('--open=')) {
      openId = token.includes('=') ? token.slice(token.indexOf('=') + 1) : String(tokens[++index] || '');
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(openId)) error = 'Chapter ID tidak valid untuk dibuka.';
      continue;
    }
    if (lower === '--copy' || lower.startsWith('--copy=')) {
      copyId = token.includes('=') ? token.slice(token.indexOf('=') + 1) : String(tokens[++index] || '');
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(copyId)) error = 'Chapter ID tidak valid untuk disalin.';
      continue;
    }
    if (lower === '--page' || lower.startsWith('--page=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --page harus berupa angka positif.';
        break;
      }
      page = Number(raw);
      if (page < 1 || page > 20) {
        error = 'Halaman katalog/pencarian tersedia dari 1 sampai 20.';
        break;
      }
      continue;
    }
    if (lower === '--pages' || lower.startsWith('--pages=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --pages harus berupa angka 1 sampai 5.';
        break;
      }
      pages = Number(raw);
      if (pages < 1 || pages > 5) {
        error = 'Jumlah halaman scraper maksimal 5.';
        break;
      }
      continue;
    }
    if (lower === '--delay' || lower.startsWith('--delay=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --delay harus berupa milidetik.';
        break;
      }
      delayMs = Number(raw);
      if (delayMs < 1200 || delayMs > 15000) {
        error = 'Jeda request harus 1.200–15.000 ms untuk menjaga batas provider.';
        break;
      }
      continue;
    }
    if (lower === '--provider' || lower.startsWith('--provider=')) {
      provider = token.includes('=') ? token.slice(token.indexOf('=') + 1).toLowerCase() : String(tokens[++index] || '').toLowerCase();
      if (!['auto', 'google', 'ddg', 'bing', 'ddg-html', 'ddg-lite', 'bing-rss'].includes(provider)) {
        error = 'Provider harus auto, google, ddg, bing, ddg-html, ddg-lite, atau bing-rss.';
        break;
      }
      continue;
    }
    if (lower === '--scope' || lower.startsWith('--scope=')) {
      scope = token.includes('=') ? token.slice(token.indexOf('=') + 1).toLowerCase() : String(tokens[++index] || '').toLowerCase();
      if (!['share', 'all'].includes(scope)) {
        error = 'Scope scraper harus share atau all.';
        break;
      }
      continue;
    }
    if (lower === '--limit' || lower.startsWith('--limit=')) {
      const raw = token.includes('=') ? token.slice(token.indexOf('=') + 1) : tokens[++index];
      if (raw === undefined || !/^\d+$/.test(String(raw))) {
        error = 'Nilai --limit harus 1 sampai 23.';
        break;
      }
      limit = Number(raw);
      hasLimit = true;
      if (limit < 1 || limit > MAX_LIMIT) {
        error = 'Preview bab dibatasi 1 sampai 23 judul.';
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

  const input = positional.join(' ').trim();
  if (view === 'curated-search') catalogQuery = input;
  if (help && input) error = 'Mode bantuan tidak menerima query atau ID.';
  if (helpTopic && !['input', 'chapters', 'list', 'source'].includes(helpTopic)) {
    error = 'Topik bantuan tidak dikenal. Gunakan input, chapters, list, atau source.';
  }
  if (view === 'category' && !/^[a-z0-9-]{2,60}$/.test(categoryId)) {
    error = 'Pilih kategori dari daftar Fizzo Catalog.';
  }
  if (view === 'book' && !input) error = 'Masukkan Book ID atau link share Fizzo.';
  if (view === 'book' && input && !/^\d{10,30}$/.test(input) && !/^https?:\/\//i.test(input)) {
    view = 'search';
  }
  if (['categories', 'curated', 'category', 'curated-search'].includes(view)
    && (action === 'chapters' || list || copyId || openId || verify || exact || provider !== 'auto' || scope !== 'share' || pages !== 2 || delayMs !== 2500)) {
    error = 'Parameter scraper/chapter tidak dapat digabung dengan katalog lokal.';
  }
  if (view !== 'search' && (exact || verify || provider !== 'auto' || scope !== 'share' || pages !== 2 || delayMs !== 2500)) {
    error = 'Opsi scraper hanya digunakan pada pencarian judul.';
  }
  if (view !== 'book' && (action === 'chapters' || list || copyId || openId)) {
    error = 'Book ID/link share diperlukan untuk mode chapter.';
  }
  if (hasLimit && (view !== 'book' || action !== 'chapters')) error = '--limit hanya digunakan bersama Book ID dan --chapters atau --list.';
  if (list && action !== 'chapters') error = 'Mode --list tidak valid.';
  if (copyId && (list || action === 'chapters' || openId)) error = '--copy tidak dapat digabung dengan daftar atau aksi buka.';
  if (openId && (list || action === 'chapters' || copyId)) error = '--open hanya digunakan bersama Book ID.';
  if (view === 'book' && page !== 1) error = '--page hanya digunakan pada katalog dan pencarian.';
  return {
    view, action, input, query: input, catalogQuery, categoryId, limit, list, copyId, openId,
    page, pages, delayMs, provider, exact, scope, verify, help, helpTopic, error, legacyAction
  };
}
function helpText(prefix = '.') {
  return [
    '*FIZZO NOVEL · LIBRARY & SEARCH*',
    prefix + 'fizzo',
    '',
    'Tanpa parameter: buka Fizzo Library dengan 21 judul pilihan.',
    prefix + 'fizzo catalog',
    'Telusuri 7 kategori novel.',
    prefix + 'fizzo catalog all [--page n]',
    'Tampilkan seluruh judul dan Book ID dari katalog pilihan.',
    prefix + 'fizzo catalog search <keyword> [--page n]',
    'Cari judul, Book ID, atau kategori di dalam katalog pilihan.',
    prefix + 'fizzo search <keyword> [--pages 1-5] [--exact]',
    'Cari halaman share publik melalui indeks web dan DuckDuckGo.',
    prefix + 'fizzo <book_id/link> [--list|--chapters]',
    'Buka detail buku, Chapter ID, dan tombol salin.',
    '',
    'Pencarian publik hanya dapat menemukan halaman share yang terindeks.',
    'Isi chapter dibaca melalui aplikasi resmi Fizzo.'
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
      title: '01 · CURATED LIBRARY',
      highlight_label: '21 TITLES · 7 CATEGORIES',
      rows: [
        { header: 'LIBRARY · CATEGORY DIRECTORY', title: 'Browse 7 novel categories', description: 'Buka kategori Romansa, Fantasi, Isekai, Kerajaan, Mafia, Horor, dan Remaja.', id: '.fizzo catalog' },
        { header: 'LIBRARY · ALL TITLES', title: 'View all 21 curated books', description: 'Lihat judul novel dan Book ID dengan pagination.', id: '.fizzo catalog all' },
        { header: 'LIBRARY · FIND A TITLE', title: 'Search saved library', description: 'Cari judul, Book ID, atau kategori dalam 21 judul kurasi.', id: '.fizzo catalog search' }
      ]
    },
    {
      title: '02 · PUBLIC DISCOVERY',
      highlight_label: 'GOOGLE · BING · DDG · BING RSS',
      rows: [
        { header: 'SEARCH · TITLE / GENRE', title: 'Search public Fizzo pages', description: 'Cari judul atau tema novel dan kumpulkan Book ID dari halaman share yang ditemukan.', id: '.fizzo search' }
      ]
    },
    {
      title: '03 · BOOK & CHAPTER',
      highlight_label: 'BOOK ID · CHAPTER ID · COPY',
      rows: [
        { header: 'READING · CHAPTER DIRECTORY', title: 'Chapter ID guide', description: 'Pelajari daftar bab preview, pagination, CTA Copy, dan handoff ke aplikasi Fizzo.', id: '.fizzo help list' },
        { header: 'HELP · COMMAND GUIDE', title: 'Fizzo command guide', description: 'Lihat seluruh mode dalam satu command .fizzo.', id: '.fizzo help' }
      ]
    }
  ];
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({ title: 'Fizzo Novel · Library', sections })
  };
}

function categoryDirectoryButton(categories, page, pageCount) {
  const pageSize = 6;
  const rows = categories.map((category, index) => ({
    header: 'CATEGORY ' + String((page - 1) * pageSize + index + 1).padStart(2, '0') + ' · ' + category.books.length + ' BOOKS',
    title: category.title,
    description: category.description || (category.books.length + ' novel tersedia · buka daftar Book ID.'),
    id: '.fizzo category ' + category.id
  }));
  if (page > 1) rows.push({
    header: 'NAVIGATION · PREVIOUS PAGE',
    title: '← Kategori sebelumnya',
    description: 'Kembali ke halaman ' + (page - 1) + '.',
    id: '.fizzo catalog --page ' + (page - 1)
  });
  if (page < pageCount) rows.push({
    header: 'NAVIGATION · NEXT PAGE',
    title: 'Kategori berikutnya →',
    description: 'Lanjut ke halaman ' + (page + 1) + '.',
    id: '.fizzo catalog --page ' + (page + 1)
  });
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Fizzo Library · Categories',
      sections: [{
        title: '01 · NOVEL GENRES',
        highlight_label: 'CATEGORY PAGE ' + page + '/' + pageCount,
        rows
      }]
    })
  };
}

function curatedBookButton(pageData, { categoryId = '', query = '' } = {}) {
  const rows = pageData.items.map((book, index) => ({
    header: 'BOOK ' + String((pageData.page - 1) * 6 + index + 1).padStart(2, '0') + ' · ' + book.categoryTitle,
    title: book.title.slice(0, 72),
    description: 'BOOK ID: ' + book.bookId + ' · Pilih untuk melihat detail novel.',
    id: '.fizzo ' + book.bookId
  }));
  const pageCommand = categoryId
    ? '.fizzo category ' + categoryId
    : query
      ? '.fizzo catalog search ' + query
      : '.fizzo catalog all';
  if (pageData.hasPrevious) rows.push({
    header: 'NAVIGATION · PREVIOUS PAGE',
    title: '← Buku sebelumnya',
    description: 'Kembali ke halaman ' + (pageData.page - 1) + '.',
    id: pageCommand + ' --page ' + (pageData.page - 1)
  });
  if (pageData.hasNext) rows.push({
    header: 'NAVIGATION · NEXT PAGE',
    title: 'Buku berikutnya →',
    description: 'Lanjut ke halaman ' + (pageData.page + 1) + '.',
    id: pageCommand + ' --page ' + (pageData.page + 1)
  });
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Fizzo Library · Book IDs',
      sections: [{
        title: '01 · CURATED BOOK DIRECTORY',
        highlight_label: 'BOOK PAGE ' + pageData.page + '/' + pageData.pageCount + ' · ' + pageData.total + ' TITLES',
        rows
      }]
    })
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


function decodeFizzoSearchText(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#0*38;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\u0026/gi, '&')
    .replace(/\\x26/gi, '&')
    .replace(/\\\//g, '/');
}

function normalizeFizzoShareUrl(value, depth = 0) {
  if (depth > 2) return null;
  const raw = decodeFizzoSearchText(value).trim().replace(/[),.;!?]+$/, '');
  let url;
  try {
    url = new URL(raw.startsWith('//') ? 'https:' + raw : raw);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;

  const host = url.hostname.toLowerCase();
  if ((host === 'bing.com' || host.endsWith('.bing.com')) && url.pathname === '/ck/a') {
    const encoded = url.searchParams.get('u') || '';
    if (encoded.startsWith('a1')) {
      try {
        const decoded = Buffer.from(encoded.slice(2), 'base64url').toString('utf8');
        const nested = normalizeFizzoShareUrl(decoded, depth + 1);
        if (nested) return nested;
      } catch {}
    }
  }
  if (['google.com', 'www.google.com', 'duckduckgo.com', 'html.duckduckgo.com'].includes(host)) {
    for (const key of ['url', 'q', 'uddg', 'u']) {
      const target = url.searchParams.get(key);
      if (target) {
        let decoded = target;
        try { decoded = decodeURIComponent(decoded); } catch {}
        const nested = normalizeFizzoShareUrl(decoded, depth + 1);
        if (nested) return nested;
      }
    }
    return null;
  }

  if (url.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(host)
    || url.pathname !== '/page/share/') return null;
  const bookId = url.searchParams.get('bid') || url.searchParams.get('book_id') || '';
  if (!/^\d{10,30}$/.test(bookId)) return null;
  return {
    bookId,
    shareUrl: 'https://www.fizzo.org/page/share/?bid=' + bookId
  };
}

export function extractFizzoBookCandidates(results = []) {
  const found = [];
  const seen = new Set();
  for (const result of Array.isArray(results) ? results : []) {
    const sources = [
      result?.url, result?.link, result?.displayUrl,
      result?.snippet, result?.description, result?.content, result?.excerpt
    ].filter(Boolean);
    const candidateUrls = [];
    for (const source of sources) {
      const decoded = decodeFizzoSearchText(source);
      const trimmed = decoded.trim();
      if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) candidateUrls.push(trimmed);
      const matches = decoded.match(/https?:\/\/[^\s<>"']+/gi) || [];
      candidateUrls.push(...matches);
    }

    let candidate = null;
    for (const url of candidateUrls) {
      candidate = normalizeFizzoShareUrl(url);
      if (candidate) break;
    }
    if (!candidate || seen.has(candidate.bookId)) continue;
    seen.add(candidate.bookId);
    const title = String(result?.title || result?.name || 'Novel Fizzo')
      .replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    const description = String(result?.snippet || result?.description || result?.content || result?.excerpt || '')
      .replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
    found.push({
      bookId: candidate.bookId,
      shareUrl: candidate.shareUrl,
      title: title || 'Novel Fizzo',
      description
    });
  }
  return found;
}

const FIZZO_DISCOVERY_PROVIDERS = ['google', 'ddg', 'bing'];
const FIZZO_DISCOVERY_PAGE_SIZE = 6;

function uniqueBookCandidates(items = []) {
  const seen = new Set();
  return items.filter(item => {
    if (!item?.bookId || seen.has(item.bookId)) return false;
    seen.add(item.bookId);
    return true;
  });
}

/**
 * Query public web indexes explicitly. Each result must resolve to a verified
 * HTTPS Fizzo share page with a numeric bid/book_id. Index results are not the
 * private Fizzo catalogue and can be incomplete or change independently.
 */
export async function discoverFizzoBookCandidates(search, {
  query = '',
  page = 1,
  limit = FIZZO_DISCOVERY_PAGE_SIZE,
  timeoutMs = 9000,
  providers = FIZZO_DISCOVERY_PROVIDERS
} = {}) {
  if (typeof search !== 'function') throw new TypeError('Fizzo discovery search function is required.');
  const keyword = String(query || '').trim().replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').slice(0, 120);
  const queries = keyword
    ? [
        'site:fizzo.org/page/share/ ' + keyword,
        '"fizzo.org/page/share/" ' + keyword,
        'inurl:page/share/ fizzo ' + keyword
      ]
    : [
        'site:fizzo.org/page/share/ novel cerita Indonesia',
        '"fizzo.org/page/share/?bid=" novel',
        'inurl:page/share/ Fizzo novel Indonesia'
      ];
  const attempts = [];
  const collected = [];
  let hasNextPage = false;
  const target = Math.max(1, Math.min(6, Math.trunc(Number(limit) || 6)));

  for (let queryIndex = 0; queryIndex < queries.length; queryIndex++) {
    const searchQuery = queries[queryIndex];
    // Run independent engines for the same search pattern together. SearchEngine
    // still applies its per-provider limiter, cache, and circuit breaker.
    const outcomes = await Promise.allSettled(providers.map(provider =>
      search(searchQuery, {
        mode: 'web',
        provider,
        limit: 20,
        page,
        timeoutMs
      })
    ));

    outcomes.forEach((outcome, index) => {
      const provider = providers[index];
      if (outcome.status === 'rejected') {
        attempts.push({
          provider, queryIndex: queryIndex + 1, status: 'error',
          message: String(outcome.reason?.message || outcome.reason).slice(0, 160)
        });
        return;
      }
      const foundResult = outcome.value;
      const results = Array.isArray(foundResult?.results) ? foundResult.results : [];
      const candidates = extractFizzoBookCandidates(results);
      collected.push(...candidates);
      hasNextPage ||= Boolean(foundResult?.meta?.hasNextPage);
      attempts.push({
        provider,
        queryIndex: queryIndex + 1,
        status: candidates.length ? 'fizzo_matches' : results.length ? 'no_fizzo_match' : 'empty',
        resultCount: results.length,
        bookCount: candidates.length
      });
    });

    if (uniqueBookCandidates(collected).length >= target) break;
  }

  return {
    query: keyword,
    page,
    results: uniqueBookCandidates(collected).slice(0, 24),
    hasNextPage,
    attempts
  };
}

function fizzoCatalogButton(items, page, hasNext, query = '', searchOptions = {}) {
  const rows = items.map((item, index) => ({
    header: 'BOOK ' + String((page - 1) * 6 + index + 1).padStart(2, '0') + ' · PUBLIC SHARE LINK',
    title: String(item.title || 'Novel Fizzo').replace(/[\r\n]+/g, ' ').trim().slice(0, 72),
    description: 'BOOK ID: ' + item.bookId + (item.description ? ' · ' + item.description : ''),
    id: '.fizzo ' + item.bookId
  }));
  if (page > 1) rows.push({
    header: 'NAVIGATION · PREVIOUS PAGE',
    title: '← Halaman sebelumnya',
    description: 'Kembali ke halaman ' + (page - 1) + '.',
    id: '.fizzo search ' + (query || 'novel') + ' --page ' + (page - 1) + ' --pages ' + (searchOptions.pages || 2) + ' --provider ' + (searchOptions.provider || 'auto')
  });
  if (hasNext) rows.push({
    header: 'NAVIGATION · NEXT PAGE',
    title: 'Halaman berikutnya →',
    description: 'Lanjutkan pencarian pada halaman ' + (page + 1) + '.',
    id: '.fizzo search ' + (query || 'novel') + ' --page ' + (page + 1) + ' --pages ' + (searchOptions.pages || 2) + ' --provider ' + (searchOptions.provider || 'auto')
  });
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: 'Fizzo Book Catalog · Pilih Novel',
      sections: [{
        title: '01 · PUBLIC BOOK ID DIRECTORY',
        highlight_label: 'BOOK DIRECTORY · PAGE ' + page,
        rows
      }]
    })
  };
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
  usage: '[keyword|book_id/link] [--page n] [--list|--chapters] [--limit 1-23]',
  description: 'Cari link share dan Book ID Fizzo yang terindeks, buka detail novel, dan jelajahi daftar bab dengan paginasi.',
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
          ? await ctx.app.canvas.fizzoNovelListCard({ mode: payload.mode || 'list', title: payload.title || 'FIZZO LIST', subtitle: payload.subtitle || '', bookId: payload.bookId || '', items: payload.items || [], page: payload.page || 1, pageCount: payload.pageCount || 1, hasNext: Boolean(payload.hasNext), total: Number(payload.total) || 0, emptyTitle: payload.emptyTitle || '', emptyMessage: payload.emptyMessage || '', emptyHint: payload.emptyHint || '' })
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
        quickReplies: Object.hasOwn(payload, 'quickReplies') ? payload.quickReplies : [{ text: 'Fizzo Library', id: '.fizzo' }],
        ...(payload.urlButtons ? { urlButtons: payload.urlButtons } : website ? { urlButtons: [{ text: 'Fizzo Studio', url: website }] } : {})
      };
      return ctx.reply(message, options);
    };

    if (parsed.view === 'home') {
      const catalog = await loadFizzoCuratedCatalog();
      const categories = catalog.categories.slice(0, 6).map((category, index) => ({
        no: index + 1,
        title: category.title,
        itemId: category.books.length + ' BOOKS',
        subtitle: category.description,
        iconIndex: index
      }));
      return renderAndReply([
        '*FIZZO NOVEL · LIBRARY*',
        'Katalog pilihan: ' + catalog.totalBooks + ' judul · ' + catalog.categories.length + ' kategori.',
        '',
        'Pilih kategori atau buka seluruh daftar judul untuk melihat Book ID.',
        'Gunakan pencarian publik jika judul yang kamu cari belum ada dalam katalog pilihan.',
        '',
        'Command utama: .fizzo'
      ].join('\n'), {
        cardMode: 'list',
        mode: 'home',
        title: 'FIZZO NOVEL LIBRARY',
        items: categories,
        page: 1,
        pageCount: 1,
        subtitle: '21 CURATED TITLES · 7 CATEGORIES · PUBLIC DISCOVERY',
        nativeButtons: [menuButton()],
        quickReplies: [
          { text: 'Browse Categories', id: '.fizzo catalog' },
          { text: 'All 21 Books', id: '.fizzo catalog all' }
        ],
        urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
      });
    }

    if (parsed.view === 'categories') {
      const catalog = await loadFizzoCuratedCatalog();
      const pageSize = 6;
      const pageCount = Math.max(1, Math.ceil(catalog.categories.length / pageSize));
      if (parsed.page > pageCount) return ctx.reply('Halaman kategori tidak tersedia. Total halaman: ' + pageCount + '.');
      const pageCategories = catalog.categories.slice((parsed.page - 1) * pageSize, parsed.page * pageSize);
      return renderAndReply([
        '*FIZZO LIBRARY · CATEGORY DIRECTORY*',
        'Kategori: ' + catalog.categories.length + ' · Judul terdaftar: ' + catalog.totalBooks,
        'Halaman: ' + parsed.page + '/' + pageCount,
        '',
        'Pilih kategori untuk melihat daftar judul novel dan Book ID.'
      ].join('\n'), {
        cardMode: 'list',
        mode: 'categories',
        title: 'FIZZO NOVEL CATEGORIES',
        items: pageCategories.map((category, index) => ({
          no: (parsed.page - 1) * pageSize + index + 1,
          title: category.title,
          itemId: category.books.length + ' NOVELS',
          subtitle: category.description,
          iconIndex: (parsed.page - 1) * pageSize + index
        })),
        page: parsed.page,
        pageCount,
        nativeButtons: [categoryDirectoryButton(pageCategories, parsed.page, pageCount)],
        quickReplies: [
          { text: 'All 21 Books', id: '.fizzo catalog all' },
          { text: 'Fizzo Home', id: '.fizzo' }
        ],
        urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
      });
    }

    if (parsed.view === 'curated' || parsed.view === 'category' || parsed.view === 'curated-search') {
      if (parsed.view === 'curated-search' && parsed.catalogQuery.length < 2) {
        return renderAndReply([
          '*FIZZO LIBRARY · FIND A TITLE*',
          'Masukkan minimal dua karakter setelah `.fizzo catalog search`.',
          'Pencarian memeriksa judul, Book ID, dan nama kategori pada 21 judul kurasi.',
          'Contoh: `.fizzo catalog search Terikat Obsesimu`'
        ].join('\n'), {
          mode: 'curated', title: 'SEARCH CURATED LIBRARY', items: [],
          nativeButtons: [menuButton()],
          quickReplies: [{ text: 'All 21 Books', id: '.fizzo catalog all' }]
        });
      }
      const pageData = await getFizzoCatalogPage({
        categoryId: parsed.categoryId,
        query: parsed.view === 'curated-search' ? parsed.catalogQuery : '',
        page: parsed.page,
        pageSize: 6
      });
      if (parsed.view === 'category' && !pageData.category) {
        return ctx.reply('Kategori tidak ditemukan. Buka .fizzo catalog untuk melihat kategori yang tersedia.');
      }
      if (!pageData.total) return ctx.reply('Tidak ada judul pada halaman katalog ini.');
      const categoryTitle = pageData.category?.title || 'Semua kategori';
      const title = parsed.view === 'category' ? categoryTitle
        : parsed.view === 'curated-search' ? 'Hasil pencarian: ' + parsed.catalogQuery
          : 'Seluruh judul pilihan Fizzo';
      return renderAndReply([
        '*FIZZO LIBRARY · BOOK DIRECTORY*',
        parsed.view === 'curated-search'
          ? 'Pencarian katalog: ' + parsed.catalogQuery
          : 'Kategori: ' + categoryTitle,
        'Halaman: ' + pageData.page + '/' + pageData.pageCount,
        'Judul ditemukan: ' + pageData.total,
        '',
        'Setiap baris menampilkan judul dan Book ID. Pilih buku untuk melihat detail dan daftar bab.'
      ].join('\n'), {
        cardMode: 'list',
        mode: 'curated',
        title,
        subtitle: parsed.view === 'curated-search' ? 'SAVED LIBRARY SEARCH · ' + parsed.catalogQuery : categoryTitle,
        bookId: '',
        items: pageData.items.map((book, index) => ({
          no: (pageData.page - 1) * 6 + index + 1,
          title: book.title,
          itemId: book.bookId,
          subtitle: book.categoryTitle || categoryTitle
        })),
        page: pageData.page,
        pageCount: pageData.pageCount,
        nativeButtons: [curatedBookButton(pageData, {
          categoryId: parsed.view === 'category' ? parsed.categoryId : '',
          query: parsed.view === 'curated-search' ? parsed.catalogQuery : ''
        })],
        quickReplies: [
          { text: 'Browse Categories', id: '.fizzo catalog' },
          { text: 'Search Saved Library', id: '.fizzo catalog search' }
        ],
        urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
      });
    }

    if (parsed.view === 'search') {
      const query = parsed.query;
      if (!query) return renderAndReply([
        '*FIZZO NOVEL · PUBLIC SEARCH*',
        'Masukkan judul, genre, atau kata kunci setelah command .fizzo search.',
        'Contoh: .fizzo search romance fantasy',
        '',
        'Pencarian memeriksa halaman share publik yang terindeks. Untuk daftar 21 judul pilihan, buka .fizzo catalog.'
      ].join('\n'), {
        mode: 'catalog',
        title: 'SEARCH PUBLIC FIZZO',
        nativeButtons: [menuButton()],
        quickReplies: [{ text: 'Curated Library', id: '.fizzo catalog' }]
      });
      const search = ctx.app.googleSearch || googleSearch;
      let webResults = { results: [], hasNextPage: false, attempts: [] };
      let ddgResults = { items: [], hasNextPage: false, blocked: false, error: null, attempts: [] };

      try {
        const publicIndex = ctx.app.fizzoPublicIndex || PUBLIC_INDEX;
        if (['auto', 'google', 'bing', 'ddg'].includes(parsed.provider)) {
          const providers = parsed.provider === 'auto'
            ? ['google', 'ddg', 'bing']
            : [parsed.provider];
          webResults = await discoverFizzoBookCandidates(search, {
            query,
            page: parsed.page,
            limit: 6,
            timeoutMs: 9000,
            providers
          });
        }
        if (['auto', 'ddg', 'ddg-html', 'ddg-lite', 'bing-rss'].includes(parsed.provider)) {
          ddgResults = await publicIndex.search(query, {
            pages: parsed.pages,
            delayMs: parsed.delayMs,
            timeoutMs: 15000,
            exact: parsed.exact,
            scope: parsed.scope,
            provider: ['ddg-html', 'ddg-lite', 'bing-rss'].includes(parsed.provider)
              ? parsed.provider
              : 'auto'
          });
        }
      } catch (error) {
        ctx.app.logger.warn({ code: error.code || null, page: parsed.page }, 'Fizzo index search provider failed');
        ddgResults.error ||= String(error.message || error).slice(0, 180);
      }

      const combined = new Map();
      for (const item of [...(webResults.results || []), ...(ddgResults.items || [])]) {
        const bookId = String(item.bookId || '');
        if (!/^\d{10,30}$/.test(bookId)) continue;
        const shareUrl = safePublicUrl(item.shareUrl || item.url);
        if (!shareUrl) continue;
        const host = new URL(shareUrl).hostname.toLowerCase();
        if (!['fizzo.org', 'www.fizzo.org'].includes(host)
          || new URL(shareUrl).pathname !== '/page/share/') continue;
        const previous = combined.get(bookId);
        combined.set(bookId, {
          bookId,
          title: String(item.title || previous?.title || 'Novel Fizzo').replace(/[\r\n]+/g, ' ').trim().slice(0, 100),
          description: String(item.description || previous?.description || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 140),
          shareUrl: 'https://www.fizzo.org/page/share/?bid=' + bookId
        });
      }
      let candidates = [...combined.values()];
      if (parsed.verify && candidates.length) {
        const verified = [];
        for (const item of candidates.slice(0, 6)) {
          try { verified.push(await publicIndex.verifySharePage({ ...item, url: item.shareUrl })); }
          catch { verified.push(item); }
        }
        const verifiedMap = new Map(verified.map(item => [item.bookId, item]));
        candidates = candidates.map(item => verifiedMap.get(item.bookId) || item);
      }

      const offset = (parsed.page - 1) * FIZZO_DISCOVERY_PAGE_SIZE;
      const pageItems = candidates.slice(offset, offset + FIZZO_DISCOVERY_PAGE_SIZE);
      const hasNext = candidates.length > offset + FIZZO_DISCOVERY_PAGE_SIZE
        || Boolean(webResults.hasNextPage)
        || Boolean(ddgResults.hasNextPage);
      ctx.app.logger.info({
        page: parsed.page,
        pagesRequested: parsed.pages,
        provider: parsed.provider,
        candidateCount: candidates.length,
        webAttempts: webResults.attempts || [],
        ddgBlocked: Boolean(ddgResults.blocked),
        ddgFetchedPages: ddgResults.fetchedPages || 0
      }, 'Fizzo public search completed');

      const webFailures = (webResults.attempts || [])
        .filter(attempt => attempt.status === 'error')
        .map(attempt => String(attempt.provider || 'web') + ': ' + String(attempt.message || 'fetch error'));
      const providerFailures = [...webFailures, ...(ddgResults.error ? ['Index: ' + String(ddgResults.error)] : [])];
      const providerFailureSummary = [...new Set(providerFailures)].slice(0, 3).join(' · ').slice(0, 260);
      const providerUnavailable = pageItems.length === 0 && providerFailures.length > 0;
      const message = pageItems.length
        ? [
          '*FIZZO NOVEL · PUBLIC DISCOVERY*',
          'Kata kunci: ' + query,
          'Book ID ditemukan: ' + pageItems.length,
          'Halaman hasil: ' + parsed.page + (hasNext ? ' · ada hasil lanjutan' : ' · halaman saat ini'),
          '',
          'Pilih judul untuk membuka detail buku. Book ID tersedia pada deskripsi setiap baris.',
          providerFailures.length ? 'Catatan: sebagian provider tidak merespons; hasil valid tetap ditampilkan.' : ''
        ].filter(Boolean).join('\n')
        : [
          '*FIZZO NOVEL · PUBLIC DISCOVERY*',
          'Kata kunci: ' + query,
          '',
          ddgResults.blocked
            ? 'Provider pencarian meminta verifikasi atau membatasi permintaan. Pencarian dihentikan tanpa melewati challenge.'
            : providerUnavailable
              ? 'Provider pencarian publik tidak dapat dijangkau. Ini bukan bukti bahwa judul tidak tersedia di Fizzo.'
              : 'Belum ditemukan halaman share Fizzo dengan Book ID valid untuk kata kunci ini.',
          'Katalog pilihan 21 judul tetap tersedia melalui .fizzo catalog.',
          providerFailureSummary ? 'Status provider: ' + providerFailureSummary : '',
          providerUnavailable ? 'Coba: .fizzo search ' + query + ' --provider bing-rss' : ''
        ].filter(Boolean).join('\n');
      return renderAndReply(message, {
        cardMode: 'list',
        mode: 'search',
        title: query,
        items: pageItems.map((item, index) => ({
          no: offset + index + 1,
          title: item.title,
          itemId: item.bookId,
          subtitle: item.description
        })),
        page: parsed.page,
        pageCount: Math.max(parsed.page, Math.ceil(candidates.length / FIZZO_DISCOVERY_PAGE_SIZE) || 1),
        hasNext,
        emptyTitle: ddgResults.blocked ? 'INDEX ACCESS LIMITED' : providerUnavailable ? 'SEARCH PROVIDERS UNAVAILABLE' : 'NO PUBLIC MATCHES',
        emptyMessage: ddgResults.blocked
          ? 'The public index asked for a retry or human verification.'
          : providerUnavailable
            ? 'Search providers did not return a usable response. The curated directory remains available.'
            : 'No indexed public Fizzo share pages matched this query.',
        emptyHint: providerUnavailable ? 'RETRY WITH BING RSS · .fizzo search ' + query + ' --provider bing-rss' : 'BROWSE THE CURATED LIBRARY · .fizzo catalog',
        nativeButtons: pageItems.length || hasNext || parsed.page > 1
          ? [fizzoCatalogButton(pageItems, parsed.page, hasNext, query, { pages: parsed.pages, provider: parsed.provider })]
          : [menuButton()],
        quickReplies: [
          { text: 'Curated Library', id: '.fizzo catalog' },
          { text: 'Search Again', id: '.fizzo search' }
        ],
        urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
      });
    }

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

    if (parsed.catalog || !parsed.input) {
      const query = parsed.input.trim();
      try {
        const search = ctx.app.googleSearch || googleSearch;
        const found = await discoverFizzoBookCandidates(search, {
          query,
          page: parsed.page,
          limit: FIZZO_DISCOVERY_PAGE_SIZE,
          timeoutMs: 9000
        });
        const candidates = found.results;
        const pageItems = candidates.slice(0, FIZZO_DISCOVERY_PAGE_SIZE);
        const hasNext = Boolean(found.hasNextPage);
        ctx.app.logger.info({
          page: parsed.page,
          queryLength: query.length,
          candidateCount: candidates.length,
          attempts: found.attempts
        }, 'Fizzo public multi-provider discovery completed');
        const message = pageItems.length
          ? [
            '*FIZZO NOVEL · BOOK DISCOVERY*',
            'Kata kunci: ' + (query || 'Novel populer Indonesia'),
            'Halaman indeks: ' + parsed.page + (hasNext ? ' · masih ada hasil berikutnya' : ' · halaman terakhir'),
            'Book ID ditemukan: ' + pageItems.length,
            '',
            'Setiap baris menampilkan judul hasil indeks dan Book ID dari halaman share Fizzo yang tervalidasi.',
            'Pilih novel untuk membuka detail resmi, menyalin Book ID, atau masuk ke daftar bab.'
          ].join('\n')
          : [
            '*FIZZO NOVEL · BOOK DISCOVERY*',
            'Kata kunci: ' + (query || 'Novel populer Indonesia'),
            'Halaman indeks: ' + parsed.page,
            '',
            hasNext
              ? 'Belum ada Book ID Fizzo yang valid pada halaman indeks ini. Hasil web berikutnya masih tersedia; gunakan tombol halaman berikutnya.'
              : parsed.page > 1
                ? 'Tidak ada Book ID valid pada halaman ini. Gunakan tombol halaman sebelumnya atau ubah kata kunci.'
                : 'Belum ditemukan halaman share Fizzo dengan Book ID valid pada indeks publik untuk pencarian ini.',
            'Pencarian ini menggunakan indeks web publik, bukan katalog internal Fizzo yang lengkap.',
            'Kamu juga dapat memasukkan Book ID atau link share resmi secara langsung.'
          ].join('\n');
        return renderAndReply(message, {
          cardMode: 'list',
          mode: 'catalog',
          title: query || 'FIZZO BOOK DISCOVERY',
          items: pageItems.map((item, index) => ({
            no: (parsed.page - 1) * 6 + index + 1,
            title: item.title,
            itemId: item.bookId
          })),
          page: parsed.page,
          pageCount: parsed.page,
          hasNext,
          nativeButtons: (pageItems.length || hasNext || parsed.page > 1)
            ? [fizzoCatalogButton(pageItems, parsed.page, hasNext, query)]
            : [menuButton()],
          quickReplies: [
            { text: 'Cari Novel Fizzo', id: '.fizzo' },
            ...(query ? [{ text: 'Cari Kata Kunci', id: '.fizzo ' + query }] : [])
          ],
          urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
        });
      } catch (error) {
        ctx.app.logger.warn({ err: error, page: parsed.page }, 'Fizzo public web discovery failed');
        return renderAndReply([
          '*FIZZO NOVEL · DISCOVERY UNAVAILABLE*',
          'Pencarian link share publik sedang tidak tersedia.',
          'Kirim Book ID/link share untuk membuka detail secara langsung.',
          'Sumber: https://www.fizzo.org/'
        ].join('\n'), {
          mode: 'error',
          title: 'DISCOVERY UNAVAILABLE',
          nativeButtons: [menuButton()],
          quickReplies: [{ text: 'Coba lagi', id: '.fizzo' }],
          urlButtons: [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]
        });
      }
    }

    const providers = ctx.app.featureProviders;
    if (!providers) return ctx.reply('Feature Provider Engine belum tersedia. Periksa startup bot.');

    try {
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
      if (parsed.action === 'detail') {
        return renderAndReply(message, {
          mode: parsed.action,
          title: data.title,
          author: data.author,
          category: data.category,
          chapterCount: data.totalChaptersPreview,
          synopsis: data.synopsis,
          bookId: data.bookId,
          nativeButtons: [copyValueButton('Copy Book ID', 'copy_fizzo_book_id', data.bookId)],
          quickReplies: [{ text: 'Daftar Bab', id: '.fizzo ' + data.bookId + ' --list' }],
          urlButtons: [{ text: 'Buka di Fizzo', url: data.url }]
        });
      }
      return renderAndReply(message, {
        mode: parsed.action,
        title: data.title,
        author: data.author,
        category: data.category,
        chapterCount: data.total,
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

      // Curated book records remain useful when the live Fizzo metadata endpoint is unavailable.
      if (parsed.view === 'book') {
        try {
          const bookId = parseFizzoBookId(parsed.input);
          const curated = await getFizzoCatalogPage({ query: bookId, pageSize: 6 });
          const book = curated.items.find(item => item.bookId === bookId);
          if (book) {
            return renderAndReply([
              '*FIZZO NOVEL · CURATED BOOK DETAIL*',
              'Judul: ' + book.title,
              'Kategori: ' + book.categoryTitle,
              'Book ID: ' + book.bookId,
              '',
              'Metadata lengkap belum dapat diambil dari Fizzo saat ini. Book ID dan tautan share resmi tetap tersedia.',
              'Kirim .fizzo ' + book.bookId + ' --list untuk mencoba daftar chapter preview.'
            ].join('\n'), {
              mode: 'detail',
              title: book.title,
              category: book.categoryTitle,
              bookId: book.bookId,
              synopsis: 'Metadata upstream sedang tidak tersedia. Gunakan tautan share resmi untuk melanjutkan.',
              nativeButtons: [copyValueButton('Copy Book ID', 'copy_fizzo_book_id', book.bookId)],
              quickReplies: [{ text: 'Fizzo List', id: '.fizzo ' + book.bookId + ' --list' }],
              urlButtons: [{ text: 'Buka Novel di Fizzo', url: book.shareUrl }]
            });
          }
        } catch {}
      }
      return renderAndReply('Fizzo Novel: ' + String(error.message || error).slice(0, 600), {
        mode: 'error',
        title: 'DATA UNAVAILABLE',
        synopsis: 'Provider Fizzo belum dapat mengambil data. Periksa koneksi atau coba kembali setelah cooldown.'
      });
    }
  }
};
