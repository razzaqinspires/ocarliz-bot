import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadFizzoCuratedCatalog,
  getFizzoCategory,
  getFizzoCatalogPage
} from '../src/services/fizzo-curated-catalog.js';

const EXPECTED_IDS = [
  '7715522812051455230','7956362041462095102','7910222059660115198',
  '7611007910071500015','7327986097328225530','7429526006265806026',
  '7812681599278906622','7874831435054447870','7396301012966833354',
  '7797574492045180157','7512844841508666606','7832401027885169918',
  '7846724755418774782','7702572186099252478','7535581686642244802',
  '7914747133616454910','7681570851057040638','7855460686325873918',
  '7337711757378452682','7896833923961847038','7208669883859451130'
];

test('curated Fizzo catalog has seven categories and 21 unique numeric Book IDs', async () => {
  const catalog = await loadFizzoCuratedCatalog({ refresh: true });
  assert.equal(catalog.categories.length, 7);
  assert.equal(catalog.totalBooks, 21);
  const ids = catalog.categories.flatMap(category => category.books.map(book => book.bookId));
  assert.equal(new Set(ids).size, 21);
  assert.deepEqual(new Set(ids), new Set(EXPECTED_IDS));
  for (const book of catalog.categories.flatMap(category => category.books)) {
    assert.match(book.bookId, /^\d{10,30}$/);
    assert.equal(book.shareUrl, 'https://www.fizzo.org/page/share/?bid=' + book.bookId);
  }
});

test('curated categories map the manually supplied titles into stable category IDs', async () => {
  const romance = await getFizzoCategory('romansa-pernikahan-ceo');
  assert.equal(romance.title, 'Romansa, Pernikahan & CEO');
  assert.equal(romance.books.length, 6);
  assert.equal(romance.books[0].title, 'Terikat Obsesimu');
  const fantasy = await getFizzoCategory('fantasi-sistem-kultivasi');
  assert.equal(fantasy.books[1].title, 'System Terkuat');
  assert.equal(await getFizzoCategory('../unsafe'), null);
});

test('all-books pagination displays six titles per page and the final page has three', async () => {
  const first = await getFizzoCatalogPage({ page: 1, pageSize: 6 });
  const second = await getFizzoCatalogPage({ page: 2, pageSize: 6 });
  const fourth = await getFizzoCatalogPage({ page: 4, pageSize: 6 });
  assert.equal(first.total, 21);
  assert.equal(first.pageCount, 4);
  assert.equal(first.items.length, 6);
  assert.equal(first.hasPrevious, false);
  assert.equal(first.hasNext, true);
  assert.equal(second.items.length, 6);
  assert.equal(second.hasPrevious, true);
  assert.equal(fourth.items.length, 3);
  assert.equal(fourth.hasNext, false);
});

test('category filtering and keyword search support title, Book ID, and category names', async () => {
  const mafia = await getFizzoCatalogPage({ categoryId: 'mafia-aksi', pageSize: 6 });
  assert.equal(mafia.total, 2);
  assert.ok(mafia.items.every(item => item.categoryTitle === 'Mafia & Aksi'));
  const byId = await getFizzoCatalogPage({ query: '7715522812051455230' });
  assert.equal(byId.items.length, 1);
  assert.equal(byId.items[0].title, 'Terikat Obsesimu');
  const byTitle = await getFizzoCatalogPage({ query: 'terikat obsesimu' });
  assert.equal(byTitle.items[0].bookId, '7715522812051455230');
  const byCategory = await getFizzoCatalogPage({ query: 'Horor' });
  assert.equal(byCategory.total, 2);
});


test('curated Fizzo library search matches title, Book ID and category with stable pagination', async () => {
  const title = await getFizzoCatalogPage({ query: 'Terikat Obsesimu', page: 1, pageSize: 6 });
  assert.equal(title.total, 1);
  assert.equal(title.items[0].bookId, '7715522812051455230');
  const id = await getFizzoCatalogPage({ query: '7715522812051455230', pageSize: 6 });
  assert.equal(id.total, 1);
  assert.equal(id.items[0].title, 'Terikat Obsesimu');
  const category = await getFizzoCatalogPage({ query: 'Mafia', pageSize: 6 });
  assert.equal(category.total, 2);
});
