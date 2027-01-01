import { prepareWAMessageMedia, proto } from '@whiskeysockets/baileys';
import { createCanvas } from '@napi-rs/canvas';
import { safeText } from '../utils/text.js';
import { createFreplyQuote, normalizeReplyMode, FREPLY_TEMPLATES, buildQuotedContextInfo } from '../utils/reply-style.js';

const FLOW_NODE = [{
  tag: 'biz',
  attrs: {},
  content: [{
    tag: 'interactive',
    attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
  }]
}];

function ensureSingleSelectHighlight(button) {
  if (button?.name !== 'single_select' || typeof button.buttonParamsJson !== 'string') return button;
  try {
    const params = JSON.parse(button.buttonParamsJson);
    if (!Array.isArray(params.sections)) return button;
    params.sections = params.sections.map(section => {
      const title = String(section?.title || 'AVAILABLE OPTIONS')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const supplied = String(section?.highlight_label || '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const fallback = ('SELECT · ' + title).slice(0, 48);
      return {
        ...section,
        highlight_label: (supplied || fallback || 'AVAILABLE OPTIONS').slice(0, 48)
      };
    });
    return { ...button, buttonParamsJson: JSON.stringify(params) };
  } catch {
    return button;
  }
}

function validHttpUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

async function withTimeout(task, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(task),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + ' timed out after ' + timeoutMs + 'ms')), timeoutMs);
        timer.unref?.();
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function sendCommandMessage({ app, sock, chatId, message, commandUrl, text, options = {} }) {
  const caption = safeText(typeof text === 'string' ? text : text?.text || '', 3800);
  let ownerSettings = {};
  try { ownerSettings = app?.databases?.get?.('owner-config')?.get?.('global', {}) || {}; } catch { /* use safe default reply mode */ }
  const replyMode = normalizeReplyMode(options.replyMode || ownerSettings.replyMode || 'quoted');
  const botJid = sock.authState?.creds?.me?.id || sock.user?.id || '';
  const quoteReference = replyMode === 'quoted'
    ? message
    : replyMode === 'freply'
      ? createFreplyQuote({
          chatId,
          botJid,
          template: options.freplyTemplate || ownerSettings.freplyTemplate || FREPLY_TEMPLATES.text,
          botName: app.config.botName || 'OCARLIZ BOT',
          ownerName: app.config.ownerName || 'Arifi Razzaq',
          command: options.command || ''
        })
      : null;
  const quoteOptions = quoteReference ? { quoted: quoteReference } : {};
  const messageOptions = { ...(options.messageOptions || {}) };
  delete messageOptions.quoted;
  const quoteContext = buildQuotedContextInfo(quoteReference, {
    chatId,
    isGroup: String(chatId || '').endsWith('@g.us'),
    botJid
  });
  const customUrls = options.urlButtons || (options.urlButton ? [options.urlButton] : []);
  const urlButtons = (customUrls.length ? customUrls : options.cta === false ? [] : [{
    text: 'Buka perintah', url: commandUrl
  }]).filter(button => button?.url && validHttpUrl(button.url)).slice(0, 1);
  const quickReplies = (options.quickReplies || []).filter(button => button?.id && button?.text);
  const nativeButtons = (options.nativeButtons || [])
    .filter(button => button?.name && button?.buttonParamsJson)
    .map(ensureSingleSelectHighlight);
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

  // High-quality loadout cards are sent as a standard image followed by a
  // linked HD copy. WhatsApp renders the pair as one image bubble.
  let highQualityImageSent = false;
  if (options.hdImage && options.image) {
    const imageBuffer = Buffer.isBuffer(options.image) ? options.image : Buffer.from(options.image);
    try {
      const standardMessage = await sock.sendMessage(chatId, {
        image: imageBuffer,
        caption,
        ...(options.mentions?.length ? { mentions: options.mentions } : {})
      }, { ...messageOptions, ...quoteOptions });
      highQualityImageSent = Boolean(standardMessage);
      if (standardMessage) {
        try {
          await sock.sendMessage(chatId, {
            image: imageBuffer,
            association: { type: 'HD', parent: standardMessage }
          }, messageOptions);
        } catch (error) {
          app.logger.warn({ err: error }, 'HD image copy failed; keeping standard loadout image');
        }
      }
    } catch (error) {
      app.logger.warn({ err: error }, 'High-quality loadout image upload failed; using regular image delivery');
    }
  }

  let textOnlyFallback = false;
  if (buttons.length) {
    let media = null;
    if (options.image && !highQualityImageSent) {
      try {
        media = await withTimeout(
          () => prepareWAMessageMedia(
            { image: Buffer.isBuffer(options.image) ? options.image : Buffer.from(options.image) },
            { upload: sock.waUploadToServer }
          ),
          7000,
          'Interactive image upload'
        );
      } catch (error) {
        textOnlyFallback = true;
        app.logger.warn({ err: error }, 'Interactive image upload failed or timed out; retrying without image');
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
        body: proto.Message.InteractiveMessage.Body.create({
          text: highQualityImageSent
            ? safeText(options.interactiveBody || 'Pilih opsi melalui tombol pada pesan ini.', 900)
            : caption
        }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: options.footer || app.config.botName || 'OCARLIZ BOT' }),
        ...((quoteContext || options.mentions?.length) ? { contextInfo: { ...(quoteContext || {}), ...(options.mentions?.length ? { mentionedJid: options.mentions } : {}) } } : {}),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
          buttons,
          messageParamsJson: '{}',
          messageVersion: 1
        })
      });
      return await withTimeout(
        () => sock.relayMessage(
          chatId,
          {
            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
            interactiveMessage
          },
          { additionalNodes: FLOW_NODE, ...messageOptions }
        ),
        9000,
        'Native-flow relay'
      );
    } catch (error) {
      textOnlyFallback = true;
      app.logger.warn({ err: error, commandUrl, buttonNames: buttons.map(button => button.name) }, 'Native-flow delivery failed or timed out; using readable text fallback');
    }

    if (textOnlyFallback) {
      // Continue below with plain text; do not repeat a potentially stalled media upload.
    }
  }

  const fallbackLines = [highQualityImageSent
    ? safeText(options.interactiveBody || 'Gunakan daftar pilihan pada pesan sebelumnya.', 900)
    : caption];
  for (const button of nativeButtons) {
    if (button.name === 'single_select') {
      try {
        const params = JSON.parse(button.buttonParamsJson);
        if (params.title) fallbackLines.push(params.title);
        for (const section of params.sections || []) {
          if (section.title) fallbackLines.push('▸ ' + section.title + (section.highlight_label ? ' · ' + section.highlight_label : ''));
          let hiddenSelectionToken = false;
          for (const item of section.rows || []) {
            const rowId = String(item.id || '');
            const isOpaqueSelection = /\s--open\s+[A-Za-z0-9_-]{8,}\s*$/.test(rowId);
            if (isOpaqueSelection) hiddenSelectionToken = true;
            fallbackLines.push('› ' + item.title
              + (item.description ? '\n  ' + item.description : '')
              + (rowId && !isOpaqueSelection ? '\n  ID: ' + rowId : ''));
          }
          if (hiddenSelectionToken) {
            fallbackLines.push('Pilihan detail memakai token internal yang tidak ditampilkan di pesan teks. Jalankan ulang pencarian dan gunakan tombol daftar saat tersedia.');
          }
        }
      } catch (error) {
        app.logger.warn({ err: error }, 'Native-flow list could not be formatted for text fallback');
      }
    } else if (button.name === 'cta_copy') {
      try {
        const params = JSON.parse(button.buttonParamsJson);
        if (params.copy_code) fallbackLines.push((params.display_text || 'Copy') + ': ' + String(params.copy_code));
      } catch (error) {
        app.logger.warn({ err: error }, 'CTA copy could not be formatted for text fallback');
      }
    }
  }
  for (const button of urlButtons) fallbackLines.push('🌐 ' + button.text + ': ' + button.url);
  for (const button of quickReplies) fallbackLines.push('› ' + button.text + ': ' + button.id);
  if (options.footer) fallbackLines.push(String(options.footer));
  const fallbackText = fallbackLines.join('\n\n');
  const content = options.image && !highQualityImageSent && !textOnlyFallback
    ? { image: options.image, caption: fallbackText, ...(options.mentions?.length ? { mentions: options.mentions } : {}) }
    : { text: fallbackText, ...(options.mentions?.length ? { mentions: options.mentions } : {}) };
  return sock.sendMessage(chatId, content, { ...messageOptions, ...quoteOptions });
}


