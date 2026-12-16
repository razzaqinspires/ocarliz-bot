import { isGroupJid, resolveMessageIdentity, jidNumber } from './jid.js';

function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 8; i++) {
    if (current.ephemeralMessage?.message) current = current.ephemeralMessage.message;
    else if (current.viewOnceMessage?.message) current = current.viewOnceMessage.message;
    else if (current.viewOnceMessageV2?.message) current = current.viewOnceMessageV2.message;
    else if (current.documentWithCaptionMessage?.message) current = current.documentWithCaptionMessage.message;
    else break;
  }
  return current;
}

export function extractText(message = {}) {
  const content = unwrap(message.message || message);
  const conversation = content.conversation;
  const extended = content.extendedTextMessage?.text;
  const imageCaption = content.imageMessage?.caption;
  const videoCaption = content.videoMessage?.caption;
  const documentCaption = content.documentMessage?.caption;
  const button = content.buttonsResponseMessage?.selectedButtonId;
  const template = content.templateButtonReplyMessage?.selectedId;
  const list = content.listResponseMessage?.singleSelectReply?.selectedRowId;
  const interactive = content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  let nativeId = '';
  if (interactive) {
    try { nativeId = JSON.parse(interactive)?.id || JSON.parse(interactive)?.row_id || ''; } catch { /* ignore malformed interactive payload */ }
  }
  return String(conversation || extended || imageCaption || videoCaption || documentCaption || button || template || list || nativeId || '').trim();
}

export function serializeMessage(message, { prefix = '.', prefixes, botJid = '' } = {}) {
  const identity = resolveMessageIdentity(message.key);
  const text = extractText(message);
  const isGroup = isGroupJid(identity.chatId);
  const configuredPrefixes = Array.isArray(prefixes) ? prefixes : [prefix];
  const activePrefixes = [...new Set(configuredPrefixes.map(value => String(value).trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const prefixUsed = activePrefixes.find(value => text.startsWith(value)) || '';
  const isCommand = Boolean(prefixUsed);
  const commandBody = isCommand ? text.slice(prefixUsed.length).trim() : '';
  const [command = '', ...args] = commandBody.split(/\s+/).filter(Boolean);
  const context = unwrap(message.message).extendedTextMessage?.contextInfo
    || unwrap(message.message).imageMessage?.contextInfo
    || unwrap(message.message).videoMessage?.contextInfo
    || {};
  const mentioned = (context.mentionedJid || []).filter(Boolean);
  const quoted = context.quotedMessage ? { text: extractText({ message: context.quotedMessage }), stanzaId: context.stanzaId, participant: context.participant } : null;
  const senderPnNumber = jidNumber(identity.senderId);
  return {
    raw: message,
    key: message.key,
    id: message.key?.id,
    chatId: identity.chatId,
    senderId: identity.senderId,
    senderPn: identity.senderPn,
    senderLid: identity.senderLid,
    senderAlternate: identity.senderAlternate,
    senderPnNumber,
    isGroup,
    isPrivate: !isGroup,
    isFromMe: Boolean(message.key?.fromMe),
    pushName: message.pushName || 'Pengguna',
    text,
    isCommand,
    prefixUsed,
    command: command.toLowerCase(),
    args,
    query: args.join(' '),
    mentions: mentioned,
    quoted,
    isBotMentioned: Boolean(botJid && mentioned.includes(botJid)),
    timestamp: Number(message.messageTimestamp || Math.floor(Date.now() / 1000)) * 1000
  };
}
