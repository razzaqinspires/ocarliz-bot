import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from '@whiskeysockets/baileys';
import { safeText } from '../utils/text.js';

export function createCommandContext({ app, sock, message, serialized, plugin, user, group, isOwner, isAdmin }) {
  const baseUrl = app.config.publicBaseUrl;
  const commandUrl = `${baseUrl}/commands/${encodeURIComponent(plugin.name)}`;
  const send = async (content, options = {}) => {
    const text = typeof content === 'string' ? content : content.text;
    const caption = safeText(text || '', 3800);
    if (options.image && options.urlButton?.url) {
      const media = await prepareWAMessageMedia(
        { image: Buffer.isBuffer(options.image) ? options.image : Buffer.from(options.image) },
        { upload: sock.waUploadToServer }
      );
      const interactiveMessage = proto.Message.InteractiveMessage.create({
        header: proto.Message.InteractiveMessage.Header.create({
          title: app.config.botName || 'OCARLIZ BOT',
          subtitle: 'by Arifi Razzaq',
          hasMediaAttachment: true,
          imageMessage: media.imageMessage
        }),
        body: proto.Message.InteractiveMessage.Body.create({ text: caption }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: 'OCARLIZ BOT • Dashboard' }),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
          buttons: [{
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: String(options.urlButton.text || 'Buka Dashboard').slice(0, 20),
              url: options.urlButton.url,
              merchant_url: options.urlButton.url
            })
          }],
          messageParamsJson: '{}',
          messageVersion: 1
        })
      });
      const waMessage = generateWAMessageFromContent(
        serialized.chatId,
        { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage },
        { userJid: sock.user?.id }
      );
      const additionalNodes = [
        ...(serialized.chatId.endsWith('@g.us') ? [] : [{ tag: 'bot', attrs: { biz_bot: '1' } }]),
        { tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }
      ];
      return sock.relayMessage(serialized.chatId, waMessage.message, {
        messageId: waMessage.key.id,
        additionalNodes,
        ...options.messageOptions
      });
    }
    if (options.image) return sock.sendMessage(serialized.chatId, {
      image: options.image, caption,
      ...options.messageOptions
    }, { quoted: message });
    if (options.buttons?.length) {
      const buttons = options.buttons.slice(0, 3).map((button, index) => ({ buttonId: button.id, buttonText: { displayText: button.text.slice(0, 20) }, type: 1 }));
      return sock.sendMessage(serialized.chatId, { text: caption, footer: app.config.botName, buttons }, { quoted: message });
    }
    if (options.list?.sections) {
      return sock.sendMessage(serialized.chatId, { text: caption, footer: app.config.botName, buttonText: options.list.buttonText || 'Pilih opsi', sections: options.list.sections }, { quoted: message });
    }
    return sock.sendMessage(serialized.chatId, {
      text: caption,
      ...(urlButtons ? { interactiveButtons: urlButtons } : {}),
      ...(options.messageOptions || {})
    }, { quoted: message });
  };
  return {
    app, sock, message, serialized, plugin, user, group, isOwner, isAdmin,
    chatId: serialized.chatId, senderId: serialized.senderId, senderName: serialized.pushName,
    args: serialized.args, query: serialized.query, prefix: serialized.prefixUsed || app.config.prefix, prefixes: app.config.prefixes,
    reply: (text, options) => send(text, options),
    react: async emoji => sock.sendMessage(serialized.chatId, { react: { text: emoji, key: message.key } }),
    mention: jid => `@${String(jid).split('@')[0]}`,
    commandUrl,
    publicUrl: baseUrl
  };
}
