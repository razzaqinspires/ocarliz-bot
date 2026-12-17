import { isGroupJid, normalizeJid } from '../utils/jid.js';

function asJid(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const input = value.trim();
  if (input.includes('@')) return normalizeJid(input);
  const digits = input.replace(/\D/g, '');
  return digits ? digits + '@s.whatsapp.net' : '';
}

export function isEbotSelfMessage(message, sock) {
  if (!message?.key?.fromMe) return false;
  const remoteJids = [message.key.remoteJid, message.key.remoteJidPn, message.key.remoteJidAlt]
    .map(asJid)
    .filter(Boolean);
  if (!remoteJids.length || remoteJids.some(isGroupJid)) return false;

  const botJids = [sock?.user?.lid, sock?.user?.id, sock?.user?.phoneNumber]
    .map(asJid)
    .filter(Boolean);
  return remoteJids.some(remoteJid => botJids.includes(remoteJid));
}

export function canAccessInMode({ mode = 'self', ebotEnabled = true, isOwner = false, isEbot = false } = {}) {
  if (isOwner) return true;
  if (mode === 'public') return !isEbot;
  if (mode === 'self') return isEbot && ebotEnabled;
  return false;
}
