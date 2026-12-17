import { createCanvas, loadImage } from '@napi-rs/canvas';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const BANNER = path.join(ROOT, 'ocarliz-banner.png');
const LOGO = path.join(ROOT, 'ocarliz-logo.svg');

export class CanvasService {
  async #base(width = 1280, height = 720) {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(BANNER); ctx.drawImage(bg, 0, 0, width, height); }
    catch { const gradient = ctx.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, '#06142c'); gradient.addColorStop(1, '#15103a'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height); }
    ctx.fillStyle = 'rgba(3, 9, 26, 0.26)'; ctx.fillRect(0, 0, width, height);
    return { canvas, ctx };
  }
  async menu({ name, owner = 'Arifi Razzaq', level = 1, progress = 0, weather, menuGroups = [], total = 0, categoryCount = menuGroups.length, time, status = 'ONLINE' }) {
    const width = 1600, height = 900;
    const { canvas, ctx } = await this.#base(width, height);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const rounded = (x, y, w, h, r, fill, stroke) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
    };
    const fit = (value, max, font) => {
      ctx.font = font; let out = String(value ?? '');
      while (out.length > 3 && ctx.measureText(out).width > max) out = out.slice(0, -2) + '…';
      return out;
    };
    rounded(44, 34, 1512, 205, 28, 'rgba(3, 13, 32, .90)', 'rgba(91, 190, 255, .48)');
    try { const logo = await loadImage(LOGO); ctx.drawImage(logo, 68, 70, 112, 112); } catch {}
    ctx.fillStyle = '#70dcff'; ctx.font = 'bold 22px sans-serif'; ctx.fillText('WHATSAPP AUTOMATION PLATFORM', 205, 78);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 54px sans-serif'; ctx.fillText('OCARLIZ BOT', 202, 142);
    ctx.fillStyle = '#c5e4f8'; ctx.font = '23px sans-serif'; ctx.fillText(fit(`by ${owner}  •  Halo, ${name}`, 610, '23px sans-serif'), 205, 188);
    ctx.fillStyle = '#79ddff'; ctx.font = 'bold 19px sans-serif'; ctx.fillText(`LEVEL ${level}  •  XP ${Math.round(progress)}%`, 850, 91);
    rounded(850, 112, 630, 13, 7, 'rgba(255,255,255,.16)');
    rounded(850, 112, 630 * Math.max(0, Math.min(100, progress)) / 100, 13, 7, '#37c9ff');
    ctx.fillStyle = '#e0f3ff'; ctx.font = '20px sans-serif'; ctx.fillText(`● ${status}  •  ${total} PERINTAH  •  ${categoryCount} KATEGORI`, 850, 169);
    ctx.fillText(fit(weather || 'Cuaca tidak tersedia', 630, '20px sans-serif'), 850, 204);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('DAFTAR PERINTAH', 60, 294);
    ctx.fillStyle = '#a8cde5'; ctx.font = '17px sans-serif'; ctx.fillText('Daftar perintah berdasarkan kategori', 62, 322);
    const cols = 3, gapX = 22, gapY = 18, cardW = 484, cardH = 238, gridX = 60, gridY = 350;
    menuGroups.slice(0, 6).forEach((group, index) => {
      const col = index % cols, row = Math.floor(index / cols), x = gridX + col * (cardW + gapX), y = gridY + row * (cardH + gapY);
      rounded(x, y, cardW, cardH, 20, 'rgba(3, 14, 34, .93)', 'rgba(100, 190, 255, .38)');
      ctx.fillStyle = '#70dcff'; ctx.font = 'bold 21px sans-serif';
      ctx.fillText(fit(`${group.icon}  ${group.label}`, cardW - 42, 'bold 21px sans-serif'), x + 22, y + 39);
      ctx.fillStyle = 'rgba(128, 206, 255, .32)'; ctx.fillRect(x + 22, y + 56, cardW - 44, 2);
      const commands = group.commands || [], gap = commands.length > 5 ? 25 : 29;
      commands.slice(0, 6).forEach((command, i) => {
        const yy = y + 88 + i * gap;
        ctx.fillStyle = '#68d9ff'; ctx.font = 'bold 19px sans-serif'; ctx.fillText('›', x + 25, yy);
        ctx.fillStyle = '#f0f7ff'; ctx.font = '19px sans-serif'; ctx.fillText(fit(command, cardW - 88, '19px sans-serif'), x + 48, yy);
      });
    });
    ctx.fillStyle = '#b5d8ef'; ctx.font = '17px sans-serif'; ctx.fillText(`${time || ''}  •  OCARLIZ BOT  •  BY ARIFI RAZZAQ`, 62, 874);
    return canvas.toBuffer('image/png');
  }
  async profile({ name, level, progress, closeness, mood, energy, coins, points }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 46px sans-serif'; ctx.fillText('USER PROFILE', 70, 100);
    ctx.fillStyle = '#9edcff'; ctx.font = '30px sans-serif'; ctx.fillText(String(name).slice(0, 34), 70, 160);
    const rows = [`LEVEL ${level}  •  XP PROGRESS ${progress}%`, `AI CLOSENESS ${closeness}  •  RELATIONSHIP ${Math.floor(closeness / 100) + 1}`, `MOOD ${String(mood).toUpperCase()}  •  ENERGY ${energy}%`, `COINS ${coins}  •  POINTS ${points}`];
    ctx.fillStyle = '#edf7ff'; ctx.font = '28px sans-serif';
    rows.forEach((row, i) => ctx.fillText(row, 72, 270 + i * 80));
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(72, 600, 650, 22);
    ctx.fillStyle = '#28c5ff'; ctx.fillRect(72, 600, 650 * Math.max(0, Math.min(100, progress)) / 100, 22);
    return canvas.toBuffer('image/png');
  }
  async welcome({ name, group, action, pictureUrl }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 54px sans-serif'; ctx.fillText(action === 'add' ? 'WELCOME' : 'GOODBYE', 80, 150);
    ctx.fillStyle = '#a7ddff'; ctx.font = 'bold 38px sans-serif'; ctx.fillText(String(name).slice(0, 32), 82, 220);
    ctx.fillStyle = '#eaf5ff'; ctx.font = '27px sans-serif'; ctx.fillText(String(group).slice(0, 42), 82, 285);
    ctx.font = '22px sans-serif'; ctx.fillText(action === 'add' ? 'Selamat bergabung di komunitas.' : 'Terima kasih telah menjadi bagian dari grup.', 82, 355);
    if (pictureUrl) {
      try { const image = await loadImage(pictureUrl); ctx.save(); ctx.beginPath(); ctx.arc(1045, 330, 115, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(image, 930, 215, 230, 230); ctx.restore(); }
      catch { /* profile picture URLs are optional */ }
    }
    ctx.fillStyle = '#98c9eb'; ctx.font = '20px sans-serif'; ctx.fillText('OCARLIZ BOT  •  COMMUNITY SYSTEM', 82, 650);
    return canvas.toBuffer('image/png');
  }
  async itemDrop({ item, group, rarity }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 52px sans-serif'; ctx.fillText('ITEM DROP DETECTED', 75, 130);
    ctx.fillStyle = '#83d5ff'; ctx.font = 'bold 44px sans-serif'; ctx.fillText(String(item).slice(0, 30), 80, 260);
    ctx.fillStyle = '#fff'; ctx.font = '28px sans-serif'; ctx.fillText(`RARITY: ${String(rarity).toUpperCase()}`, 80, 335);
    ctx.fillText(String(group).slice(0, 45), 80, 395);
    ctx.fillStyle = '#9ec5df'; ctx.font = '22px sans-serif'; ctx.fillText('Gunakan .claim untuk mengambil item ini.', 80, 600);
    return canvas.toBuffer('image/png');
  }
  async ticTacToe({ board, turn, title = 'TIC-TAC-TOE' }) {
    const { canvas, ctx } = await this.#base(900, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 42px sans-serif'; ctx.fillText(title, 70, 85);
    const size = 150, left = 195, top = 160;
    ctx.strokeStyle = '#9bdcff'; ctx.lineWidth = 7;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(left + i * size, top); ctx.lineTo(left + i * size, top + 3 * size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(left, top + i * size); ctx.lineTo(left + 3 * size, top + i * size); ctx.stroke(); }
    for (let i = 0; i < 9; i++) {
      const x = left + (i % 3) * size + size / 2;
      const y = top + Math.floor(i / 3) * size + size / 2;
      ctx.fillStyle = '#fff'; ctx.font = 'bold 72px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(board[i] || String(i + 1), x, y);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#a8d8f5'; ctx.font = '24px sans-serif'; ctx.fillText(`Giliran: ${turn}`, 70, 675);
    return canvas.toBuffer('image/png');
  }
}