const CAROUSEL_FALLBACK_PNG = (() => {
  const canvas = createCanvas(800, 450);
  const ctx = canvas.getContext('2d');
  const background = ctx.createLinearGradient(0, 0, 800, 450);
  background.addColorStop(0, '#061326');
  background.addColorStop(0.55, '#0c2b45');
  background.addColorStop(1, '#151b3a');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 800, 450);

  const glow = ctx.createRadialGradient(610, 120, 10, 610, 120, 310);
  glow.addColorStop(0, 'rgba(52, 211, 235, .28)');
  glow.addColorStop(1, 'rgba(52, 211, 235, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(300, 0, 500, 420);

  ctx.strokeStyle = 'rgba(117, 190, 225, .10)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 800; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 450); ctx.stroke();
  }
  for (let y = 0; y <= 450; y += 40) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(800, y); ctx.stroke();
  }

  const ring = ctx.createLinearGradient(280, 150, 520, 310);
  ring.addColorStop(0, '#5ce2ef');
  ring.addColorStop(.55, '#7cbaff');
  ring.addColorStop(1, '#a58aff');
  ctx.strokeStyle = ring;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(400, 194, 65, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(102, 221, 239, .55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(400, 194, 91, 30, -.48, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e9f9ff';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText('OCARLIZ SEARCH', 400, 320);
  ctx.fillStyle = '#88aac4';
  ctx.font = '16px sans-serif';
  ctx.fillText('PREVIEW IMAGE UNAVAILABLE', 400, 354);
  return canvas.toBuffer('image/png');
})();

function safeCarouselUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())
      || url.hostname.toLowerCase().endsWith('.local')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function allowedThumbnailUrl(value) {
  const url = safeCarouselUrl(value);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const allowed = host === 'i.ytimg.com' || host === 'img.youtube.com' || host.endsWith('.ytimg.com')
      || host === 'encrypted-tbn0.gstatic.com' || host.endsWith('.gstatic.com')
      || host.endsWith('.bing.net') || host === 'external-content.duckduckgo.com'
      || (host === 'www.google.com' && parsed.pathname === '/s2/favicons')
      || host === 'images.unsplash.com';
    return allowed ? url : null;
  } catch {
    return null;
  }
}

