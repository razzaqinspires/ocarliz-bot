import test from 'node:test';
import assert from 'node:assert/strict';
import fizzoPlugin, {
  discoverFizzoBookCandidates,
  extractFizzoBookCandidates,
  parseFizzoCommandArgs
} from '../src/plugins/user/fizzo.js';

const BOOK_ID = '7715522812051455230';
const SHARE_URL = 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID;

function context(args = [], providerResult = null, chapterRecords = new Map(), {
  webResults = [],
  ddgResult = null
} = {}) {
  const sent = [];
  const logged = [];
  const ctx = {
    args,
    prefix: '.',
    publicUrl: 'https://bot.example',
    serialized: { command: 'fizzo' },
    plugin: { name: 'fizzo' },
    app: {
      async googleSearch(query, options) {
        logged.push(['search', query, options]);
        return typeof webResults === 'function' ? webResults(query, options) : webResults;
      },
      fizzoPublicIndex: {
        async search(query, options) {
          logged.push(['ddg', query, options]);
          return typeof ddgResult === 'function'
            ? ddgResult(query, options)
            : ddgResult || { items: [], hasNextPage: false, blocked: false, error: null, fetchedPages: 0 };
        },
        async verifySharePage(item) { return item; }
      },
      databases: {
        get(name) {
          assert.equal(name, 'fizzo-chapter-index');
          return {
            get(key, fallback = undefined) { return chapterRecords.has(key) ? chapterRecords.get(key) : fallback; },
            async set(key, value) { chapterRecords.set(key, value); return value; },
            async delete(key) { return chapterRecords.delete(key); }
          };
        }
      },
      featureProviders: {
        async execute(feature, input, options) {
          assert.equal(feature, 'fizzo.novel.catalog');
          const result = typeof providerResult === 'function'
            ? providerResult(input)
            : providerResult;
          if (!result) throw new Error('No mocked provider response.');
          if (options?.validateResult) await options.validateResult(result);
          return {
            result,
            provider: { id: 'fizzo-novel-rin-imup', name: 'Fizzo Novel', team: 'Rin imup' },
            attempts: [{ providerId: 'fizzo-novel-rin-imup', status: 'success' }]
          };
        }
      },
      canvas: {
        async fizzoNovelCard(payload) {
          logged.push(['image', payload]);
          return Buffer.from('fizzo-landscape-png');
        },
        async fizzoNovelListCard(payload) {
          logged.push(['list-image', payload]);
          return Buffer.from('fizzo-library-png');
        }
      },
      logger: { info(...values) { logged.push(values); }, warn(...values) { logged.push(values); } }
    },
    async react() { throw new Error('Fizzo must not emit a screen reaction.'); },
    async reply(message, options = {}) {
      sent.push({ message: String(message), options });
      return message;
    }
  };
  return { ctx, sent, logged, chapterRecords };
}

function listParams(response) {
  const button = response.options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button, 'single_select must be present');
  const params = JSON.parse(button.buttonParamsJson);
  assert.ok(params.sections.length > 0);
  assert.ok(params.sections.every(section =>
    typeof section.highlight_label === 'string' && section.highlight_label.trim().length > 0
  ));
  return params;
}
function successBookData(bookId = BOOK_ID, overrides = {}) {
  return {
    ok: true,
    status: 200,
    creator: 'Rin imup',
    source: 'internal-test',
    data: {
      bookId,
      title: 'Terikat Obsesimu',
      author: 'Penulis Uji',
      synopsis: 'Sinopsis uji metadata.',
      cover: '',
      language: 'id',
      categories: [{ id: 'romance', name: 'Romansa' }],
      category: 'Romansa',
      totalChaptersPreview: 2,
      url: 'https://www.fizzo.org/page/share/?bid=' + bookId,
      note: 'Preview title only.',
      ...overrides
    }
  };
}

test('.fizzo opens the actual curated library instead of a help-only list', async () => {
  const target = context([]);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /FIZZO NOVEL · LIBRARY/);
  assert.match(response.message, /21 judul · 7 kategori/);
  assert.ok(Buffer.isBuffer(response.options.image));
  const homeCanvas = target.logged.find(item => item[0] === 'list-image')?.[1];
  assert.equal(homeCanvas.pageCount, 1);
  assert.equal(homeCanvas.subtitle, '21 CURATED TITLES · 7 CATEGORIES · PUBLIC DISCOVERY');
  const params = listParams(response);
  const ids = params.sections.flatMap(section => section.rows.map(row => row.id));
  assert.ok(ids.includes('.fizzo catalog'));
  assert.ok(ids.includes('.fizzo catalog all'));
  assert.ok(ids.includes('.fizzo catalog search'));
  assert.ok(ids.includes('.fizzo search'));
  assert.ok(ids.includes('.fizzo help list'));
  assert.ok(response.options.quickReplies.some(item => item.id === '.fizzo catalog all'));
  assert.equal(target.logged.some(item => item[0] === 'ddg' || item[0] === 'search'), false);
});

