const $ = selector => document.querySelector(selector);
const FALLBACK_IMAGE = '/assets/search-fallback.svg';
const state = { type: 'google', query: '', mode: 'posts', provider: 'auto', limit: 7, page: 1, videoId: '', results: [] };
const fmt = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('id-ID') : '—';

function setStatus(message = '', error = false) {
  const status = $('#search-status');
  status.textContent = message;
  status.classList.toggle('error', Boolean(error));
}
function updateUrl() {
  const params = new URLSearchParams({ type: state.type, q: state.query, page: String(state.page), limit: String(state.limit) });
  if (state.type === 'instagram') params.set('mode', state.mode);
  if (state.type === 'google' && state.provider !== 'auto') params.set('provider', state.provider);
  if (state.type === 'youtube' && state.videoId) params.set('video', state.videoId);
  history.replaceState({}, '', '/search?' + params.toString());
}
function selectType(type) {
  state.type = type;
  document.querySelectorAll('.search-tab').forEach(button => {
    const active = button.dataset.type === type;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  $('#instagram-mode-wrap').classList.toggle('hidden', type !== 'instagram');
  $('#provider-wrap').classList.toggle('hidden', type !== 'google');
  $('#results-section').hidden = true;
  $('#empty-state').hidden = false;
  if (type !== 'youtube') state.videoId = '';
  if (type === 'youtube') {
    $('#search-query').placeholder = 'Cari video, channel, atau topik…';
    $('#results-title').textContent = 'YouTube results';
  } else if (type === 'instagram') {
    $('#search-query').placeholder = 'Cari hashtag, topik, atau akun publik…';
    $('#results-title').textContent = 'Instagram discovery';
  } else {
    $('#search-query').placeholder = 'Cari topik, nama, atau kata kunci…';
    $('#results-title').textContent = 'Web search';
  }
}
function addText(parent, tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value == null ? '' : String(value);
  parent.append(node);
  return node;
}
function summaryFor(item) {
  if (state.type === 'youtube') {
    return [
      'Channel: ' + (item.channel || 'Unknown'),
      'Duration: ' + (item.durationSec ? formatDuration(item.durationSec) : '—'),
      'Views: ' + fmt(item.views),
      'Likes: ' + fmt(item.likes),
      'Uploaded: ' + formatUploadDate(item.uploadDate)
    ].join(' · ');
  }
  return [
    item.domain || new URL(item.url).hostname,
    item.uploadDate ? 'Published: ' + formatUploadDate(item.uploadDate) : '',
    item.source ? 'Source: ' + item.source : ''
  ].filter(Boolean).join(' · ');
}
function formatDuration(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const values = [Math.floor(n / 3600), Math.floor(n % 3600 / 60), Math.floor(n % 60)];
  return values.map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0'))
    .filter((part, index) => index !== 0 || part !== '0').join(':');
}
function formatUploadDate(value) {
  const raw = String(value || '');
  if (/^\d{8}$/.test(raw)) return raw.slice(6, 8) + '-' + raw.slice(4, 6) + '-' + raw.slice(0, 4);
  if (!raw) return '—';
  const date = new Date(raw);
  return Number.isNaN(date.getTime())
    ? raw.slice(0, 40)
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date);
}
function isHttpUrl(value) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol); } catch { return false; }
}
function renderResults(data) {
  state.results = data.results || [];
  if (state.type === 'youtube' && state.videoId) {
    const selectedIndex = state.results.findIndex(item => item.id === state.videoId);
    if (selectedIndex > 0) state.results.unshift(state.results.splice(selectedIndex, 1)[0]);
  }
  $('#results-section').hidden = false;
  $('#empty-state').hidden = true;
  $('#results-title').textContent = state.type === 'youtube' ? 'YouTube videos'
    : state.type === 'instagram' ? 'Instagram discovery' : state.provider === 'news' ? 'Google News' : 'Web results';
  $('#results-summary').textContent = '"' + state.query + '" · Page ' + state.page + ' · ' + state.results.length + ' results';
  $('#results-meta').textContent = (data.provider || 'OCARLIZ SEARCH').toUpperCase() + (data.cacheHit ? ' · CACHE' : '');
  const grid = $('#results-grid');
  grid.replaceChildren();

  for (const item of state.results) {
    const article = document.createElement('article');
    const selectedVideo = state.type === 'youtube' && state.videoId && item.id === state.videoId;
    article.className = selectedVideo ? 'result-card result-card-selected' : 'result-card';
    const image = document.createElement('img');
    image.className = 'result-thumb';
    image.alt = 'Preview: ' + (item.title || 'search result');
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.src = isHttpUrl(item.imageUrl) ? item.imageUrl : FALLBACK_IMAGE;
    image.addEventListener('error', () => { image.src = FALLBACK_IMAGE; }, { once: true });
    article.append(image);

    const content = document.createElement('div');
    content.className = 'result-content';
    addText(content, 'span', 'result-kicker', item.domain || item.channel || 'OCARLIZ RESULT');
    addText(content, 'h3', '', item.title || 'Untitled result');
    const fullDescription = String(item.description || item.snippet || 'Deskripsi tidak tersedia dari sumber. Buka hasil untuk melihat informasi lengkap.');
    addText(content, 'p', 'result-description', fullDescription);
    if (fullDescription.length > 180) {
      const details = document.createElement('details');
      details.className = 'result-full-description';
      addText(details, 'summary', '', 'Read full description');
      addText(details, 'p', '', fullDescription);
      content.append(details);
    }
    if (selectedVideo) addText(content, 'span', 'result-selected-label', 'SELECTED VIDEO');
    addText(content, 'div', 'result-meta', summaryFor(item));

    const actions = document.createElement('div');
    actions.className = 'result-actions';
    if (isHttpUrl(item.url)) {
      const open = document.createElement('a');
      open.className = 'result-action primary';
      open.href = item.url;
      open.rel = 'noopener noreferrer';
      open.textContent = state.type === 'youtube' ? 'Watch on YouTube' : state.type === 'instagram' ? 'Open Instagram' : 'Open source';
      actions.append(open);
    }
    if (state.type === 'youtube' && item.url) {
      for (const [label, syntax] of [['Copy MP3 command', '.ytmp3 ' + item.url], ['Copy MP4 command', '.ytmp4 ' + item.url]]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'result-action';
        button.textContent = label;
        button.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(syntax); button.textContent = 'Copied'; }
          catch { button.textContent = syntax; }
        });
        actions.append(button);
      }
    }
    content.append(actions);
    article.append(content);
    grid.append(article);
  }

  const pagination = $('#results-pagination');
  pagination.replaceChildren();
  const previous = document.createElement('button');
  previous.type = 'button';
  previous.className = 'page-button';
  previous.textContent = '← Previous page';
  previous.disabled = state.page <= 1;
  previous.addEventListener('click', () => search(state.page - 1));
  pagination.append(previous);
  const pageLabel = document.createElement('span');
  pageLabel.className = 'page-button';
  pageLabel.textContent = 'PAGE ' + state.page;
  pageLabel.disabled = true;
  pagination.append(pageLabel);
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'page-button';
  next.textContent = 'Next page →';
  next.disabled = !data.hasNextPage;
  next.addEventListener('click', () => search(state.page + 1));
  pagination.append(next);
}
async function search(page = 1) {
  const query = $('#search-query').value.trim();
  if (!query) {
    setStatus('Masukkan kata kunci pencarian terlebih dahulu.', true);
    $('#search-query').focus();
    return;
  }
  state.query = query;
  state.page = Math.max(1, Number(page) || 1);
  state.limit = Number($('#search-limit').value) || 7;
  state.mode = $('#instagram-mode').value;
  state.provider = $('#search-provider').value;
  const button = $('#search-submit');
  button.disabled = true;
  button.querySelector('span').textContent = 'Searching…';
  setStatus('Mengambil hasil dan metadata…');
  updateUrl();
  try {
    const response = await fetch('/api/search', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        type: state.type,
        query: state.query,
        mode: state.mode,
        provider: state.provider,
        limit: state.limit,
        page: state.page
      }),
      signal: AbortSignal.timeout(90000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Search request failed: HTTP ' + response.status);
    renderResults(data);
    setStatus(data.results.length
      ? data.results.length + ' hasil ditemukan · ' + (data.durationMs || 0) + ' ms'
      : 'Tidak ada hasil untuk kata kunci ini.', !data.results.length);
  } catch (error) {
    setStatus(error.message || 'Pencarian gagal. Silakan coba kembali.', true);
  } finally {
    button.disabled = false;
    button.querySelector('span').textContent = 'Search';
  }
}

document.querySelectorAll('.search-tab').forEach(button => button.addEventListener('click', () => {
  selectType(button.dataset.type);
  updateUrl();
}));
$('#search-form').addEventListener('submit', event => { event.preventDefault(); search(1); });
$('#clear-query').addEventListener('click', () => { $('#search-query').value = ''; $('#search-query').focus(); });
$('#year').textContent = new Date().getFullYear();

const params = new URLSearchParams(location.search);
const initialType = ['google', 'instagram', 'youtube', 'news'].includes(params.get('type')) ? params.get('type') : 'google';
selectType(initialType === 'news' ? 'google' : initialType);
$('#search-query').value = params.get('q') || '';
if (params.has('mode')) $('#instagram-mode').value = params.get('mode');
if (params.has('provider')) $('#search-provider').value = params.get('provider');
if (params.has('limit')) $('#search-limit').value = params.get('limit');
state.videoId = params.get('video') || '';
if (initialType === 'news') $('#search-provider').value = 'news';
if ($('#search-query').value.trim()) search(Number(params.get('page') || 1));
