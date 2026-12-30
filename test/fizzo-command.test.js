import test from 'node:test';
import assert from 'node:assert/strict';
import fizzoPlugin, { discoverFizzoBookCandidates, extractFizzoBookCandidates, parseFizzoCommandArgs } from '../src/plugins/user/fizzo.js';

const BOOK_ID = '7334240270306753786';
function context(args, providerResult, chapterRecords = new Map(), searchResult = { results: [], meta: { hasNextPage: false } }) {
  const sent = [];
  const logged = [];
  const ctx = {
    args, prefix: '.', publicUrl: 'https://bot.example', serialized: { command: 'fizzo' }, plugin: { name: 'fizzo' },
    app: {
      async googleSearch(query, options) {
        logged.push(['search', query, options]);
        return typeof searchResult === 'function' ? searchResult(query, options) : searchResult;
      },
      databases: { get(name) {
        assert.equal(name, 'fizzo-chapter-index');
        return {
          get(key, fallback = undefined) { return chapterRecords.has(key) ? chapterRecords.get(key) : fallback; },
          async set(key, value) { chapterRecords.set(key, value); return value; },
          async delete(key) { return chapterRecords.delete(key); }
        };
      } },
      featureProviders: {
        async execute(feature, input, options) {
          assert.equal(feature, 'fizzo.novel.catalog');
          const result = providerResult(input);
          if (options?.validateResult) await options.validateResult(result);
          return {
            result, provider: { id: 'fizzo-novel-rin-imup', name: 'Fizzo Novel', team: 'Rin imup' },
            attempts: [{ providerId: 'fizzo-novel-rin-imup', status: 'success' }]
          };
        }
      },
      canvas: { async fizzoNovelCard(payload) { logged.push(['image', payload]); return Buffer.from('fizzo-landscape-png'); }, async fizzoNovelListCard(payload) { logged.push(['list-image', payload]); return Buffer.from('fizzo-list-landscape-png'); } },
      logger: { info(...values) { logged.push(values); }, warn(...values) { logged.push(values); } }
    },
    async react() {},
    async reply(message, options) { sent.push({ message: String(message), options }); return message; }
  };
  return { ctx, sent, logged, chapterRecords };
}
function assertFizzoList(response) {
  const button = response.options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.title, 'Buka Fizzo Journal');
  assert.equal(params.sections.length, 3);
  assert.deepEqual(params.sections.map(section => section.highlight_label), ['POPULAR', 'CHAPTER MODE', 'OFFICIAL SOURCE']);
  assert.ok(params.sections.every(section => section.highlight_label.trim().length > 0));
  const rows = params.sections.flatMap(section => section.rows || []);
  assert.equal(rows.length, 5);
  for (const row of rows) {
    assert.ok(row.title.startsWith('.fizzo'));
    assert.equal(row.id, row.title);
    assert.ok(row.description.length > 12);
    assert.ok(row.header.length > 4);
  }
}

test('.fizzo defaults to a public Book ID discovery list with a complete highlighted next-page button', async () => {
  const firstId = '7334240270306753786';
  const secondId = '7334240270306753799';
  const searchResult = {
    results: [
      {
        title: 'Novel Pertama · Fizzo',
        url: 'https://www.fizzo.org/page/share/?bid=' + firstId,
        snippet: 'Baca cerita pertama di Fizzo.'
      },
      {
        title: 'Novel Kedua · Fizzo',
        url: 'https://fizzo.org/page/share/?bid=' + secondId,
        snippet: 'Baca cerita kedua di Fizzo.'
      }
    ],
    meta: { hasNextPage: true, providerUsed: 'google' }
  };
  const target = context([], () => { throw new Error('Catalog discovery does not call the book detail provider.'); },
    new Map(), searchResult);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /BOOK DISCOVERY/);
  assert.match(response.message, /Book ID ditemukan: 2/);
  assert.ok(Buffer.isBuffer(response.options.image));
  const button = response.options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.title, 'Fizzo Book Catalog · Pilih Novel');
  assert.equal(params.sections[0].highlight_label, 'SEARCH RESULTS · PAGE 1');
  assert.equal(params.sections[0].rows[0].title, 'Novel Pertama · Fizzo');
  assert.equal(params.sections[0].rows[0].description.includes('BOOK ID: ' + firstId), true);
  assert.equal(params.sections[0].rows[0].id, '.fizzo ' + firstId);
  assert.equal(params.sections[0].rows.at(-1).id, '.fizzo list --page 2');
  assert.deepEqual(response.options.quickReplies, [{ text: 'Cari Novel Fizzo', id: '.fizzo' }]);
  assert.deepEqual(response.options.urlButtons, [{ text: 'Fizzo Official', url: 'https://www.fizzo.org/' }]);
  assert.equal(target.logged.find(item => item[0] === 'list-image')[1].mode, 'catalog');
  assert.ok(target.logged.find(item => item[0] === 'search')[1].includes('site:www.fizzo.org/page/share/'));
  assert.deepEqual(target.logged.filter(item => item[0] === 'search').slice(0, 3).map(item => item[2].provider), ['google', 'ddg', 'bing']);
});