test('.fizzo catalog displays seven categories with dotted selection commands and pagination', async () => {
  const target = context(['catalog']);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /CATEGORY DIRECTORY/);
  const params = listParams(response);
  assert.equal(params.sections[0].highlight_label, 'CATEGORY PAGE 1/2');
  assert.equal(params.sections[0].rows.length, 7);
  assert.equal(params.sections[0].rows[0].id, '.fizzo category romansa-pernikahan-ceo');
  assert.equal(params.sections[0].rows.at(-1).id, '.fizzo catalog --page 2');
});

test('.fizzo catalog all shows title and Book ID for the first six curated novels', async () => {
  const target = context(['catalog', 'all']);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /Judul ditemukan: 21/);
  const params = listParams(response);
  assert.equal(params.sections[0].highlight_label, 'BOOK PAGE 1/4 · 21 TITLES');
  assert.equal(params.sections[0].rows.length, 7);
  assert.match(params.sections[0].rows[0].title, /Terikat Obsesimu/);
  assert.match(params.sections[0].rows[0].description, /BOOK ID: 7715522812051455230/);
  assert.equal(params.sections[0].rows[0].id, '.fizzo 7715522812051455230');
  assert.equal(params.sections[0].rows.at(-1).id, '.fizzo catalog all --page 2');
  assert.ok(Buffer.isBuffer(response.options.image));
});

test('.fizzo category opens its books with Book IDs and CTA navigation', async () => {
  const target = context(['category', 'mafia-aksi']);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /Mafia & Aksi/);
  assert.match(response.message, /Judul ditemukan: 2/);
  const params = listParams(response);
  assert.equal(params.sections[0].rows.length, 2);
  assert.match(params.sections[0].rows[0].description, /BOOK ID: 7535581686642244802/);
  assert.equal(params.sections[0].rows[0].id, '.fizzo 7535581686642244802');
});

test('.fizzo search merges public web results and the new DDG scraper provider', async () => {
  const target = context(['search', 'romance', 'CEO'], null, new Map(), {
    webResults: {
      results: [{ title: 'Search Engine Novel', url: 'https://www.fizzo.org/page/share/?bid=7411111111111111111' }],
      meta: { hasNextPage: false }
    },
    ddgResult: {
      items: [{
        bookId: '7422222222222222222',
        title: 'DDG Novel',
        url: 'https://www.fizzo.org/page/share/?bid=7422222222222222222',
        shareUrl: 'https://www.fizzo.org/page/share/?bid=7422222222222222222',
        description: 'Novel result from DDG.'
      }],
      hasNextPage: true,
      blocked: false,
      fetchedPages: 2,
      error: null,
      attempts: [{ provider: 'ddg-html', status: 'fizzo_matches', bookCount: 1 }]
    }
  });
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /PUBLIC DISCOVERY/);
  assert.match(response.message, /romance CEO/);
  assert.match(response.message, /Book ID ditemukan: 2/);
  const params = listParams(response);
  assert.equal(params.sections[0].rows.length, 3, 'two books plus one pagination action');
  assert.equal(params.sections[0].rows[0].id, '.fizzo 7411111111111111111');
  assert.equal(params.sections[0].rows[1].id, '.fizzo 7422222222222222222');
  assert.equal(params.sections[0].rows[2].id, '.fizzo search romance CEO --page 2 --pages 2 --provider auto');
  assert.ok(target.logged.some(item => item[0] === 'ddg'));
  assert.ok(response.options.quickReplies.some(item => item.id === '.fizzo catalog'));
});

test('.fizzo search can use DDG HTML directly and passes safe pagination/rate-limit options', async () => {
  const target = context(['search', 'CEO', '--provider', 'ddg-html', '--pages', '5', '--delay', '3000', '--exact']);
  target.ctx.app.fizzoPublicIndex.search = async (query, options) => {
    target.logged.push(['ddg-direct', query, options]);
    return {
      items: [{ bookId: BOOK_ID, title: 'Terikat Obsesimu', url: SHARE_URL, shareUrl: SHARE_URL }],
      blocked: false, hasNextPage: false, fetchedPages: 5, error: null
    };
  };
  await fizzoPlugin.execute(target.ctx);
  const call = target.logged.find(item => item[0] === 'ddg-direct');
  assert.equal(call[1], 'CEO');
  assert.deepEqual(call[2], {
    pages: 5, delayMs: 3000, timeoutMs: 15000, exact: true, scope: 'share', provider: 'ddg-html'
  });
});

