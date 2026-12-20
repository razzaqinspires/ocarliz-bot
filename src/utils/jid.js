const PN_SUFFIX = '@s.whatsapp.net';
const LID_SUFFIX = '@lid';

export function normalizeJid(value) {
  return typeof value === 'string' ? value.replace(/:\d+@/, '@') : '';
}
export function isGroupJid(value) { return typeof value === 'string' && value.endsWith('@g.us'); }
export function isLidJid(value) { return typeof value === 'string' && value.endsWith(LID_SUFFIX); }
export function isPnJid(value) { return typeof value === 'string' && value.endsWith(PN_SUFFIX); }
export function jidNumber(value) {
  if (!isPnJid(value)) return null;
  return value.slice(0, -PN_SUFFIX.length).replace(/\D/g, '') || null;
}

// Baileys v7 separates routing identity from the alternate phone-number identity.
// Keep remoteJid as the transport chat ID (it may be @lid); capture remoteJidAlt/
// participantAlt as senderPn when WhatsApp supplies a PN. PN aliases are optional,
// and a LID remains a valid canonical identity when no alternate is available.
export function resolveMessageIdentity(key = {}) {
  if (isGroupJid(key.remoteJid)) {
    const primary = normalizeJid(key.participant || key.participantPn || key.participantAlt || '');
    const candidates = [key.participantPn, key.participantAlt, key.participant].filter(Boolean).map(normalizeJid);
    const senderPn = candidates.find(isPnJid) || null;
    const senderLid = candidates.find(isLidJid) || null;
    return {
      chatId: normalizeJid(key.remoteJid),
      senderId: primary,
      senderPn,
      senderLid,
      senderAlternate: candidates.find(value => value !== primary) || null,
      usedLidFallback: isLidJid(primary)
    };
  }
  const primary = normalizeJid(key.remoteJid || key.remoteJidPn || key.remoteJidAlt || '');
  const candidates = [key.remoteJidPn, key.remoteJidAlt, key.remoteJid].filter(Boolean).map(normalizeJid);
  const senderPn = candidates.find(isPnJid) || null;
  const senderLid = candidates.find(isLidJid) || null;
  return {
    chatId: primary,
    senderId: primary,
    senderPn,
    senderLid,
    senderAlternate: candidates.find(value => value !== primary) || null,
    usedLidFallback: isLidJid(primary)
  };
}
export function safeMentionJid(value) {
  const normalized = normalizeJid(value);
  return normalized && (isPnJid(normalized) || isLidJid(normalized)) ? normalized : null;
}

function normalizeIdentityCandidate(value) {
  const normalized = normalizeJid(value);
  if (isPnJid(normalized) || isLidJid(normalized)) return normalized;
  // Never infer a phone number from a JID suffix such as @lid.
  if (String(value || '').includes('@')) return normalized;
  const digits = String(value || '').replace(/\D/g, '');
  return /^\d{7,15}$/.test(digits) ? digits + PN_SUFFIX : normalized;
}

export function resolveParticipantIdentity(participant = {}) {
  const value = typeof participant === 'string' ? { id: participant } : (participant || {});
  const candidates = [
    value.participantPn,
    value.phoneNumber,
    value.pn,
    value.participantAlt,
    value.id,
    value.lid,
    value.participant
  ].filter(Boolean).map(normalizeIdentityCandidate);
  const pn = candidates.find(isPnJid) || null;
  const lid = candidates.find(isLidJid) || null;
  const primary = pn || lid || candidates[0] || '';
  return {
    jid: primary,
    pn,
    lid,
    alternate: candidates.find(candidate => candidate !== primary) || null
  };
}
