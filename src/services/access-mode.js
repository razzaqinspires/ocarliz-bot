import { isGroupJid, normalizeJid } from '../utils/jid.js';

function asJid(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const input = value.trim();
  if (input.includes('@')) return normalizeJid(input);
  const digits = input.replace(/\D/g, '');
  return digits ? digits + '@s.whatsapp.net' : '';
}

export function resolveBotIdentity(sock) {
  const candidates = [sock?.user?.lid, sock?.user?.id, sock?.user?.phoneNumber].map(asJid).filter(Boolean);
  const lid = candidates.find(value => value.endsWith('@lid')) || null;
  const pn = candidates.find(value => value.endsWith('@s.whatsapp.net')) || null;
  return { senderId: lid || pn || '', senderLid: lid, senderPn: pn, senderAlternate: pn || lid };
}

export function isEbotSelfMessage(message, sock) {
  // A private fromMe message is NOT automatically an Ebot self-chat message:
  // it may be an outbound bot reply to any user. Only messages addressed to
  // one of this socket's own PN/LID identities qualify as self-chat input.
  if (!message?.key?.fromMe) return false;
  const chatJid = asJid(message.key.remoteJid || message.key.remoteJidPn || message.key.remoteJidAlt);
  if (!chatJid || isGroupJid(chatJid)) return false;

  const ownJids = [sock?.user?.id, sock?.user?.lid, sock?.user?.phoneNumber]
    .map(asJid)
    .filter(Boolean);
  return ownJids.includes(chatJid);
}

// A validated private self-chat message is sent by the connected WhatsApp account itself.
// Keep this narrower than serialized.isEbot because group mute controls also set that flag.
export function isTrustedEbotSelfChat(serialized = {}) {
  return serialized.isEbot === true
    && serialized.isPrivate === true
    && serialized.isGroup !== true
    && serialized.isFromMe === true;
}

// Emergency mode recovery is accepted only from the connected bot account's
// validated private self-chat. A matching string from a human is never enough.
export function isEbotSelfRecoveryMessage(serialized, text, recoveryCode) {
  const expected = typeof recoveryCode === 'string' ? recoveryCode.trim() : '';
  const received = typeof text === 'string' ? text.trim() : '';
  return Boolean(expected && received === expected && isTrustedEbotSelfChat(serialized));
}

export function isEbotGroupMessage(message) {
  return Boolean(message?.key?.fromMe && isGroupJid(asJid(message.key?.remoteJid)));
}

export function isEbotGroupMuteControl(message, serialized) {
  return isEbotGroupMessage(message)
    && serialized?.isGroup === true
    && serialized?.isCommand === true
    && ['mute', 'botmute'].includes(String(serialized.command || '').toLowerCase())
    && Array.isArray(serialized.args)
    && serialized.args.length === 1
    && ['on', 'off'].includes(String(serialized.args[0]).toLowerCase());
}

export function canAccessInMode({ mode = 'self', ebotEnabled = true, isOwner = false, isEbot = false } = {}) {
  if (isOwner) return true;
  if (mode === 'public') return !isEbot;
  if (mode === 'self') return isEbot && ebotEnabled;
  return false;
}
