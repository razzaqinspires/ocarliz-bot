export function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [days ? `${days}h` : null, hours ? `${hours}j` : null, minutes ? `${minutes}m` : null, `${rest}d`].filter(Boolean).join(' ');
}

export function formatBytes(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return `${value.toFixed(index ? 2 : 0)} ${units[index]}`;
}

export function safeText(value, max = 1800) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max);
}

export function getLocalClock(timeZone = 'Asia/Jakarta') {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('id-ID', { timeZone, dateStyle: 'full', timeStyle: 'medium' }).format(now);
  return { iso: now.toISOString(), formatted: parts, timezone: timeZone, epoch: now.getTime() };
}