test('.fizzo search reports DDG challenge/rate limits without hiding the curated library', async () => {
  const target = context(['search', 'novel misteri'], null, new Map(), {
    ddgResult: {
      items: [], blocked: true, hasNextPage: false, fetchedPages: 1,
      error: 'ddg-html meminta verifikasi anti-bot/CAPTCHA.'
    }
  });
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /meminta verifikasi|membatasi permintaan/i);
  assert.ok(target.sent[0].message.includes('.fizzo catalog'));
  assert.ok(listParams(target.sent[0]).sections.length);
});

test('.fizzo detail displays Book ID copy and chapter list CTA without internal credits', async () => {
  const target = context([BOOK_ID], () => successBookData());
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /Terikat Obsesimu/);
  assert.match(response.message, new RegExp(BOOK_ID));
  assert.ok(response.options.nativeButtons.some(item => item.name === 'cta_copy'));
  assert.ok(response.options.quickReplies.some(item => item.id === '.fizzo ' + BOOK_ID + ' --list'));
  assert.doesNotMatch(response.message + JSON.stringify(response.options), /Rin imup|by Arifi Razzaq|Remake by Arifi Razzaq/i);
});

test('.fizzo curated Book ID still opens the correct title when upstream detail is unavailable', async () => {
  const target = context([BOOK_ID], () => {
    throw new Error('Fizzo upstream timeout');
  });
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /Terikat Obsesimu/);
  assert.match(target.sent[0].message, new RegExp(BOOK_ID));
  assert.ok(target.sent[0].options.nativeButtons.some(item => item.name === 'cta_copy'));
  assert.ok(target.sent[0].options.urlButtons.some(item => item.url === SHARE_URL));
});

