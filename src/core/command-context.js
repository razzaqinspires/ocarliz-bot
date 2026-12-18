import { prepareWAMessageMedia, proto } from '@whiskeysockets/baileys';
import { safeText } from '../utils/text.js';

const FLOW_NODE = [{
  tag: 'biz',
  attrs: {},
  content: [{
    tag: 'interactive',
    attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
  }]
}];

function validHttpUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

export async function sendCommandMessage({ app, sock, chatId, message, commandUrl, text, options = {} }) {
  const caption = safeText(typeof text === 'string' ? text : text?.text || '', 3800);
  const customUrls = options.urlButtons || (options.urlButton ? [options.urlButton] : []);
  const urlButtons = (customUrls.length ? customUrls : options.cta === false ? [] : [{
    text: 'Buka perintah', url: commandUrl
  }]).filter(button => button?.url && validHttpUrl(button.url)).slice(0, 1);
  const quickReplies = (options.quickReplies || []).filter(button => button?.id && button?.text);
  const nativeButtons = (options.nativeButtons || []).filter(button => button?.name && button?.buttonParamsJson);
  const buttons = [
    ...nativeButtons,
    ...urlButtons.map(button => ({
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: String(button.text || 'Buka tautan').slice(0, 20),
        url: button.url,
        merchant_url: button.merchantUrl || button.url
      })
    })),
    ...quickReplies.map(button => ({
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({
        display_text: String(button.text).slice(0, 20),
        id: String(button.id).slice(0, 512)
      })
    }))
  ].slice(0, 3);

  if (buttons.length) {
    let media = null;
    if (options.image) {
      try {
        media = await prepareWAMessageMedia(
          { image: Buffer.isBuffer(options.image) ? options.image : Buffer.from(options.image) },
          { upload: sock.waUploadToServer }
        );
      } catch (error) {
        app.logger.warn({ err: error }, 'Interactive image upload failed; retrying without image');
      }
    }
    try {
      const header = proto.Message.InteractiveMessage.Header.create({
        title: app.config.botName || 'OCARLIZ BOT',
        subtitle: 'by Arifi Razzaq',
        ...(media ? { hasMediaAttachment: true, imageMessage: media.imageMessage } : {})
      });
      const interactiveMessage = proto.Message.InteractiveMessage.create({
        header,
        body: proto.Message.InteractiveMessage.Body.create({ text: caption }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: options.footer || app.config.botName || 'OCARLIZ BOT' }),
        ...(options.mentions?.length ? { contextInfo: { mentionedJid: options.mentions } } : {}),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
          buttons,
          messageParamsJson: '{}',
          messageVersion: 1
        })
      });
      return await sock.relayMessage(
        chatId,
        {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage
        },
        { additionalNodes: FLOW_NODE, ...(options.messageOptions || {}) }
      );
    } catch (error) {
      app.logger.warn({ err: error, commandUrl, buttonNames: buttons.map(button => button.name) }, 'Native-flow delivery failed; using readable fallback');
    }
  }

  const fallbackLines = [caption];
  for (const button of nativeButtons) {
    if (button.name === 'single_select') {
      try {
        const params = JSON.parse(button.buttonParamsJson);
        for (const section of params.sections || []) {
          for (const item of section.rows || []) fallbackLines.push('› ' + item.title + ': ' + item.id);
        }
      } catch {}
    }
  }
  for (const button of urlButtons) fallbackLines.push('🌐 ' + button.text + ': ' + button.url);
  for (const button of quickReplies) fallbackLines.push('› ' + button.text + ': ' + button.id);
  const fallbackText = fallbackLines.join('\n\n');
  const content = options.image
    ? { image: options.image, caption: fallbackText, ...(options.mentions?.length ? { mentions: options.mentions } : {}) }
    : { text: fallbackText, ...(options.mentions?.length ? { mentions: options.mentions } : {}) };
  return sock.sendMessage(chatId, content, { quoted: message, ...(options.messageOptions || {}) });
}

export function createCommandContext({ app, sock, message, serialized, plugin, user, group, isOwner, isAdmin }) {
  const baseUrl = app.publicBaseUrl || (app.cloudflareTunnel?.enabled ? '' : app.config.publicBaseUrl);
  const pageName = plugin.hidden || plugin.ownerOnly ? 'menu' : plugin.name;
  const commandUrl = baseUrl ? baseUrl + '/commands/' + encodeURIComponent(pageName) : undefined;
  const send = (content, options = {}) => sendCommandMessage({
    app,
    sock,
    chatId: serialized.chatId,
    message,
    commandUrl,
    text: content,
    options
  });
  const quotedRaw = serialized.quoted?.raw || serialized.quoted?.message || null;
  const quotedMessage = quotedRaw ? {
    key: serialized.quoted.key || { remoteJid: serialized.chatId, id: serialized.quoted.stanzaId },
    message: quotedRaw
  } : null;
  const quoted = quotedMessage ? {
    ...quotedMessage,
    id: serialized.quoted.stanzaId,
    sender: serialized.quoted.senderId || serialized.quoted.participant || null,
    chat: serialized.quoted.chatId || serialized.chatId,
    text: serialized.quoted.text || '',
    type: serialized.quoted.type || null,
    mtype: serialized.quoted.mtype || serialized.quoted.type || null,
    msg: serialized.quoted.msg || null,
    fakeObj: quotedMessage
  } : null;
  const m = {
    ...message,
    chat: serialized.chatId,
    sender: serialized.senderId,
    pushName: serialized.pushName,
    text: serialized.text,
    quoted,
    reply: (text, options) => send(String(text ?? ''), options)
  };

  return {
    app, sock, message, serialized, plugin, user, group, isOwner, isAdmin, m,
    chatId: serialized.chatId, senderId: serialized.senderId, senderName: serialized.pushName,
    args: serialized.args, query: serialized.query, prefix: serialized.prefixUsed || app.config.prefix, prefixes: app.config.prefixes,
    reply: (text, options) => send(text, options),
    react: async emoji => sock.sendMessage(serialized.chatId, { react: { text: emoji, key: message.key } }),
    mention: jid => '@' + String(jid).split('@')[0],
    commandUrl,
    publicUrl: baseUrl
  };
}
