import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  FIZZO_CREATOR,
  FIZZO_SOURCE_URL,
  FizzoNovelError,
  FizzoNovelService,
  parseFizzoBookId
} from '../src/services/fizzo-novel-service.js';
import { parseFizzoCommandArgs } from '../src/plugins/user/fizzo.js';

const BOOK_ID = '7334240270306753786';

function response(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  });
}

function bookPayload(overrides = {}) {
  return {
    code: 0,
    data: {
      book_id: BOOK_ID,
      book_name: 'Novel Uji Fizzo',
      author: 'Penulis Uji',
      abstract: 'Sinopsis publik novel.',
      thumb_url: 'https://img.fizzo.org/covers/sample.jpg',
      language: 'id',
      category_info: JSON.stringify([
        { ObjectId: 'cat-1', Name: 'Fantasi' },
        { ObjectId: 'cat-2', Name: 'Petualangan' }
      ]),
      title_list: ['Bab 1', 'Bab 2', 'Bab 3'],
      item_list: ['item-1', 'item-2', 'item-3'],
      ...overrides
    }
  };
}

test('Fizzo creator marker resolves to the supplied identity and source channel', () => {
  assert.equal(FIZZO_CREATOR, 'Rin imup');
  assert.equal(FIZZO_SOURCE_URL, 'https://whatsapp.com/channel/0029Vb8SClgHQbRwhvyMDo0m');
});

test('book ID parser accepts numeric IDs and official Fizzo share URLs only', () => {
  assert.equal(parseFizzoBookId(BOOK_ID), BOOK_ID);
  assert.equal(parseFizzoBookId('https://www.fizzo.org/page/share/?bid=' + BOOK_ID), BOOK_ID);
  assert.equal(parseFizzoBookId('https://fizzo.org/page/share/?book_id=' + BOOK_ID), BOOK_ID);
  assert.throws(() => parseFizzoBookId('https://evil.example/page/share/?bid=' + BOOK_ID),
    error => error.code === 'INVALID_INPUT' && error.noFallback === true);
  assert.throws(() => parseFizzoBookId('not-a-book-id'),
    error => error.code === 'INVALID_INPUT');
});

test('detail action maps only public metadata and builds the Fizzo share URL', async () => {
  let requestedUrl;
  let requestOptions;
  const service = new FizzoNovelService({
    fetchImpl: async (url, options) => {
      requestedUrl = new URL(url);
      requestOptions = options;
      return response(bookPayload());
    },
    sleepImpl: async () => {}
  });

  const result = await service.detail(BOOK_ID);
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.creator, 'Rin imup');
  assert.equal(result.data.bookId, BOOK_ID);
  assert.equal(result.data.title, 'Novel Uji Fizzo');
  assert.equal(result.data.author, 'Penulis Uji');
  assert.equal(result.data.category, 'Fantasi, Petualangan');
  assert.equal(result.data.totalChaptersPreview, 3);
  assert.match(result.data.url, /page\/share\//);
  assert.equal(requestedUrl.pathname, '/i18n_novel/book/land_page_info/v:version/');
  assert.equal(requestedUrl.searchParams.get('book_id'), BOOK_ID);
  assert.equal(requestedUrl.searchParams.get('aid'), '4171');
  assert.match(requestOptions.headers.referer, new RegExp(BOOK_ID));
  assert.match(requestOptions.headers['user-agent'], /Android/);
  assert.match(result.data.note, /tidak mengambil teks bab/i);
});

test('a large numeric book ID in upstream JSON never replaces the exact requested ID', async () => {
  const service = new FizzoNovelService({
    fetchImpl: async () => response(bookPayload({ book_id: Number(BOOK_ID) })),
    sleepImpl: async () => {}
  });
  const result = await service.detail(BOOK_ID);
  assert.equal(result.data.bookId, BOOK_ID);
  assert.equal(new URL(result.data.url).searchParams.get('bid'), BOOK_ID);
});

