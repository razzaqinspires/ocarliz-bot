import { createCanvas, loadImage } from '@napi-rs/canvas';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ASSET_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const RPG_SHELL = path.join(ASSET_ROOT, 'rpg', 'rpg-command-shell.svg');
const RPG_ELEMENTS = path.join(ASSET_ROOT, 'rpg', 'rpg-elements.svg');
const MENFESS_SHELL = path.join(ASSET_ROOT, 'menfess', 'menfess-command-shell.svg');
const MENFESS_ELEMENTS = path.join(ASSET_ROOT, 'menfess', 'menfess-elements.svg');

function fitText(ctx, value, font, maxWidth) {
  let text = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  ctx.font = font;
  while (text.length > 1 && ctx.measureText(text).width > maxWidth) {
    text = text.slice(0, -2).trimEnd() + '…';
  }
  return text;
}

export class PlayerFeatureCanvas {
  async #render({ shell, elements, kicker, title, subtitle, metrics, cards, footer, accent = '#79d5ff' }) {
    const width = 1600, height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try {
      const background = await loadImage(shell);
      ctx.drawImage(background, 0, 0, width, height);
    } catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#071526');
      gradient.addColorStop(1, '#151b34');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }

    try {
      const atlas = await loadImage(elements);
      ctx.drawImage(atlas, 1190, 72, 300, 82);
    } catch {
      // The primary SVG shell is sufficient when optional icon art is missing.
    }

    const draw = (value, x, y, font, color, maxWidth = 1200) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(0,0,0,.34)';
      ctx.shadowBlur = 5;
      ctx.fillText(fitText(ctx, value, font, maxWidth), x, y);
      ctx.restore();
    };
    const panel = (x, y, w, h, fill, stroke = 'rgba(125,211,252,.22)') => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 22);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    };

    draw(kicker.toUpperCase(), 112, 102, 'bold 20px OcarlizSans, Arial, sans-serif', accent, 1000);
    draw(title.toUpperCase(), 108, 198, 'bold 58px OcarlizSans, Arial, sans-serif', '#f4f9ff', 1240);
    draw(subtitle, 112, 247, '20px OcarlizSans, Arial, sans-serif', '#a9c7df', 1320);

    const metricWidth = 430;
    metrics.slice(0, 3).forEach((item, index) => {
      const x = 112 + index * 455;
      panel(x, 292, metricWidth, 112, 'rgba(5,19,40,.80)');
      draw(String(item.label).toUpperCase(), x + 22, 330, 'bold 15px OcarlizSans, Arial, sans-serif', '#8fb3cf', metricWidth - 44);
      draw(item.value, x + 22, 377, 'bold 31px OcarlizSans, Arial, sans-serif', item.color || '#f4f9ff', metricWidth - 44);
    });

    const cardWidth = 650;
    cards.slice(0, 2).forEach((card, index) => {
      const x = 112 + index * 680;
      panel(x, 456, cardWidth, 260, 'rgba(5,18,38,.84)');
      draw(card.label.toUpperCase(), x + 26, 501, 'bold 15px OcarlizSans, Arial, sans-serif', accent, cardWidth - 52);
      draw(card.title, x + 26, 555, 'bold 30px OcarlizSans, Arial, sans-serif', '#f5f9ff', cardWidth - 52);
      (card.lines || []).slice(0, 4).forEach((line, lineIndex) => {
        draw('• ' + line, x + 28, 604 + lineIndex * 28, '18px OcarlizSans, Arial, sans-serif', '#c1d6e7', cardWidth - 56);
      });
    });

    draw(footer, 112, 824, 'bold 17px OcarlizSans, Arial, sans-serif', '#91b4cd', 1350);
    return canvas.toBuffer('image/png');
  }

  async rpgCard({ playerName = 'Player', level = 1, rank = 'BRONZE', xp = 0, premium = false } = {}) {
    return this.#render({
      shell: RPG_SHELL,
      elements: RPG_ELEMENTS,
      kicker: 'OCARLIZ BOT / PLAYER CENTER',
      title: 'RPG World · Player Hub',
      subtitle: 'Connected game foundations · World modules are being developed by the game team.',
      accent: '#9fe7ce',
      metrics: [
        { label: 'PLAYER', value: playerName, color: '#f2f8ff' },
        { label: 'LEVEL / RANK', value: 'Lv.' + level + ' · ' + rank, color: '#f4d28a' },
        { label: 'EXPERIENCE', value: Number(xp).toLocaleString('id-ID') + ' XP', color: '#8dd9ff' }
      ],
      cards: [
        { label: 'CONNECTED NOW', title: 'Playable foundation', lines: ['Character Profile and player progression', 'Quest Journal and achievements', 'Store, Loadout, and Leaderboard'] },
        { label: 'ROADMAP PLACEHOLDERS', title: 'World systems in development', lines: ['Exploration · Dungeons · Guilds', 'Combat · Crafting · Companions', 'Premium membership: ' + (premium ? 'ACTIVE' : 'FREE')] }
      ],
      footer: 'OCARLIZ BOT · RPG WORLD FOUNDATION · NOT A RELEASED GAME'
    });
  }

  async menfessCard({ title = 'Anonymous Messaging', subtitle = 'Private one-to-one sessions' } = {}) {
    return this.#render({
      shell: MENFESS_SHELL,
      elements: MENFESS_ELEMENTS,
      kicker: 'OCARLIZ BOT / SOCIAL SYSTEM',
      title,
      subtitle,
      accent: '#e7b7ff',
      metrics: [
        { label: 'CHANNEL', value: 'PRIVATE DM', color: '#f3d9ff' },
        { label: 'SESSION', value: '7 DAYS', color: '#a9e8ff' },
        { label: 'STORAGE', value: 'METADATA ONLY', color: '#9fe7ce' }
      ],
      cards: [
        { label: 'ANONYMOUS DELIVERY', title: 'No identity in the message', lines: ['Recipient receives a session ID', 'Replies route through the active session', 'Only participants can continue or close'] },
        { label: 'PRIVACY DESIGN', title: 'Message body is not archived', lines: ['Message text is not written to the session database', 'Logs contain session event codes, not message content', 'The bot still processes routing metadata'] }
      ],
      footer: 'OCARLIZ BOT · MENFESS / CONFESS · PRIVATE MESSAGING'
    });
  }

  async inventoryCard({ playerName = 'Player', totalItems = 0, equipped = {}, equippedCount = 0, items = [], modifiers = {}, activeEffects = [] } = {}) {
    const width = 1600, height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(RPG_SHELL); ctx.drawImage(bg, 0, 0, width, height); }
    catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#071226'); gradient.addColorStop(1, '#17182f');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    }
    const panel = (x, y, w, h, fill = 'rgba(5,16,38,.88)', stroke = 'rgba(160,190,235,.35)') => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
    };
    const text = (value, x, y, size = 20, color = '#edf4ff', maxWidth = 600, weight = 'normal') => {
      ctx.save(); ctx.font = weight + ' ' + size + 'px OcarlizSans, Arial, sans-serif';
      ctx.fillStyle = color; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6;
      ctx.fillText(fitText(ctx, value, ctx.font, maxWidth), x, y); ctx.restore();
    };
    const signed = value => (Number(value) > 0 ? '+' : '') + (Number(value) || 0) + '%';
    text('OCARLIZ BOT  /  PLAYER CENTER', 76, 66, 18, '#9fe7ce', 700, 'bold');
    text('INVENTORY', 72, 137, 54, '#fff2d0', 700, 'bold');
    text(playerName + '  ·  Equipment & passive effects', 76, 174, 19, '#b8cbe4', 980);
    panel(70, 205, 330, 112); panel(420, 205, 330, 112); panel(770, 205, 330, 112); panel(1120, 205, 410, 112);
    text('TOTAL ITEM', 98, 245, 15, '#9bb4d3', 240, 'bold');
    text(String(totalItems), 98, 292, 33, '#fff2d0', 260, 'bold');
    text('EQUIPPED', 448, 245, 15, '#9bb4d3', 240, 'bold');
    text(String(equippedCount) + ' / 5 SLOTS', 448, 292, 28, '#c9a7ff', 280, 'bold');
    text('ACTIVE ABILITY', 798, 245, 15, '#9bb4d3', 240, 'bold');
    text(String(activeEffects.length) + ' EFFECT', 798, 292, 28, '#8de4d1', 280, 'bold');
    text('REWARD MODIFIERS', 1148, 245, 15, '#9bb4d3', 300, 'bold');
    text('XP ' + signed(modifiers.xpPct) + '  ·  COIN ' + signed(modifiers.coinsPct) + '  ·  PTS ' + signed(modifiers.pointsPct), 1148, 290, 18, '#fff2d0', 355, 'bold');
    panel(70, 345, 360, 470);
    text('EQUIPMENT SLOTS', 100, 387, 18, '#f2d18b', 280, 'bold');
    const slots = ['weapon', 'armor', 'accessory', 'core', 'relic'];
    slots.forEach((slot, index) => {
      const item = equipped[slot];
      const y = 423 + index * 72;
      panel(92, y - 28, 316, 58, 'rgba(20,31,60,.86)', item ? (item.rarityColor || '#9fe7ce') : 'rgba(150,170,210,.25)');
      text(slot.toUpperCase(), 110, y - 4, 13, '#94aac8', 110, 'bold');
      text(item ? item.name : 'EMPTY SLOT', 110, y + 21, 17, item ? '#fff0cb' : '#7889a7', 270, 'bold');
    });
    panel(450, 345, 720, 470);
    text('OWNED ITEMS  ·  TOP 8', 480, 387, 18, '#f2d18b', 600, 'bold');
    let sprite = '';
    try { sprite = readFileSync(path.join(ASSET_ROOT, 'item-drop', 'item-icons.svg'), 'utf8'); } catch {}
    const visible = items.slice(0, 8);
    for (let index = 0; index < visible.length; index++) {
      const item = visible[index];
      const col = index % 2, row = Math.floor(index / 2);
      const x = 475 + col * 342, y = 422 + row * 90;
      panel(x, y - 28, 322, 76, 'rgba(16,28,55,.92)', item.rarityColor || 'rgba(160,190,235,.25)');
      const id = String(item.id || '').replace(/[^a-z0-9_-]/gi, '');
      if (sprite && id) {
        try {
          const match = sprite.match(new RegExp('<symbol id="' + id + '"[\\s\\S]*?</symbol>'));
          if (match) {
            const inner = match[0].slice(match[0].indexOf('>') + 1, match[0].lastIndexOf('</symbol>'));
            const icon = await loadImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">' + inner + '</svg>'));
            ctx.drawImage(icon, x + 7, y - 23, 66, 66);
          }
        } catch {}
      }
      text(item.name, x + 82, y - 1, 16, '#f4f7ff', 218, 'bold');
      text(String(item.rarity || 'common').toUpperCase() + ' · x' + item.quantity + (item.equippedSlot ? ' · EQUIPPED' : ''), x + 82, y + 25, 12, item.rarityColor || '#b8cbe4', 218);
    }
    if (!visible.length) text('Belum ada item. Klaim drop dari grup untuk mulai mengisi inventory.', 485, 470, 18, '#a9bedb', 625);
    panel(1190, 345, 340, 470);
    text('ACTIVE EFFECTS', 1220, 387, 18, '#f2d18b', 280, 'bold');
    if (activeEffects.length) {
      activeEffects.slice(0, 5).forEach((effect, index) => {
        const y = 435 + index * 64;
        text(effect.name || effect.itemId, 1220, y, 15, '#d9c7ff', 270, 'bold');
        text(effect.sideEffectDescription || effect.description || 'Timed effect', 1220, y + 25, 12, '#c2d2e6', 270);
      });
    } else text('Tidak ada ability yang sedang aktif.', 1220, 440, 15, '#9aabc6', 270);
    text('Buff dan efek samping dihitung bersama.', 1220, 750, 13, '#91e3d0', 280, 'bold');
    text('Pilih item melalui button list untuk Equip / Unequip.', 76, 856, 18, '#b9cde5', 1100);
    text('OCARLIZ BOT  ·  INVENTORY SYSTEM  ·  EQUIPMENT TRADE-OFFS', 76, 884, 13, '#8199b6', 1200, 'bold');
    return canvas.toBuffer('image/png');
  }

  async characterCard({ playerName = 'Player', level = 1, rank = 'BRONZE', xp = 0, stats = {}, equipped = {}, modifiers = {} } = {}) {
    const width = 1600, height = 900;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(RPG_SHELL); ctx.drawImage(bg, 0, 0, width, height); }
    catch {
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#08142a'); gradient.addColorStop(1, '#1a1538');
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
    }
    const panel = (x, y, w, h) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 22);
      ctx.fillStyle = 'rgba(5,17,39,.86)'; ctx.fill();
      ctx.strokeStyle = 'rgba(151,181,231,.34)'; ctx.lineWidth = 2; ctx.stroke();
    };
    const text = (value, x, y, size = 20, color = '#edf4ff', maxWidth = 500, weight = 'normal') => {
      ctx.save(); ctx.font = weight + ' ' + size + 'px OcarlizSans, Arial, sans-serif';
      ctx.fillStyle = color; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6;
      ctx.fillText(fitText(ctx, value, ctx.font, maxWidth), x, y); ctx.restore();
    };
    text('OCARLIZ BOT  /  CHARACTER ARCHIVE', 76, 66, 18, '#9fe7ce', 760, 'bold');
    text('CHARACTER UI', 72, 137, 54, '#fff2d0', 700, 'bold');
    text(playerName + '  ·  Player model preview', 76, 174, 19, '#b8cbe4', 900);
    panel(70, 220, 390, 560); panel(1140, 220, 390, 560);
    text('PLAYER IDENTITY', 104, 267, 17, '#f2d18b', 300, 'bold');
    text(playerName, 104, 320, 28, '#ffffff', 315, 'bold');
    text('LEVEL ' + level, 104, 374, 22, '#b9a0ff', 300, 'bold');
    text('RANK  ' + String(rank).toUpperCase(), 104, 413, 20, '#f0d18c', 300, 'bold');
    text(Number(xp).toLocaleString('id-ID') + ' TOTAL XP', 104, 453, 16, '#9fdcf4', 300);
    text('EQUIPPED GEAR', 104, 518, 17, '#f2d18b', 300, 'bold');
    ['weapon', 'armor', 'accessory', 'core', 'relic'].forEach((slot, index) => {
      const item = equipped[slot];
      text(slot.toUpperCase() + ': ' + (item ? item.name : '—'), 106, 559 + index * 35, 15, item ? '#f4f6ff' : '#8798b5', 320);
    });
    text('CHARACTER ATTRIBUTES', 1174, 267, 17, '#f2d18b', 310, 'bold');
    const attributes = [
      ['POWER', stats.power], ['DEFENSE', stats.defense], ['VITALITY', stats.vitality], ['LUCK', stats.luck]
    ];
    attributes.forEach((entry, index) => {
      const y = 330 + index * 74;
      text(entry[0], 1174, y, 15, '#9fb5d2', 180, 'bold');
      text(String(Number(entry[1]) || 0), 1460, y, 25, '#f5f1ff', 50, 'bold');
      ctx.fillStyle = 'rgba(125,150,195,.2)'; ctx.fillRect(1174, y + 18, 300, 7);
      ctx.fillStyle = '#9a85e9'; ctx.fillRect(1174, y + 18, Math.max(12, Math.min(300, (Number(entry[1]) || 0) * 4)), 7);
    });
    text('REWARD MODIFIERS', 1174, 660, 17, '#f2d18b', 310, 'bold');
    text('XP ' + (Number(modifiers.xpPct) > 0 ? '+' : '') + (Number(modifiers.xpPct) || 0) + '%', 1174, 700, 18, '#8fe2cc', 300, 'bold');
    text('COINS ' + (Number(modifiers.coinsPct) > 0 ? '+' : '') + (Number(modifiers.coinsPct) || 0) + '%', 1174, 735, 18, '#f2d18b', 300, 'bold');
    text('POINTS ' + (Number(modifiers.pointsPct) > 0 ? '+' : '') + (Number(modifiers.pointsPct) || 0) + '%', 1174, 770, 18, '#c5a7ff', 300, 'bold');
    const glow = ctx.createRadialGradient(800, 430, 20, 800, 430, 360);
    glow.addColorStop(0, 'rgba(123,93,231,.34)'); glow.addColorStop(1, 'rgba(12,17,42,0)');
    ctx.fillStyle = glow; ctx.fillRect(455, 190, 690, 560);
    ctx.save();
    ctx.shadowColor = 'rgba(129,102,255,.7)'; ctx.shadowBlur = 38;
    ctx.fillStyle = 'rgba(25,41,79,.86)';
    ctx.beginPath(); ctx.arc(800, 340, 72, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(22,37,72,.92)';
    ctx.beginPath(); ctx.moveTo(800, 420); ctx.lineTo(665, 706); ctx.quadraticCurveTo(800, 770, 935, 706); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(122,151,218,.75)';
    ctx.beginPath(); ctx.arc(800, 340, 54, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(29,45,83,.96)';
    ctx.beginPath(); ctx.moveTo(800, 410); ctx.lineTo(720, 682); ctx.quadraticCurveTo(800, 728, 880, 682); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(208,193,255,.72)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(800, 430, 248, -2.55, -.58); ctx.stroke();
    ctx.beginPath(); ctx.arc(800, 430, 248, .58, 2.55); ctx.stroke();
    panel(510, 752, 580, 58);
    text('VISUAL CHARACTER MODEL  ·  PLACEHOLDER', 800, 790, 17, '#d9c8ff', 520, 'bold');
    text('Model 3D, animation, and battle rendering have not been connected yet.', 510, 844, 15, '#94a9c7', 580);
    text('OCARLIZ BOT  ·  CHARACTER DATA PREVIEW', 76, 884, 13, '#8199b6', 1100, 'bold');
    return canvas.toBuffer('image/png');
  }

}
