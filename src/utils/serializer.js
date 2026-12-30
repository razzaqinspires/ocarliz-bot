import { isGroupJid, resolveMessageIdentity, jidNumber, isPnJid, normalizeJid } from './jid.js';

function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 12; i++) {
    if (current.ephemeralMessage?.message) current = current.ephemeralMessage.message;
    else if (current.viewOnceMessage?.message) current = current.viewOnceMessage.message;
    else if (current.viewOnceMessageV2?.message) current = current.viewOnceMessageV2.message;
    else if (current.viewOnceMessageV2Extension?.message) current = current.viewOnceMessageV2Extension.message;
    else if (current.documentWithCaptionMessage?.message) current = current.documentWithCaptionMessage.message;
    else if (current.deviceSentMessage?.message) current = current.deviceSentMessage.message;
    else if (current.botForwardedMessage?.message) current = current.botForwardedMessage.message;
    else if (current.associatedChildMessage?.message) current = current.associatedChildMessage.message;
    else if (current.groupStatusMessage?.message) current = current.groupStatusMessage.message;
    else if (current.groupStatusMessageV2?.message) current = current.groupStatusMessageV2.message;
    else if (current.editedMessage?.message) current = current.editedMessage.message;
    else if (current.protocolMessage?.editedMessage) current = current.protocolMessage.editedMessage;
    else {
      const template = current.templateMessage?.hydratedTemplate
        || current.templateMessage?.hydratedFourRowTemplate
        || current.templateMessage?.fourRowTemplate;
      if (template) {
        if (template.imageMessage) current = { imageMessage: template.imageMessage };
        else if (template.videoMessage) current = { videoMessage: template.videoMessage };
        else if (template.documentMessage) current = { documentMessage: template.documentMessage };
        else if (template.locationMessage) current = { locationMessage: template.locationMessage };
        else current = { conversation: template.contentText || template.hydratedContentText || '' };
      } else break;
    }
  }
  return current;
}

function parseNativeFlowParams(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function selectedNativeFlowId(content) {
  const response = content?.interactiveResponseMessage?.nativeFlowResponseMessage;
  const params = parseNativeFlowParams(response?.paramsJson);
  return String(
    params.id || params.row_id || params.selected_id
    || params.selectedRowId || params.selectedButtonId
    || response?.selectedButtonId || response?.name || ''
  ).trim();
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
  const interactiveBody = content.interactiveMessage?.body?.text;
  const nativeId = selectedNativeFlowId(content);
  const richTexts = content.richResponseMessage?.submessages
    ?.filter(item => item?.messageText)
    ?.map(item => item.messageText)
    ?.join('\n');
  return String(
    conversation || extended || imageCaption || videoCaption || documentCaption
    || button || template || list || nativeId || interactiveBody || richTexts || ''
  ).trim();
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
  const content = unwrap(message.message);
  const context = [
    content.extendedTextMessage?.contextInfo,
    content.imageMessage?.contextInfo,
    content.videoMessage?.contextInfo,
    content.documentMessage?.contextInfo,
    content.buttonsResponseMessage?.contextInfo,
    content.templateButtonReplyMessage?.contextInfo,
    content.listResponseMessage?.contextInfo,
    content.interactiveResponseMessage?.contextInfo,
    content.richResponseMessage?.contextInfo
  ].find(Boolean) || {};
  const mentioned = (context.mentionedJid || []).filter(Boolean);
  const quotedRaw = context.quotedMessage || null;
  const quotedContent = quotedRaw ? unwrap(quotedRaw) : null;
  const quotedType = quotedContent
    ? Object.keys(quotedContent).find(key => key.endsWith('Message') && key !== 'messageContextInfo') || 'conversation'
    : null;
  const quotedSenderCandidates = [
    context.participantPn,
    context.participantAlt,
    context.participant,
    context.remoteJidPn,
    context.remoteJidAlt,
    context.remoteJid
  ].filter(Boolean).map(normalizeJid);
  const quotedSenderPn = quotedSenderCandidates.find(isPnJid) || null;
  const quotedSenderLid = quotedSenderCandidates.find(value => value.endsWith('@lid')) || null;
  const quotedSender = quotedSenderPn
    || quotedSenderLid
    || (!isGroup ? identity.senderPn || identity.senderId : null);
  const quoted = quotedRaw ? {
    text: extractText({ message: quotedRaw }),
    stanzaId: context.stanzaId || null,
    participant: context.participant || null,
    senderId: quotedSender,
    senderPn: quotedSenderPn,
    senderLid: quotedSenderLid,
    senderAlternate: quotedSenderPn && quotedSenderLid ? quotedSenderLid : null,
    remoteJid: context.remoteJid || identity.chatId,
    chatId: identity.chatId,
    type: quotedType,
    mtype: quotedType,
    msg: quotedContent?.[quotedType] ?? quotedContent?.conversation ?? null,
    message: quotedRaw,
    raw: quotedRaw,
    key: { remoteJid: identity.chatId, id: context.stanzaId || null, participant: context.participant || undefined }
  } : null;
  const senderPnNumber = jidNumber(identity.senderPn || identity.senderId);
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
    selectedButtonId: selectedNativeFlowId(content)
      || content.buttonsResponseMessage?.selectedButtonId
      || content.templateButtonReplyMessage?.selectedId
      || content.listResponseMessage?.singleSelectReply?.selectedRowId
      || null,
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
