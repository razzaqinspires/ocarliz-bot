const VALID_QUALITIES = new Set(['360p', '480p', '720p', '1080p', '1440p', '2160p', 'best']);
const VALID_BITRATES = new Set(['128k', '192k', '256k', '320k']);
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
]);

export function extractVideoId(input = '') {
  const raw = String(input || '').trim();
  if (VIDEO_ID.test(raw)) return raw;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || !HOSTS.has(url.hostname.toLowerCase())) return null;
  if (url.hostname.toLowerCase() === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return VIDEO_ID.test(id || '') ? id : null;
  }
  const watchId = url.searchParams.get('v');
  if (watchId && VIDEO_ID.test(watchId)) return watchId;
  const parts = url.pathname.split('/').filter(Boolean);
  if (['shorts', 'embed', 'live', 'v'].includes(parts[0]) && VIDEO_ID.test(parts[1] || '')) return parts[1];
  return null;
}

export function isValidYouTubeUrl(value) { return extractVideoId(value) !== null; }

export function normalizeYouTubeUrl(value) {
  const id = extractVideoId(value);
  if (!id) throw new Error('URL atau ID YouTube tidak valid. Gunakan link youtube.com, youtu.be, Shorts, atau ID video 11 karakter.');
  return 'https://www.youtube.com/watch?v=' + id;
}

export function sanitizeFilename(name = '', maxLength = 120) {
  const cleaned = String(name || 'video')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return (cleaned || 'video').slice(0, maxLength);
}

export function normalizeBitrate(value = '192k') {
  const raw = String(value || '192k').toLowerCase().trim();
  const normalized = raw.endsWith('k') ? raw : raw + 'k';
  if (!VALID_BITRATES.has(normalized)) throw new Error('Bitrate tidak didukung. Gunakan 128k, 192k, 256k, atau 320k.');
  return normalized;
}

export function normalizeQuality(value = '720p') {
  const raw = String(value || '720p').toLowerCase().trim();
  const normalized = raw === 'best' ? 'best' : (raw.endsWith('p') ? raw : raw + 'p');
  if (!VALID_QUALITIES.has(normalized)) throw new Error('Kualitas tidak didukung. Gunakan 360p, 480p, 720p, 1080p, 1440p, 2160p, atau best.');
  return normalized;
}