test('.fizzo keyword search supports next-page navigation and validates only public Fizzo share links', async () => {
  const bookId = '7334240270306753786';
  const target = context(['romance fantasy', '--page', '2'], () => {
    throw new Error('Keyword discovery must not execute the book-detail provider.');
  }, new Map(), {
    results: [{ title: 'Fantasy Romance', url: 'https://www.fizzo.org/page/share/?bid=' + bookId, snippet: 'Novel fantasy.' }],
    meta: { hasNextPage: false, providerUsed: 'bing' }
  });
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /Kata kunci: romance fantasy/);
  assert.ok(target.logged.filter(item => item[0] === 'search').some(item => item[1].includes('romance fantasy')));
  const params = JSON.parse(target.sent[0].options.nativeButtons[0].buttonParamsJson);
  assert.equal(params.sections[0].highlight_label, 'SEARCH RESULTS · PAGE 2');
  assert.equal(params.sections[0].rows[0].id, '.fizzo ' + bookId);
  assert.deepEqual(extractFizzoBookCandidates([
    { title: 'Bad host', url: 'https://evil.example/page/share/?bid=' + bookId },
    { title: 'Bad path', url: 'https://www.fizzo.org/article/' + bookId },
    { title: 'Insecure share', url: 'http://www.fizzo.org/page/share/?bid=' + bookId },
    { title: 'Good share', url: 'https://www.fizzo.org/page/share/?bid=' + bookId }
  ]).map(item => item.bookId), [bookId]);
});


test('.fizzo discovery queries independent public search engines when the first result set has no Fizzo URLs', async () => {
  const bookA = '7841482087356955902';
  const bookB = '7748488138703502590';
  const bookC = '7654035568321363197';
  const calls = [];
  const target = context([], () => {
    throw new Error('Catalog discovery must not require a manually supplied Book ID.');
  }, new Map(), (query, options) => {
    calls.push({ query, provider: options.provider });
    if (options.provider === 'google') {
      return {
        results: [{ title: 'General search result', url: 'https://example.com/article', snippet: 'No Fizzo share URL.' }],
        meta: { hasNextPage: false, providerUsed: 'google' }
      };
    }
    if (options.provider === 'ddg') {
      return {
        results: [{ title: 'TAKDIR AKIRA', url: 'https://www.fizzo.org/page/share/?bid=' + bookB, snippet: 'Novel Fizzo.' }],
        meta: { hasNextPage: true, providerUsed: 'ddg' }
      };
    }
    if (query.includes('inurl:/page/share/')) {
      return {
        results: [{ title: 'Melati Dan Tuan Muda Lumpuh', url: 'https://www.fizzo.org/page/share/?bid=' + bookC, snippet: 'Novel romance.' }],
        meta: { hasNextPage: false, providerUsed: 'bing' }
      };
    }
    return {
      results: [{ title: 'Dipaksa Menikahi Mafia Cacat', url: 'https://fizzo.org/page/share/?bid=' + bookA, snippet: 'Novel Fizzo.' }],
      meta: { hasNextPage: false, providerUsed: 'bing' }
    };
  });

  await fizzoPlugin.execute(target.ctx);
  assert.equal(calls[0].provider, 'google');
  assert.ok(calls.some(call => call.provider === 'ddg'));
  assert.ok(calls.some(call => call.provider === 'bing'));
  assert.ok(calls.some(call => call.query.includes('inurl:page/share/')));
  assert.match(target.sent[0].message, /Book ID ditemukan: 3/);
  const params = JSON.parse(target.sent[0].options.nativeButtons[0].buttonParamsJson);
  assert.deepEqual(params.sections[0].rows.slice(0, 3).map(row => row.id), [
    '.fizzo ' + bookB,
    '.fizzo ' + bookA,
    '.fizzo ' + bookC
  ]);
});

