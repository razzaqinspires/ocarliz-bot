import { randomBytes } from 'node:crypto';

const MAX_SESSIONS = 2000;
const DEFAULT_TTL_MS = 10 * 60 * 1000;
const sessions = new Map();

function prune(now = Date.now()) {
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(token);
  }
  while (sessions.size > MAX_SESSIONS) {
    sessions.delete(sessions.keys().next().value);
  }
}

function compact(value, max = 72) {
  return String(value ?? '').replace(/[\\r\\n]+/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, max);
}

export function saveSearchListSelection({ chatId, senderId, kind, payload, ttlMs = DEFAULT_TTL_MS }) {
  if (!chatId || !senderId || !kind || !payload || typeof payload !== 'object') {
    throw new TypeError('Search-list selection requires chatId, senderId, kind, and payload.');
  }
  const now = Date.now();
  prune(now);
  const token = randomBytes(9).toString('base64url');
  sessions.set(token, {
    chatId: String(chatId),
    senderId: String(senderId),
    kind: String(kind),
    payload,
    expiresAt: now + Math.max(1000, Number(ttlMs) || DEFAULT_TTL_MS)
  });
  prune(now);
  return token;
}

export function consumeSearchListSelection({ token, chatId, senderId, kind }) {
  if (!token || !chatId || !senderId || !kind) return null;
  const entry = sessions.get(String(token));
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(String(token));
    return null;
  }
  if (entry.chatId !== String(chatId)
    || entry.senderId !== String(senderId)
    || entry.kind !== String(kind)) return null;
  sessions.delete(String(token));
  return entry.payload;
}

export function buildSearchListButton({ title = 'Pilih hasil', sectionTitle = 'Hasil pencarian', rows = [] } = {}) {
  const safeRows = (Array.isArray(rows) ? rows : []).slice(0, 10).map(row => ({
    ...(row.header ? { header: compact(row.header, 60) } : {}),
    title: compact(row.title || 'Hasil pencarian', 24),
    ...(row.description ? { description: compact(row.description, 72) } : {}),
    id: compact(row.id, 512)
  })).filter(row => row.id && row.title);
  if (!safeRows.length) throw new Error('Button list requires at least one valid row.');
  return {
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: compact(title, 32),
      sections: [{ title: compact(sectionTitle, 32), rows: safeRows }]
    })
  };
}