async function carouselImageBuffer(card) {
  if (Buffer.isBuffer(card.image)) return card.image;
  const url = allowedThumbnailUrl(card.imageUrl);
  if (url) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OcarlizBot/1.0)' },
        signal: AbortSignal.timeout(8000),
        redirect: 'follow'
      });
      const finalUrl = allowedThumbnailUrl(response.url || url);
      const type = response.headers.get('content-type') || '';
      const declaredSize = Number(response.headers.get('content-length') || 0);
      if (response.ok && finalUrl && type.toLowerCase().startsWith('image/')
        && (!declaredSize || declaredSize <= 4 * 1024 * 1024)) {
        const data = Buffer.from(await response.arrayBuffer());
        if (data.length > 0 && data.length <= 4 * 1024 * 1024) return data;
      }
    } catch {
      // Broken, blocked, or oversized thumbnails use the bundled fallback.
    }
  }
  return CAROUSEL_FALLBACK_PNG;
}

export function buildCarouselButton(button) {
  if (!button || !button.text) return null;
  const text = String(button.text).slice(0, 20);
  if (button.type === 'webview' || button.type === 'url') {
    const url = safeCarouselUrl(button.url);
    if (!url) return null;
    return {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: text || 'Buka tautan',
        url,
        merchant_url: url
      })
    };
  }
  if (button.type === 'quick_reply' && button.id) {
    return {
      name: 'quick_reply',
      buttonParamsJson: JSON.stringify({ display_text: text, id: String(button.id).slice(0, 512) })
    };
  }
  return null;
}

export function normalizeCarouselCard(card = {}) {
  const title = String(card.title || 'Hasil pencarian').replace(/[\r\n]+/g, ' ').trim().slice(0, 60);
  const subtitle = String(card.subtitle || card.domain || card.channel || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 60);
  const body = String(card.body || card.description || 'Buka kartu ini untuk melihat informasi lengkap.').slice(0, 950);
  const buttons = (Array.isArray(card.buttons) ? card.buttons : [])
    .map(button => ({ ...button, text: String(button?.text || '').trim().slice(0, 20) }))
    .filter(button => buildCarouselButton(button)).slice(0, 3);
  const url = safeCarouselUrl(card.url);
  if (url && !buttons.some(button => button.url === url) && buttons.length < 3) {
    buttons.push({ type: 'webview', text: card.buttonText || 'Buka sumber', url });
  }
  return { ...card, title, subtitle, body, url, imageUrl: allowedThumbnailUrl(card.imageUrl), buttons };
}