test('.fizzo discovery default uses a broad Book ID directory query, not an assumed popular-title phrase', async () => {
  const target = context([], () => {
    throw new Error('No detail provider expected.');
  }, new Map(), {
    results: [{ title: 'TAKDIR AKIRA', url: 'https://www.fizzo.org/page/share/?bid=7748488138703502590' }],
    meta: { hasNextPage: false }
  });
  await fizzoPlugin.execute(target.ctx);
  const firstSearch = target.logged.find(item => item[0] === 'search');
  assert.ok(firstSearch[1].includes('site:fizzo.org/page/share/'));
  assert.doesNotMatch(firstSearch[1], /novel populer Indonesia/i);
  assert.match(target.sent[0].message, /Book ID ditemukan: 1/);
});

test('one canonical .fizzo command defaults to detail and renders public metadata', async () => {
  const target = context([BOOK_ID], input => ({
    ok: true, status: 200, data: {
      bookId: input.bookId, title: 'Novel Fizzo', author: 'Rin',
      synopsis: 'Sinopsis publik', language: 'id', category: 'Fantasi',
      totalChaptersPreview: 5, cover: '', url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Katalog publik.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /BOOK DETAIL/);
  assert.match(target.sent[0].message, /Novel Fizzo/);
  assert.match(target.sent[0].message, /Sinopsis publik/);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  const copyBook = target.sent[0].options.nativeButtons.find(item => item.name === 'cta_copy');
  assert.ok(copyBook);
  assert.equal(JSON.parse(copyBook.buttonParamsJson).copy_code, BOOK_ID);
  assert.deepEqual(target.sent[0].options.quickReplies, [{ text: 'Daftar Bab', id: '.fizzo ' + BOOK_ID + ' --list' }]);
  assert.deepEqual(target.sent[0].options.urlButtons, [{ text: 'Buka di Fizzo', url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID }]);
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'detail');
});

test('.fizzo --chapters uses the same command with a bounded preview count', async () => {
  const target = context([BOOK_ID, '--chapters', '--limit', '2'], input => ({
    ok: true, status: 200, data: {
      title: 'Novel Fizzo', author: 'Rin', total: 2, availablePreview: 23,
      items: [{ no: 1, title: 'Bab 1' }, { no: 2, title: 'Bab 2' }],
      url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
      note: 'Daftar judul preview; bukan isi bab.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /CHAPTER PREVIEW/);
  assert.match(target.sent[0].message, /01\. Bab 1/);
  assert.match(target.sent[0].message, /02\. Bab 2/);
  assert.doesNotMatch(target.sent[0].message, /teks lengkap bab/i);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'chapters');
});

test('Fizzo parser keeps legacy syntax but help documents only the single command format', async () => {
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID]), {
    action: 'detail', input: BOOK_ID, limit: 23, list: false, catalog: false, copyId: '', openId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID, '--chapters', '--limit', '10']), {
    action: 'chapters', input: BOOK_ID, limit: 10, list: false, catalog: false, copyId: '', openId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.equal(parseFizzoCommandArgs(['chapters', BOOK_ID, '--limit', '3']).legacyAction, true);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--limit', '2']).error, /hanya digunakan/);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--download']).error, /tidak dikenal/);
  const help = context(['help'], () => { throw new Error('Provider must not run for help.'); });
  await fizzoPlugin.execute(help.ctx);
  assert.match(help.sent[0].message, /\.fizzo \[keyword\|book_id\/link\]/);
  assert.doesNotMatch(help.sent[0].message, /\.fizzo detail|\.fizzo chapters/);
});

