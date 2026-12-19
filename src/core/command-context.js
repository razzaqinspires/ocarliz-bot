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


const CAROUSEL_FALLBACK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAWklEQVR42u3PQQ0AAAgEIPPP2hk8hgQ0k1m52w1g3gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAm4W5W0AAd8+65YAAAAASUVORK5CYII=',
  'base64'
);

function safeCarouselUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

async function carouselImageBuffer(card) {
  if (Buffer.isBuffer(card.image)) return card.image;
  const url = safeCarouselUrl(card.imageUrl);
  if (url) {
    try {
      const parsed = new URL(url);
      const allowed = parsed.hostname === 'i.ytimg.com'
        || parsed.hostname.endsWith('.ytimg.com')
        || (parsed.hostname === 'www.google.com' && parsed.pathname === '/s2/favicons');
      if (allowed) {
        const response = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OcarlizBot/1.0)' },
          signal: AbortSignal.timeout(8000)
        });
        const type = response.headers.get('content-type') || '';
        const declaredSize = Number(response.headers.get('content-length') || 0);
        if (response.ok && type.startsWith('image/') && declaredSize <= 4 * 1024 * 1024) {
          const data = Buffer.from(await response.arrayBuffer());
          if (data.length > 0 && data.length <= 4 * 1024 * 1024) return data;
        }
      }
    } catch {}
  }
  return CAROUSEL_FALLBACK_PNG;
}

export async function sendCarouselMessage({ app, sock, chatId, message, title, body, footer, cards = [] }) {
  const selected = cards.filter(card => card && card.title && safeCarouselUrl(card.url)).slice(0, 10);
  const nl = String.fromCharCode(10);
  const textFallback = () => {
    const lines = [body || title || 'Hasil pencarian'];
    selected.forEach((card, index) => lines.push(
      nl + (index + 1) + '. *' + String(card.title) + '*' + nl + card.url
      + (card.body ? nl + String(card.body) : '')
    ));
    return sock.sendMessage(chatId, { text: lines.join(nl) }, { quoted: message });
  };

  if (selected.length < 2) return textFallback();

  try {
    const prepared = await Promise.all(selected.map(async card => {
      const imageBuffer = await carouselImageBuffer(card);
      const media = await prepareWAMessageMedia(
        { image: imageBuffer },
        { upload: sock.waUploadToServer }
      );
      const targetUrl = safeCarouselUrl(card.url);
      return {
        header: {
          title: String(card.title).slice(0, 60),
          subtitle: String(card.subtitle || card.domain || '').slice(0, 60),
          hasMediaAttachment: true,
          imageMessage: media.imageMessage
        },
        body: { text: String(card.body || '').slice(0, 950) },
        footer: { text: String(card.footer || footer || app.config.botName || 'OCARLIZ BOT').slice(0, 60) },
        nativeFlowMessage: {
          buttons: [{
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({
              display_text: String(card.buttonText || 'Buka hasil').slice(0, 20),
              url: targetUrl,
              merchant_url: targetUrl
            })
          }],
          messageParamsJson: '{}'
        }
      };
    }));

    return await sock.relayMessage(
      chatId,
      {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage: {
          body: { text: String(body || title || 'Hasil pencarian').slice(0, 900) },
          footer: { text: String(footer || app.config.botName || 'OCARLIZ BOT').slice(0, 60) },
          header: { hasMediaAttachment: false },
          carouselMessage: { cards: prepared, messageVersion: 1 }
        }
      },
      { additionalNodes: FLOW_NODE }
    );
  } catch (error) {
    app.logger.warn({ err: error, cards: selected.length }, 'Carousel preparation/delivery failed; using text fallback');
    return textFallback();
  }
}


const CAROUSEL_FALLBACK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAWklEQVR42u3PQQ0AAAgEIPPP2hk8hgQ0k1m52w1g3gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAm4W5W0AAd8+65YAAAAASUVORK5CYII=',
  'base64'
);

function validCarouselUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol)
      && !url.username && !url.password
      && !['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())
      && !url.hostname.toLowerCase().endsWith('.local');
  } catch {
    return false;
  }
}

async function prepareCarouselImage(url, sock) {
  let image = CAROUSEL_FALLBACK_PNG;
  if (validCarouselUrl(url)) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OcarlizBot/1.0)' },
        signal: AbortSignal.timeout(8000),
        redirect: 'follow'
      });
      const type = response.headers.get('content-type') || '';
      const length = Number(response.headers.get('content-length') || 0);
      if (response.ok && type.toLowerCase().startsWith('image/') && (!length || length <= 5 * 1024 * 1024)) {
        const candidate = Buffer.from(await response.arrayBuffer());
        if (candidate.length > 0 && candidate.length <= 5 * 1024 * 1024) image = candidate;
      }
    } catch {
      // Thumbnail failures are non-fatal; the built-in PNG is used instead.
    }
  }

  try {
    const media = await prepareWAMessageMedia(
      { image },
      { upload: sock.waUploadToServer }
    );
    return media.imageMessage;
  } catch (error) {
    if (image !== CAROUSEL_FALLBACK_PNG) {
      const fallback = await prepareWAMessageMedia(
        { image: CAROUSEL_FALLBACK_PNG },
        { upload: sock.waUploadToServer }
      );
      return fallback.imageMessage;
    }
    throw error;
  }
}