test('.fizzo provider preview returns one interactive Chapter ID list with CTA Copy', async () => {
  const items = Array.from({ length: 8 }, (_, index) => ({ no: index + 1, title: 'Bab ' + (index + 1), itemId: 'chapter-' + (index + 1) }));
  const target = context([BOOK_ID, '--list'], input => ({
    ok: true, status: 200, data: {
      bookId: input.bookId, title: 'Novel Fizzo', author: 'Penulis',
      total: items.length, availablePreview: items.length, items,
      url: SHARE_URL, note: 'ID bab preview.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /FIZZO LIST/);
  assert.match(response.message, new RegExp(BOOK_ID));
  const params = listParams(response);
  assert.equal(params.sections[0].highlight_label, 'PAGE 1/2 · COPY ID');
  assert.equal(params.sections[0].rows.length, 7);
  assert.ok(params.sections[0].rows[0].description.includes('ID: chapter-1'));
  assert.equal(params.sections[0].rows.at(-1).id, '.fizzo ' + BOOK_ID + ' --list --limit 23 --page 2');
  assert.equal(target.chapterRecords.get('chapter-1').bookId, BOOK_ID);
});

test('a bare Chapter ID opens selected chapter actions with Book ID and Chapter ID Copy buttons', async () => {
  const record = {
    chapterId: '7334243451098280698', bookId: BOOK_ID, bookTitle: 'Novel Fizzo',
    chapterTitle: 'Bab Tujuh', chapterNo: 7, shareUrl: SHARE_URL,
    updatedAt: Date.now(), expiresAt: Date.now() + 60_000
  };
  const target = context([record.chapterId], () => {
    throw new Error('Stored Chapter ID should be resolved locally.');
  }, new Map([[record.chapterId, record]]));
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /CHAPTER SELECTED/);
  assert.ok(response.message.includes('Book ID: ' + BOOK_ID));
  assert.ok(response.message.includes('Chapter ID: ' + record.chapterId));
  const copies = response.options.nativeButtons.filter(button => button.name === 'cta_copy')
    .map(button => JSON.parse(button.buttonParamsJson));
  assert.deepEqual(copies.map(item => item.copy_code), [record.chapterId, BOOK_ID]);
  assert.deepEqual(response.options.urlButtons, []);
});

test('Fizzo parser exposes one command with stable catalog/search/reader arguments', () => {
  assert.equal(parseFizzoCommandArgs([]).view, 'home');
  assert.equal(parseFizzoCommandArgs(['catalog']).view, 'categories');
  assert.equal(parseFizzoCommandArgs(['catalog', 'all', '--page', '2']).view, 'curated');
  assert.deepEqual(parseFizzoCommandArgs(['catalog', 'search', 'Terikat', 'Obsesimu']).catalogQuery, 'Terikat Obsesimu');
  assert.equal(parseFizzoCommandArgs(['category', 'mafia-aksi']).categoryId, 'mafia-aksi');
  assert.deepEqual(parseFizzoCommandArgs(['search', 'CEO', 'dingin', '--pages', '5', '--provider', 'ddg-html']).query, 'CEO dingin');
  assert.equal(parseFizzoCommandArgs(['search', 'CEO', '--pages', '6']).error.includes('maksimal 5'), true);
  assert.equal(parseFizzoCommandArgs(['search', 'CEO', '--delay', '500']).error.includes('1.200'), true);
  assert.equal(parseFizzoCommandArgs([BOOK_ID]).view, 'book');
  assert.equal(parseFizzoCommandArgs([BOOK_ID, '--list', '--limit', '12']).action, 'chapters');
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--limit', '12']).error, /--chapters atau --list/);
  assert.match(parseFizzoCommandArgs(['search', 'CEO', '--unknown']).error, /tidak dikenal/);
});

test('all user-facing Fizzo labels, canvases, and web content hide internal remake/source credits', async () => {
  const pluginSource = await (await import('node:fs/promises')).readFile('src/plugins/user/fizzo.js', 'utf8');
  const canvasSource = await (await import('node:fs/promises')).readFile('src/services/canvas-service.js', 'utf8');
  const canvasStart = canvasSource.indexOf('async fizzoNovelCard');
  const canvasEnd = canvasSource.indexOf('async menuBanner', canvasStart);
  const visibleCanvas = canvasSource.slice(canvasStart, canvasEnd);
  const html = await (await import('node:fs/promises')).readFile('src/web/public/fizzo.html', 'utf8');
  const js = await (await import('node:fs/promises')).readFile('src/web/public/fizzo.js', 'utf8');
  for (const visibleSource of [pluginSource, visibleCanvas, html, js]) {
    assert.doesNotMatch(visibleSource, /RIN IMUP|Rin imup|Creator:|creator integration/i);
    assert.doesNotMatch(visibleSource, /by Arifi Razzaq|Remake by Arifi Razzaq/i);
  }
});


test('.fizzo catalog search returns filtered curated titles with next-page navigation', async () => {
  const target = context(['catalog', 'search', 'Mafia']);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /Pencarian katalog: Mafia/);
  assert.match(response.message, /Judul ditemukan: 2/);
  const params = listParams(response);
  assert.ok(params.sections[0].highlight_label);
  assert.match(params.sections[0].rows[0].description, /BOOK ID: 7535581686642244802/);
  assert.ok(response.options.image);
});


test('.fizzo search supports Bing RSS as an explicit fallback provider', async () => {
  const target = context(['search', 'romance fantasy', '--provider', 'bing-rss']);
  target.ctx.app.fizzoPublicIndex.search = async (query, options) => {
    target.logged.push(['bing-rss', query, options]);
    return {
      provider: 'bing-rss',
      items: [{ bookId: BOOK_ID, title: 'Terikat Obsesimu', url: SHARE_URL, shareUrl: SHARE_URL }],
      blocked: false, hasNextPage: false, fetchedPages: 1, error: null
    };
  };
  await fizzoPlugin.execute(target.ctx);
  const call = target.logged.find(item => item[0] === 'bing-rss');
  assert.equal(call[1], 'romance fantasy');
  assert.equal(call[2].provider, 'bing-rss');
  assert.match(target.sent[0].message, /Book ID ditemukan: 1/);
});

test('.fizzo search distinguishes unavailable providers from a true empty index result', async () => {
  const target = context(['search', 'romance fantasy'], null, new Map(), {
    webResults: {
      results: [], hasNextPage: false,
      attempts: [
        { provider: 'google', status: 'error', message: 'fetch failed' },
        { provider: 'bing', status: 'error', message: 'fetch failed' }
      ]
    },
    ddgResult: { items: [], blocked: false, error: 'fetch failed | fetch failed', fetchedPages: 0 }
  });
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /tidak dapat dijangkau/);
  assert.match(target.sent[0].message, /bing-rss/);
  const imagePayload = target.logged.find(item => item[0] === 'list-image')?.[1];
  assert.equal(imagePayload.emptyTitle, 'SEARCH PROVIDERS UNAVAILABLE');
});