test('.fizzo provider failure returns an error card instead of claiming success', async () => {
  const target = context([BOOK_ID], () => ({ ok: false, status: 500, data: { message: 'bad response' } }));
  target.ctx.app.featureProviders.execute = async () => { throw new Error('Fizzo upstream unavailable'); };
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /Fizzo upstream unavailable/);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
  assert.equal(target.logged.find(item => item[0] === 'image')[1].mode, 'error');
});

 
test('Fizzo List displays chapter IDs in a paginated single-select list with a complete highlight label', async () => {
  const items = Array.from({ length: 8 }, (_, index) => ({ no: index + 1, title: 'Bab ' + (index + 1), itemId: 'chapter-' + (index + 1) }));
  const target = context([BOOK_ID, '--list'], input => ({
    ok: true, status: 200, data: {
      bookId: input.bookId, title: 'Novel Fizzo', author: 'Rin', total: items.length,
      availablePreview: items.length, items, url: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID, note: 'ID bab preview.'
    }
  }));
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /FIZZO LIST/);
  assert.match(response.message, new RegExp(BOOK_ID));
  const listButton = response.options.nativeButtons.find(button => button.name === 'single_select');
  assert.ok(listButton);
  const params = JSON.parse(listButton.buttonParamsJson);
  assert.equal(params.title, 'Fizzo List · Pilih Chapter ID');
  assert.equal(params.sections[0].highlight_label, 'PAGE 1/2 · COPY ID');
  assert.equal(params.sections[0].rows.length, 7);
  assert.ok(params.sections[0].rows[0].description.includes('ID: chapter-1'));
  assert.equal(params.sections[0].rows[0].id, '.fizzo chapter-1');
  assert.equal(target.chapterRecords.get('chapter-1').bookId, BOOK_ID);
  assert.equal(target.chapterRecords.get('chapter-1').chapterTitle, 'Bab 1');
  assert.equal(params.sections[0].rows.at(-1).id, '.fizzo ' + BOOK_ID + ' --list --limit 23 --page 2');
  assert.ok(Buffer.isBuffer(response.options.image));
  assert.equal(target.logged.find(item => item[0] === 'list-image')[1].items.length, 6);
});

test('typing a bare Chapter ID opens a read-action list and copy buttons for both IDs', async () => {
  const record = {
    chapterId: '7334243451098280698',
    bookId: BOOK_ID,
    bookTitle: 'Novel Fizzo',
    chapterTitle: 'Bab Tujuh',
    chapterNo: 7,
    shareUrl: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
    updatedAt: Date.now(),
    expiresAt: Date.now() + 60_000
  };
  const records = new Map([[record.chapterId, record]]);
  const target = context([record.chapterId], () => {
    throw new Error('Bare chapter ID must resolve locally, not call the provider.');
  }, records);
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /CHAPTER SELECTED/);
  assert.match(response.message, /Novel: Novel Fizzo/);
  assert.match(response.message, /Bab: 7 · Bab Tujuh/);
  assert.match(response.message, new RegExp('Book ID: ' + BOOK_ID));
  assert.match(response.message, new RegExp('Chapter ID: ' + record.chapterId));
  const list = response.options.nativeButtons.find(button => button.name === 'single_select');
  assert.ok(list);
  const params = JSON.parse(list.buttonParamsJson);
  assert.equal(params.sections[0].highlight_label, 'READ / OPEN');
  assert.equal(params.sections[0].rows[0].id, '.fizzo ' + BOOK_ID + ' --open ' + record.chapterId);
  assert.equal(params.sections[0].rows[1].id, '.fizzo ' + BOOK_ID + ' --list');
  const copies = response.options.nativeButtons.filter(button => button.name === 'cta_copy')
    .map(button => JSON.parse(button.buttonParamsJson));
  assert.deepEqual(copies.map(item => item.copy_code), [record.chapterId, BOOK_ID]);
  assert.deepEqual(copies.map(item => item.display_text), ['Copy Chapter ID', 'Copy Book ID']);
  assert.deepEqual(response.options.urlButtons, []);
  assert.ok(Buffer.isBuffer(response.options.image));
});

test('opening a selected chapter returns the official Fizzo share URL and a Fizzo List quick reply', async () => {
  const record = {
    chapterId: '7334243451098280698', bookId: BOOK_ID, bookTitle: 'Novel Fizzo',
    chapterTitle: 'Bab Tujuh', chapterNo: 7,
    shareUrl: 'https://www.fizzo.org/page/share/?bid=' + BOOK_ID,
    updatedAt: Date.now(), expiresAt: Date.now() + 60_000
  };
  const records = new Map([[record.chapterId, record]]);
  const target = context([BOOK_ID, '--open', record.chapterId], () => {
    throw new Error('Opening a saved Fizzo chapter must not call the catalog provider.');
  }, records);
  await fizzoPlugin.execute(target.ctx);
  assert.match(target.sent[0].message, /OPEN READING IN APP/);
  assert.match(target.sent[0].message, /Pilih bab yang sama di aplikasi Fizzo/);
  assert.deepEqual(target.sent[0].options.urlButtons, [{
    text: 'Buka Novel di Fizzo', url: record.shareUrl
  }]);
  assert.deepEqual(target.sent[0].options.quickReplies, [{
    text: 'Fizzo List', id: '.fizzo ' + BOOK_ID + ' --list'
  }]);
  assert.ok(Buffer.isBuffer(target.sent[0].options.image));
});