export async function sendCarouselMessage({ app, sock, chatId, message, title, body, footer, cards = [] }) {
  const normalizedCards = cards.map(normalizeCarouselCard);
  const selected = normalizedCards.filter(card => card && card.title
    && (safeCarouselUrl(card.url) || card.buttons.some(button => buildCarouselButton(button)))).slice(0, 10);
  const nl = String.fromCharCode(10);
  const textFallback = () => {
    const lines = [body || title || 'Hasil pencarian'];
    selected.forEach((card, index) => {
      lines.push(nl + (index + 1) + '. *' + String(card.title) + '*');
      if (card.subtitle) lines.push(String(card.subtitle).slice(0, 100));
      if (card.body) lines.push(String(card.body).slice(0, 450));
      const actionLabels = (card.buttons || [])
        .map(button => buildCarouselButton(button) ? String(button.text) : '')
        .filter(Boolean);
      if (actionLabels.length) lines.push('Aksi: ' + actionLabels.join(' · '));
    });
    lines.push(nl + 'Preview carousel tidak tersedia pada sesi ini. Lakukan pencarian melalui Search Studio Ocarliz.');
    return sock.sendMessage(chatId, { text: lines.join(nl) }, { quoted: message });
  };

  if (selected.length < 2) return textFallback();

  try {
    const prepared = await Promise.all(selected.map(async card => {
      const imageBuffer = await carouselImageBuffer(card);
      const media = await prepareWAMessageMedia({ image: imageBuffer }, { upload: sock.waUploadToServer });
      const buttons = (card.buttons || (card.url ? [{ type: 'webview', text: card.buttonText || 'Buka hasil', url: card.url }] : []))
        .map(buildCarouselButton).filter(Boolean).slice(0, 3);
      return {
        header: {
          title: String(card.title).slice(0, 60),
          subtitle: String(card.subtitle || card.domain || '').slice(0, 60),
          hasMediaAttachment: true,
          imageMessage: media.imageMessage
        },
        body: { text: String(card.body || 'Buka kartu ini untuk melihat informasi lengkap.').slice(0, 950) },
        footer: { text: String(card.footer || footer || app.config.botName || 'OCARLIZ BOT').slice(0, 60) },
        nativeFlowMessage: { buttons, messageParamsJson: '{}' }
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
    options: { ...options, command: options.command || plugin.name }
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
  const createCustomReply = (text, templateOrOptions = {}, options = {}) => {
    const settings = typeof templateOrOptions === 'string'
      ? { ...options, freplyTemplate: templateOrOptions }
      : { ...(templateOrOptions || {}) };
    return send(String(text ?? ''), { ...settings, replyMode: 'freply' });
  };
  const m = {
    ...message,
    chat: serialized.chatId,
    sender: serialized.senderId,
    pushName: serialized.pushName,
    text: serialized.text,
    quoted,
    reply: (text, options) => send(String(text ?? ''), options),
    freply: createCustomReply,
    replyFake: createCustomReply,
    getFake: (template, options = {}) => createFreplyQuote({
      chatId: serialized.chatId,
      botJid: sock.authState?.creds?.me?.id || sock.user?.id || '',
      template: template || app.databases.get('owner-config').get('global', {}).freplyTemplate || FREPLY_TEMPLATES.text,
      botName: app.config.botName || 'OCARLIZ BOT',
      ownerName: app.config.ownerName || 'Arifi Razzaq',
      ...options
    })
  };

  return {
    app, sock, message, serialized, plugin, user, group, isOwner, isAdmin, m,
    chatId: serialized.chatId, senderId: serialized.senderId, senderName: serialized.pushName,
    args: serialized.args, query: serialized.query, prefix: serialized.prefixUsed || app.config.prefix, prefixes: app.config.prefixes,
    reply: (text, options) => send(text, options),
    freply: createCustomReply,
    replyFake: createCustomReply,
    getFake: m.getFake,
    carousel: payload => sendCarouselMessage({
      app,
      sock,
      chatId: serialized.chatId,
      message,
      pushName: serialized.pushName,
      ...payload
    }),
    react: async emoji => sock.sendMessage(serialized.chatId, { react: { text: emoji, key: message.key } }),
    mention: jid => '@' + String(jid).split('@')[0],
    commandUrl,
    publicUrl: baseUrl
  };
}
