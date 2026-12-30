import { createCanvas, loadImage } from '@napi-rs/canvas';
import path from 'node:path';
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
}