test('Fizzo List parser validates pagination, list-only page flag and copy ID syntax', async () => {
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID, '--list', '--page', '2']), {
    action: 'chapters', input: BOOK_ID, limit: 23, list: true, catalog: false, copyId: '', openId: '', page: 2,
    help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.equal(parseFizzoCommandArgs([BOOK_ID, '--copy', 'chapter-7']).copyId, 'chapter-7');
  assert.equal(parseFizzoCommandArgs([BOOK_ID, '--open', 'chapter-7']).openId, 'chapter-7');
  assert.equal(parseFizzoCommandArgs([]).catalog, true);
  assert.equal(parseFizzoCommandArgs(['list']).catalog, true);
  assert.match(parseFizzoCommandArgs(['--list']).error, /Masukkan Book ID/);
  assert.match(parseFizzoCommandArgs(['--chapters']).error, /Masukkan Book ID/);
  assert.equal(parseFizzoCommandArgs(['romance', 'fantasy', '--page', '12']).catalog, true);
  assert.equal(parseFizzoCommandArgs([BOOK_ID]).catalog, false);
  assert.match(parseFizzoCommandArgs(['chapters']).error, /Masukkan Book ID/);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--list', '--page', '5']).error, /1 sampai 4/);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--copy', '../secret']).error, /tidak valid/);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--page', '2']).error, /hanya digunakan/);
  const help = context(['help', 'list'], () => { throw new Error('Help must not call provider.'); });
  await fizzoPlugin.execute(help.ctx);
  assert.match(help.sent[0].message, /CTA Copy/);
});


test('Fizzo extraction normalizes HTML-encoded share URLs and indexed redirect parameters', () => {
  const idA = '7403134581370502394';
  const idB = '7403134581370502395';
  const candidates = extractFizzoBookCandidates([
    {
      title: 'Encoded share link',
      link: 'https://www.fizzo.org/page/share/?bid=' + idA + '&amp;isNew=1',
      snippet: 'Public novel result'
    },
    {
      title: 'Search redirect',
      url: 'https://www.google.com/url?q=' + encodeURIComponent('https://www.fizzo.org/page/share/?bid=' + idB)
    },
    {
      title: 'Invalid host',
      url: 'https://not-fizzo.example/page/share/?bid=7403134581370502396'
    }
  ]);
  assert.deepEqual(candidates.map(item => item.bookId), [idA, idB]);
  assert.equal(candidates[0].shareUrl, 'https://www.fizzo.org/page/share/?bid=' + idA);
  assert.equal(candidates[1].title, 'Search redirect');
});

test('.fizzo keeps next-page navigation when the current public-index page has no valid Book IDs', async () => {
  const target = context(['romance fantasy'], () => {
    throw new Error('No direct book detail expected.');
  }, new Map(), async () => ({
    results: [{ title: 'Unrelated result', url: 'https://example.org/article' }],
    meta: { hasNextPage: true }
  }));
  await fizzoPlugin.execute(target.ctx);
  const response = target.sent[0];
  assert.match(response.message, /Belum ada Book ID Fizzo yang valid/);
  assert.match(response.message, /Hasil web berikutnya masih tersedia/);
  const button = response.options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.sections[0].highlight_label, 'BOOK DIRECTORY · PAGE 1');
  assert.equal(params.sections[0].rows.length, 1);
  assert.equal(params.sections[0].rows[0].id, '.fizzo romance fantasy --page 2');
});

test('.fizzo keeps previous-page navigation if a later page contains no Fizzo share matches', async () => {
  const target = context(['romance fantasy', '--page', '2'], () => {
    throw new Error('No direct book detail expected.');
  }, new Map(), async () => ({
    results: [{ title: 'Unrelated result', url: 'https://example.org/article' }],
    meta: { hasNextPage: false }
  }));
  await fizzoPlugin.execute(target.ctx);
  const button = target.sent[0].options.nativeButtons.find(item => item.name === 'single_select');
  assert.ok(button);
  const params = JSON.parse(button.buttonParamsJson);
  assert.equal(params.sections[0].rows.length, 1);
  assert.equal(params.sections[0].rows[0].id, '.fizzo romance fantasy --page 1');
});
