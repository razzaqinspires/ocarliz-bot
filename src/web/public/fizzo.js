const $ = selector => document.querySelector(selector);
const input = $('#book-input');
const chapters = $('#chapters-mode');
const curatedMode = $('#curated-mode');
const limit = $('#chapter-limit');
const preview = $('#command-preview');
const errorBox = $('#form-error');
const copyButton = $('#copy-command');
const openButton = $('#open-share');
const catalogGrid = $('#library-grid');
const categoryFilter = $('#category-filter');
const bookSearch = $('#book-search');
let shareUrl = '';
let catalogBooks = [];

function normalizeInput(value) {
  const text = String(value || '').trim();
  if (/^\d{10,30}$/.test(text)) {
    const url = new URL('https://www.fizzo.org/page/share/');
    url.searchParams.set('bid', text);
    return { kind: 'book', id: text, share: url.toString() };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\///i.test(text) || /(?:^|\s)(?:www\.)?fizzo\.org\b/i.test(text)) {
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\///i.test(text) ? text : 'https://' + text); }
    catch { throw new Error('Masukkan URL Fizzo yang valid.'); }
    if (url.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(url.hostname.toLowerCase())
      || url.pathname !== '/page/share/') throw new Error('URL harus berupa halaman share resmi Fizzo.');
    const id = url.searchParams.get('bid') || url.searchParams.get('book_id') || '';
    if (!/^\d{10,30}$/.test(id)) throw new Error('Link share tidak memuat Book ID yang valid.');
    return { kind: 'book', id, share: 'https://www.fizzo.org/page/share/?bid=' + id };
  }
  if (text.length < 2 || text.length > 120) throw new Error('Kata kunci pencarian harus berisi 2–120 karakter.');
  return { kind: 'search', query: text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ') };
}

function updatePreview() {
  errorBox.textContent = '';
  shareUrl = '';
  openButton.disabled = true;
  const raw = input.value.trim();
  if (!raw) {
    preview.textContent = '.fizzo';
    return '.fizzo';
  }
  try {
    const parsed = normalizeInput(raw);
    let command;
    if (parsed.kind === 'search') {
      if (chapters.checked) throw new Error('Masukkan Book ID atau link share untuk membuka daftar bab.');
      command = curatedMode.checked
        ? '.fizzo catalog search ' + parsed.query
        : '.fizzo search ' + parsed.query;
    } else {
      if (curatedMode.checked) throw new Error('Search saved library hanya menerima judul atau kata kunci, bukan Book ID/link.');
      shareUrl = parsed.share;
      const args = ['.fizzo', parsed.id];
      if (chapters.checked) {
        args.push('--list');
        if (Number(limit.value) !== 23) args.push('--limit', limit.value);
      }
      command = args.join(' ');
      openButton.disabled = false;
    }
    preview.textContent = command;
    return command;
  } catch (error) {
    errorBox.textContent = error.message;
    preview.textContent = '.fizzo';
    return null;
  }
}

async function copyText(value, button) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement('textarea');
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  if (button) {
    const original = button.textContent;
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = original; }, 1500);
  }
}

function createBookCard(book) {
  const article = document.createElement('article');
  article.className = 'book-card';
  const category = document.createElement('p');
  category.className = 'book-category';
  category.textContent = book.categoryTitle;
  const title = document.createElement('h3');
  title.textContent = book.title;
  const id = document.createElement('code');
  id.className = 'book-id';
  id.textContent = 'BOOK ID · ' + book.bookId;
  const actions = document.createElement('div');
  actions.className = 'book-actions';
  const useButton = document.createElement('button');
  useButton.type = 'button';
  useButton.className = 'mini-button mini-primary';
  useButton.textContent = 'Open detail';
  useButton.addEventListener('click', () => {
    input.value = book.bookId;
    chapters.checked = false;
    limit.disabled = true;
    updatePreview();
    document.querySelector('#builder').scrollIntoView({ behavior: 'smooth' });
  });
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'mini-button';
  copyButton.textContent = 'Copy Book ID';
  copyButton.addEventListener('click', () => copyText(book.bookId, copyButton));
  const share = document.createElement('a');
  share.className = 'mini-link';
  share.href = book.shareUrl;
  share.target = '_blank';
  share.rel = 'noopener noreferrer';
  share.textContent = 'Fizzo share ↗';
  actions.append(useButton, copyButton, share);
  article.append(category, title, id, actions);
  return article;
}

function renderCatalog() {
  const term = String(bookSearch.value || '').trim().toLocaleLowerCase('id-ID');
  const selectedCategory = categoryFilter.value;
  const filtered = catalogBooks.filter(book => {
    const categoryMatch = !selectedCategory || book.categoryId === selectedCategory;
    const termMatch = !term
      || book.title.toLocaleLowerCase('id-ID').includes(term)
      || book.bookId.includes(term)
      || book.categoryTitle.toLocaleLowerCase('id-ID').includes(term);
    return categoryMatch && termMatch;
  });
  catalogGrid.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-card';
    empty.textContent = 'Tidak ada buku yang cocok dengan filter ini.';
    catalogGrid.append(empty);
  } else {
    filtered.forEach(book => catalogGrid.append(createBookCard(book)));
  }
  $('#visible-count').textContent = String(filtered.length);
}

async function loadCatalog() {
  try {
    const response = await fetch('/assets/fizzo/fizzo-curated-catalog.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('Catalog HTTP ' + response.status);
    const catalog = await response.json();
    if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.categories)) {
      throw new Error('Catalog format is not supported.');
    }
    catalogBooks = [];
    categoryFilter.replaceChildren(new Option('All categories', ''));
    for (const category of catalog.categories) {
      const option = new Option(category.title, category.id);
      categoryFilter.add(option);
      for (const book of Array.isArray(category.books) ? category.books : []) {
        if (!/^\d{10,30}$/.test(String(book.bookId || ''))) continue;
        let url;
        try { url = new URL(book.shareUrl); } catch { continue; }
        if (url.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(url.hostname)
          || url.pathname !== '/page/share/' || url.searchParams.get('bid') !== book.bookId) continue;
        catalogBooks.push({
          bookId: book.bookId,
          title: String(book.title || '').slice(0, 140),
          shareUrl: url.toString(),
          categoryId: category.id,
          categoryTitle: category.title
        });
      }
    }
    $('#hero-books').textContent = String(catalogBooks.length);
    $('#hero-categories').textContent = String(catalog.categories.length);
    renderCatalog();
  } catch {
    catalogGrid.textContent = 'Katalog pilihan belum dapat dimuat. Gunakan command .fizzo catalog di WhatsApp.';
  }
}

input.addEventListener('input', updatePreview);
chapters.addEventListener('change', () => { limit.disabled = !chapters.checked; if (chapters.checked) curatedMode.checked = false; updatePreview(); });
curatedMode.addEventListener('change', () => { if (curatedMode.checked) chapters.checked = false; limit.disabled = !chapters.checked; updatePreview(); });
limit.addEventListener('change', updatePreview);
bookSearch.addEventListener('input', renderCatalog);
categoryFilter.addEventListener('change', renderCatalog);
$('#fizzo-form').addEventListener('submit', event => { event.preventDefault(); updatePreview(); });
copyButton.addEventListener('click', async () => {
  const command = updatePreview();
  if (command) await copyText(command, copyButton);
});
openButton.addEventListener('click', () => {
  if (shareUrl) window.open(shareUrl, '_blank', 'noopener,noreferrer');
});
$('#year').textContent = new Date().getFullYear();
loadCatalog();
