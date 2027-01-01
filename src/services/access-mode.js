import { isGroupJid, normalizeJid } from '../utils/jid.js';

function asJid(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const input = value.trim();
  if (input.includes('@')) return normalizeJid(input);
  const digits = input.replace(/\D/g, '');
  return digits ? digits + '@s.whatsapp.net' : '';
}

export function resolveBotIdentity(sock) {
  // sock.user.id may itself be a LID in Baileys v7. Prefer any phone-number
  // identity exposed by id/phoneNumber, while retaining the LID as an alias.
  const candidates = [sock?.user?.id, sock?.user?.phoneNumber, sock?.user?.lid].map(asJid).filter(Boolean);
  const pn = candidates.find(value => value.endsWith('@s.whatsapp.net')) || null;
  const lid = candidates.find(value => value.endsWith('@lid')) || null;
  return { senderId: pn || '', senderLid: lid, senderPn: pn, senderAlternate: lid || pn };
}

export function isEbotSelfMessage(message, sock) {
  // A private fromMe message is NOT automatically an Ebot self-chat message:
  // it may be an outbound bot reply to any user. Only messages addressed to
  // one of this socket's own PN/LID identities qualify as self-chat input.
  if (!message?.key?.fromMe) return false;
  const primaryChatJid = asJid(message.key.remoteJid || message.key.remoteJidPn || message.key.remoteJidAlt);
  if (!primaryChatJid || isGroupJid(primaryChatJid)) return false;

  const chatJids = [message.key.remoteJid, message.key.remoteJidPn, message.key.remoteJidAlt]
    .map(asJid)
    .filter(value => value && !isGroupJid(value));

  const ownJids = [sock?.user?.id, sock?.user?.phoneNumber, sock?.user?.lid]
    .map(asJid)
    .filter(Boolean);
  return chatJids.some(chatJid => ownJids.includes(chatJid));
}

// A validated private self-chat message is sent by the connected WhatsApp account itself.
// Keep this narrower than serialized.isEbot because group mute controls also set that flag.
export function isTrustedEbotSelfChat(serialized = {}) {
  return serialized.isEbot === true
    && serialized.isPrivate === true
    && serialized.isGroup !== true
    && serialized.isFromMe === true;
}

// Silent recovery trigger: accepted only from the connected bot account's
// validated private self-chat. The trigger is a control marker, not a credential.
export const EBOT_SELF_RECOVERY_TRIGGER = '_<m.s>';

export function isEbotSelfRecoveryMessage(serialized, text) {
  const received = typeof text === 'string' ? text.trim() : '';
  return received === EBOT_SELF_RECOVERY_TRIGGER && isTrustedEbotSelfChat(serialized);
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
  'affiliate', 'afiliasi', 'affmarketing', 'muridaffiliate',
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
 * Unifies configured owners with independently verified private Ebot self-chat.
 * Ebot group mute-control messages never qualify as an owner actor.
 */
export function isOwnerActor({ isConfiguredOwner = false, isEbotSelf = false } = {}) {
  return Boolean(isConfiguredOwner || isEbotSelf);
}
