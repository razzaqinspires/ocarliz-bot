const $ = selector => document.querySelector(selector);
const input = $('#book-input');
const chapters = $('#chapters-mode');
const limit = $('#chapter-limit');
const preview = $('#command-preview');
const errorBox = $('#form-error');
const copyButton = $('#copy-command');
const openButton = $('#open-share');
let shareUrl = '';

function normalizeInput(value) {
  const text = String(value || '').trim();
  if (/^\\d{10,30}$/.test(text)) {
    const url = new URL('https://www.fizzo.org/page/share/');
    url.searchParams.set('bid', text);
    return { kind: 'book', id: text, share: url.toString() };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /(?:^|\s)(?:www\.)?fizzo\.org\b/i.test(text)) {
    let url;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text); }
    catch { throw new Error('Masukkan URL Fizzo yang valid.'); }
    if (url.protocol !== 'https:' || !['fizzo.org', 'www.fizzo.org'].includes(url.hostname.toLowerCase())) {
      throw new Error('URL harus berasal dari https://www.fizzo.org.');
    }
    const id = url.searchParams.get('bid') || url.searchParams.get('book_id') || '';
    if (!/^\\d{10,30}$/.test(id)) throw new Error('Link share tidak memuat Book ID yang valid.');
    return { kind: 'book', id, share: url.toString() };
  }
  if (text.length < 2 || text.length > 120) throw new Error('Kata kunci pencarian harus berisi 2–120 karakter.');
  return { kind: 'search', query: text };
}
function updatePreview() {
  errorBox.textContent = '';
  shareUrl = '';
  openButton.disabled = true;
  const text = input.value.trim();
  if (!text) { preview.textContent = '.fizzo'; return null; }
  try {
    const parsed = normalizeInput(text);
    if (parsed.kind === 'search') {
      if (chapters.checked) throw new Error('Masukkan Book ID atau link share untuk membuka daftar bab.');
      preview.textContent = '.fizzo ' + parsed.query;
      return preview.textContent;
    }
    shareUrl = parsed.share;
    const args = ['.fizzo', parsed.id];
    if (chapters.checked) {
      args.push('--list');
      if (Number(limit.value) !== 23) args.push('--limit', limit.value);
    }
    const command = args.join(' ');
    preview.textContent = command;
    openButton.disabled = false;
    return command;
  } catch (error) {
    errorBox.textContent = error.message;
    preview.textContent = '.fizzo';
    return null;
  }
}
input.addEventListener('input', updatePreview);
chapters.addEventListener('change', () => { limit.disabled = !chapters.checked; updatePreview(); });
limit.addEventListener('change', updatePreview);
$('#fizzo-form').addEventListener('submit', event => { event.preventDefault(); updatePreview(); });
copyButton.addEventListener('click', async () => {
  const command = updatePreview();
  if (!command) return;
  try { await navigator.clipboard.writeText(command); }
  catch {
    const area = document.createElement('textarea');
    area.value = command;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  copyButton.textContent = 'Copied';
  setTimeout(() => { copyButton.textContent = 'Copy command'; }, 1600);
});
openButton.addEventListener('click', () => {
  if (shareUrl) window.open(shareUrl, '_blank', 'noopener,noreferrer');
});
$('#year').textContent = new Date().getFullYear();