function normalizeCarouselButtons(buttons = []) {
  return buttons.flatMap(button => {
    if (button?.type === 'url' && validCarouselUrl(button.url)) {
      return [{
        name: 'cta_url',
        buttonParamsJson: JSON.stringify({
          display_text: String(button.text || 'Buka tautan').slice(0, 20),
          url: button.url,
          merchant_url: button.merchantUrl && validCarouselUrl(button.merchantUrl)
            ? button.merchantUrl
            : button.url
        })
      }];
    }
    if (button?.type === 'quick_reply' && button.id && button.text) {
      return [{
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({
          display_text: String(button.text).slice(0, 20),
          id: String(button.id).slice(0, 512)
        })
      }];
    }
    return [];
  }).slice(0, 3);
}

/**
 * Send WhatsApp native-flow carousel cards using the supported Baileys relayMessage path.
 * Card shape: { title, subtitle, body, footer, imageUrl, buttons:[{type:'url'|'quick_reply', ...}] }.
 */
export async function sendCarouselMessage({
  app, sock, chatId, message, pushName = 'User',
  title = 'OCARLIZ SEARCH', body = '', footer = 'OCARLIZ BOT',
  cards = [], fallbackText = ''
}) {
  const selected = Array.isArray(cards) ? cards.slice(0, 10) : [];
  if (selected.length < 2) {
    const lines = [fallbackText || body || 'Tidak ada hasil untuk ditampilkan.'];
    for (const card of selected) {
      lines.push('\n' + String(card.title || 'Hasil').slice(0, 140));
      if (card.url && validCarouselUrl(card.url)) lines.push(card.url);
      if (card.body) lines.push(String(card.body).slice(0, 300));
    }
    return sock.sendMessage(chatId, { text: lines.join('\n') }, { quoted: message });
  }

  try {
    const carouselCards = await Promise.all(selected.map(async card => {
      const buttons = normalizeCarouselButtons(
        card.buttons || (card.url ? [{ type: 'url', text: card.buttonText || 'Buka hasil', url: card.url }] : [])
      );
      const imageMessage = await prepareCarouselImage(card.imageUrl, sock);
      return {
        header: {
          title: String(card.title || 'Hasil pencarian').slice(0, 60),
          subtitle: String(card.subtitle || '').slice(0, 60),
          hasMediaAttachment: true,
          imageMessage
        },
        body: {
          text: String(card.body || 'Buka kartu ini untuk melihat detail.').slice(0, 900)
        },
        footer: {
          text: String(card.footer || footer).slice(0, 60)
        },
        nativeFlowMessage: {
          buttons,
          messageParamsJson: '{}'
        }
      };
    }));

    const payload = {
      messageContextInfo: {
        deviceListMetadata: {},
        deviceListMetadataVersion: 2
      },
      interactiveMessage: {
        body: {
          text: String(body || ('Halo ' + pushName + ', berikut hasil pencarian.')).slice(0, 900)
        },
        footer: {
          text: String(footer || 'OCARLIZ BOT').slice(0, 60)
        },
        header: {
          hasMediaAttachment: false
        },
        carouselMessage: {
          cards: carouselCards,
          messageVersion: 1
        }
      }
    };

    return await sock.relayMessage(chatId, payload, { additionalNodes: FLOW_NODE });
  } catch (error) {
    app?.logger?.warn?.({ err: error, cardCount: selected.length }, 'Carousel delivery failed; falling back to link list');
    const lines = [fallbackText || body || ('Halo ' + pushName + ', hasil pencarian:')];
    for (const card of selected) {
      lines.push('\n*' + String(card.title || 'Hasil').slice(0, 140) + '*');
      if (card.subtitle) lines.push(String(card.subtitle).slice(0, 100));
      if (card.body) lines.push(String(card.body).slice(0, 240));
      if (card.url && validCarouselUrl(card.url)) lines.push(card.url);
      for (const button of card.buttons || []) {
        if (button?.type === 'url' && validCarouselUrl(button.url)) lines.push(String(button.text || 'Buka') + ': ' + button.url);
      }
    }
    return sock.sendMessage(chatId, { text: lines.join('\n') }, { quoted: message });
  }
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
    carousel: payload => sendCarouselMessage({
      app,
      sock,
      chatId: serialized.chatId,
      message,
      pushName: serialized.pushName,
      ...payload
    }),
    carousel: (payload) => sendCarouselMessage({ app, sock, chatId: serialized.chatId, message, ...payload }),
    react: async emoji => sock.sendMessage(serialized.chatId, { react: { text: emoji, key: message.key } }),
    mention: jid => '@' + String(jid).split('@')[0],
    commandUrl,
    publicUrl: baseUrl
  };
}
