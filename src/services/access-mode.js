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

export const SELF_MODE_PUBLIC_COMMANDS = new Set([
  'menu', 'help', 'help-menu',
  'muridbot', 'murid', 'researchlab',
  'daftarmuridbot', 'daftarmurid', 'joinmuridbot',
  'affiliate', 'afiliasi', 'muridaffiliate',
  'referral', 'referal', 'muridreferral',
  'referral', 'referal', 'muridreferral'
]);

export function canAccessInMode({ mode = 'self', ebotEnabled = true, isOwner = false, isEbot = false, command = '' } = {}) {
  if (isOwner) return true;
  if (mode === 'public') return !isEbot;
  if (mode === 'self') {
    if (isEbot) return ebotEnabled;
    return SELF_MODE_PUBLIC_COMMANDS.has(String(command || '').toLowerCase());
  }
  return false;
}

/**
 * Ebot is an owner actor only when the message was independently verified as
 * a private self-chat from this connected WhatsApp account. Group-control
 * messages deliberately do not set isEbotSelf.
 */
export function isOwnerActor({ isConfiguredOwner = false, isEbotSelf = false } = {}) {
  return Boolean(isConfiguredOwner || isEbotSelf);
}