test('chapters action caps preview at 23 titles and never returns chapter bodies', async () => {
  const titles = Array.from({ length: 30 }, (_, index) => 'Bab ' + (index + 1));
  const ids = Array.from({ length: 30 }, (_, index) => 'item-' + (index + 1));
  const service = new FizzoNovelService({
    fetchImpl: async () => response(bookPayload({ title_list: titles, item_list: ids })),
    sleepImpl: async () => {}
  });

  const result = await service.chapters(BOOK_ID, { limit: 99 });
  assert.equal(result.ok, true);
  assert.equal(result.data.total, 23);
  assert.equal(result.data.availablePreview, 23);
  assert.equal(result.data.items.length, 23);
  assert.equal(result.data.items[0].title, 'Bab 1');
  assert.equal(result.data.items[22].title, 'Bab 23');
  assert.equal(result.data.items[22].itemId, 'item-23');
  assert.match(result.data.note, /bukan isi bab/i);
});

test('Fizzo 429 uses Retry-After before retrying and returns the public result', async () => {
  let calls = 0;
  const waits = [];
  const service = new FizzoNovelService({
    fetchImpl: async () => {
      calls++;
      return calls === 1
        ? response({ message: 'rate limited' }, 429, { 'retry-after': '2' })
        : response(bookPayload());
    },
    sleepImpl: async ms => waits.push(ms)
  });

  const result = await service.detail(BOOK_ID);
  assert.equal(result.ok, true);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [2000]);
});

test('upstream not-found and malformed JSON are returned as typed errors', async () => {
  const notFound = new FizzoNovelService({
    fetchImpl: async () => response({ code: 1, data: {} }),
    sleepImpl: async () => {}
  });
  await assert.rejects(notFound.detail(BOOK_ID),
    error => error instanceof FizzoNovelError && error.statusCode === 404);

  const malformed = new FizzoNovelService({
    fetchImpl: async () => new Response('<html>blocked</html>', { status: 200 }),
    sleepImpl: async () => {}
  });
  await assert.rejects(malformed.detail(BOOK_ID),
    error => error.code === 'FIZZO_INVALID_RESPONSE' && error.statusCode === 502);
});

test('network errors retry a bounded number of times and return a service error', async () => {
  let calls = 0;
  const waits = [];
  const service = new FizzoNovelService({
    maxAttempts: 3,
    fetchImpl: async () => {
      calls++;
      throw new Error('socket hang up');
    },
    sleepImpl: async ms => waits.push(ms)
  });
  await assert.rejects(service.detail(BOOK_ID),
    error => error.code === 'FIZZO_NETWORK_ERROR' && error.statusCode === 503);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1000, 2000]);
});

test('Fizzo provider manifest is approved only for its checksum-matched entry', async () => {
  const root = path.resolve('src/providers/fizzo-novel/rin-imup');
  const [manifestText, source] = await Promise.all([
    readFile(path.join(root, 'provider.json'), 'utf8'),
    readFile(path.join(root, 'index.js'))
  ]);
  const manifest = JSON.parse(manifestText);
  const digest = 'sha256:' + createHash('sha256').update(source).digest('hex');
  assert.equal(manifest.id, 'fizzo-novel-rin-imup');
  assert.equal(manifest.state, 'approved');
  assert.equal(manifest.enabled, true);
  assert.equal(manifest.integrity, digest);
  assert.equal(manifest.watermarkPolicy, 'preserve');
});

test('Fizzo command parser keeps one canonical command with optional chapter flags', () => {
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID]), {
    action: 'detail', input: BOOK_ID, limit: 23, list: false, catalog: false, copyId: '', openId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.deepEqual(parseFizzoCommandArgs([BOOK_ID, '--chapters', '--limit', '8']), {
    action: 'chapters', input: BOOK_ID, limit: 8, list: false, catalog: false, copyId: '', openId: '', page: 1, help: false, helpTopic: '', error: null, legacyAction: false
  });
  assert.equal(parseFizzoCommandArgs(['chapters', BOOK_ID, '--limit', '8']).legacyAction, true);
  assert.equal(parseFizzoCommandArgs([BOOK_ID, '--chapters', '--limit', '24']).error !== null, true);
  assert.match(parseFizzoCommandArgs([BOOK_ID, '--download']).error, /tidak dikenal/);
  assert.equal(parseFizzoCommandArgs(['--help']).help, true);
});
