import { readFile } from 'node:fs/promises';

const CATALOG_URL = new URL('../../assets/fizzo/fizzo-curated-catalog.json', import.meta.url);
const MAX_PAGE_SIZE = 6;
let catalogPromise = null;

function normalizeText(value, max = 180) {
  return String(value ?? '').replace(/[\\r\\n]+/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, max);
}

function validateBook(book, categoryId) {
  const bookId = String(book?.bookId || '');
  const title = normalizeText(book?.title, 140);
  let url;
  try { url = new URL(String(book?.shareUrl || '')); } catch { return null; }
  if (!/^\\d{10,30}$/.test(bookId) || !title) return null;
  if (url.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(url.hostname.toLowerCase())
    || url.pathname !== '/page/share/' || (url.searchParams.get('bid') || url.searchParams.get('book_id')) !== bookId) return null;
  return { bookId, title, shareUrl: url.toString(), categoryId };
}

export async function loadFizzoCuratedCatalog({ refresh = false } = {}) {
  if (refresh) catalogPromise = null;
  if (!catalogPromise) {
    catalogPromise = readFile(CATALOG_URL, 'utf8').then(raw => {
      const source = JSON.parse(raw);
      if (source?.schemaVersion !== 1 || !Array.isArray(source.categories)) {
        throw new Error('Fizzo curated catalog schema is invalid.');
      }
      const categoryIds = new Set();
      const bookIds = new Set();
      const categories = source.categories.map(category => {
        const id = String(category?.id || '');
        const title = normalizeText(category?.title, 100);
        if (!/^[a-z0-9-]{2,60}$/.test(id) || !title || categoryIds.has(id)) {
          throw new Error('Fizzo curated category is invalid or duplicated.');
        }
        categoryIds.add(id);
        const books = (Array.isArray(category.books) ? category.books : [])
          .map(book => validateBook(book, id))
          .filter(Boolean)
          .filter(book => {
            if (bookIds.has(book.bookId)) return false;
            bookIds.add(book.bookId);
            return true;
          });
        return {
          id,
          title,
          description: normalizeText(category.description, 180),
          books
        };
      });
      return Object.freeze({
        version: source.schemaVersion,
        source: 'project-curated',
        categories,
        totalBooks: categories.reduce((sum, category) => sum + category.books.length, 0)
      });
    }).catch(error => {
      catalogPromise = null;
      throw error;
    });
  }
  return catalogPromise;
}

export async function getFizzoCategory(categoryId) {
  const catalog = await loadFizzoCuratedCatalog();
  return catalog.categories.find(category => category.id === String(categoryId || '').trim().toLowerCase()) || null;
}

export async function getFizzoCatalogPage({
  categoryId = '',
  query = '',
  page = 1,
  pageSize = MAX_PAGE_SIZE,
  all = false
} = {}) {
  const catalog = await loadFizzoCuratedCatalog();
  const normalizedPage = Math.max(1, Math.trunc(Number(page) || 1));
  const normalizedSize = Math.max(1, Math.min(MAX_PAGE_SIZE, Math.trunc(Number(pageSize) || MAX_PAGE_SIZE)));
  const category = categoryId ? catalog.categories.find(item => item.id === String(categoryId).toLowerCase()) : null;
  if (categoryId && !category) return { category: null, items: [], page: normalizedPage, pageCount: 0, total: 0 };
  const needle = normalizeText(query, 120).toLocaleLowerCase('id-ID');
  let items = category
    ? category.books.map(book => ({ ...book, categoryTitle: category.title }))
    : catalog.categories.flatMap(item => item.books.map(book => ({ ...book, categoryTitle: item.title })));
  if (needle) {
    items = items.filter(book =>
      book.title.toLocaleLowerCase('id-ID').includes(needle)
      || book.bookId.includes(needle)
      || book.categoryTitle.toLocaleLowerCase('id-ID').includes(needle)
    );
  }
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / normalizedSize));
  const safePage = Math.min(normalizedPage, pageCount);
  const start = (safePage - 1) * normalizedSize;
  return {
    category,
    items: items.slice(start, start + normalizedSize),
    page: safePage,
    pageCount,
    total,
    hasPrevious: safePage > 1,
    hasNext: safePage < pageCount,
    catalogTotal: catalog.totalBooks,
    categoryCount: catalog.categories.length
  };
}

export { MAX_PAGE_SIZE as FIZZO_CATALOG_PAGE_SIZE };
