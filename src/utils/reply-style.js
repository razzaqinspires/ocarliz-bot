import { randomBytes } from 'node:crypto';

export const REPLY_MODES = Object.freeze(['quoted', 'false', 'freply']);
export const FREPLY_TEMPLATES = Object.freeze({
  text: 'OCARLIZ BOT · CUSTOM REPLY',
  card: 'OCARLIZ BOT · SYSTEM CARD',
  status: 'OCARLIZ BOT · STATUS UPDATE'
});

export function normalizeReplyMode(value, fallback = 'quoted') {
  const mode = String(value || '').trim().toLowerCase();
  return REPLY_MODES.includes(mode) ? mode : fallback;
}

export function renderFreplyTemplate(template, { botName = 'OCARLIZ BOT', ownerName = 'Arifi Razzaq', command = '', now = Date.now() } = {}) {
  const source = String(template || FREPLY_TEMPLATES.text).slice(0, 180);
  const date = new Date(now);
  return source
    .replaceAll('{bot}', String(botName).slice(0, 48))
    .replaceAll('{owner}', String(ownerName).slice(0, 48))
    .replaceAll('{command}', String(command).slice(0, 48))
    .replaceAll('{date}', date.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }))
    .replaceAll('{time}', date.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }));
}

/**
 * Creates a local synthetic quoted-message envelope using the bot account's
 * own sender identity. It never impersonates a user, official brand, or service.
 */
export function createFreplyQuote({ chatId, botJid, template, botName, ownerName, command, now } = {}) {
  const text = renderFreplyTemplate(template, { botName, ownerName, command, now });
  return {
    key: {
      remoteJid: chatId,
      fromMe: true,
      id: 'OCARLIZ-FR-' + randomBytes(8).toString('hex').toUpperCase(),
      ...(String(chatId || '').endsWith('@g.us') && botJid ? { participant: botJid } : {})
    },
    message: {
      conversation: text
    }
  };
}

export function buildQuotedContextInfo(reference, { chatId, isGroup = false, botJid = '' } = {}) {
  if (!reference?.key || !reference?.message) return null;
  const key = reference.key;
  const participant = isGroup && key.fromMe
    ? (botJid || key.participant)
    : (key.participant || undefined);
  return {
    stanzaId: key.id,
    ...(participant ? { participant } : {}),
    quotedMessage: reference.message
  };
}
