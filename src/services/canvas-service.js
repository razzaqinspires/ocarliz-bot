import { createCanvas, loadImage } from '@napi-rs/canvas';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
const BANNER = path.join(ROOT, 'ocarliz-banner.png');

export class CanvasService {
  async #base(width = 1280, height = 720) {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    try { const bg = await loadImage(BANNER); ctx.drawImage(bg, 0, 0, width, height); }
    catch { const gradient = ctx.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, '#06142c'); gradient.addColorStop(1, '#15103a'); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height); }
    ctx.fillStyle = 'rgba(3, 9, 26, 0.44)'; ctx.fillRect(0, 0, width, height);
    return { canvas, ctx };
  }
  async menu({ name, level, progress, weather, menuText, time }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 42px Arial'; ctx.fillText('OCARLIZ BOT', 64, 84);
    ctx.fillStyle = '#95dcff'; ctx.font = '24px Arial'; ctx.fillText(`Halo, ${String(name).slice(0, 32)}  •  Level ${level}`, 66, 128);
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(66, 150, 520, 18);
    ctx.fillStyle = '#28c5ff'; ctx.fillRect(66, 150, 520 * Math.max(0, Math.min(100, progress)) / 100, 18);
    ctx.fillStyle = '#dcefff'; ctx.font = '19px Arial'; ctx.fillText(`Progress ${progress}%  |  ${weather || 'Cuaca belum tersedia'}`, 66, 204);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 23px Arial'; ctx.fillText('COMMAND DIRECTORY', 66, 270);
    ctx.font = '20px Arial';
    const lines = String(menuText).split('\n').slice(0, 12);
    lines.forEach((line, index) => ctx.fillText(line.slice(0, 60), 66, 314 + index * 31));
    ctx.fillStyle = '#a6c5df'; ctx.font = '17px Arial'; ctx.fillText(`${time}  •  WhatsApp automation platform`, 66, 670);
    return canvas.toBuffer('image/png');
  }
  async profile({ name, level, progress, closeness, mood, energy, coins, points }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 46px Arial'; ctx.fillText('USER PROFILE', 70, 100);
    ctx.fillStyle = '#9edcff'; ctx.font = '30px Arial'; ctx.fillText(String(name).slice(0, 34), 70, 160);
    const rows = [`LEVEL ${level}  •  XP PROGRESS ${progress}%`, `AI CLOSENESS ${closeness}  •  RELATIONSHIP ${Math.floor(closeness / 100) + 1}`, `MOOD ${String(mood).toUpperCase()}  •  ENERGY ${energy}%`, `COINS ${coins}  •  POINTS ${points}`];
    ctx.fillStyle = '#edf7ff'; ctx.font = '28px Arial';
    rows.forEach((row, i) => ctx.fillText(row, 72, 270 + i * 80));
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(72, 600, 650, 22);
    ctx.fillStyle = '#28c5ff'; ctx.fillRect(72, 600, 650 * Math.max(0, Math.min(100, progress)) / 100, 22);
    return canvas.toBuffer('image/png');
  }
  async welcome({ name, group, action, pictureUrl }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 54px Arial'; ctx.fillText(action === 'add' ? 'WELCOME' : 'GOODBYE', 80, 150);
    ctx.fillStyle = '#a7ddff'; ctx.font = 'bold 38px Arial'; ctx.fillText(String(name).slice(0, 32), 82, 220);
    ctx.fillStyle = '#eaf5ff'; ctx.font = '27px Arial'; ctx.fillText(String(group).slice(0, 42), 82, 285);
    ctx.font = '22px Arial'; ctx.fillText(action === 'add' ? 'Selamat bergabung di komunitas.' : 'Terima kasih telah menjadi bagian dari grup.', 82, 355);
    if (pictureUrl) {
      try { const image = await loadImage(pictureUrl); ctx.save(); ctx.beginPath(); ctx.arc(1045, 330, 115, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(image, 930, 215, 230, 230); ctx.restore(); }
      catch { /* profile picture URLs are optional */ }
    }
    ctx.fillStyle = '#98c9eb'; ctx.font = '20px Arial'; ctx.fillText('OCARLIZ BOT  •  COMMUNITY SYSTEM', 82, 650);
    return canvas.toBuffer('image/png');
  }
  async itemDrop({ item, group, rarity }) {
    const { canvas, ctx } = await this.#base(1280, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 52px Arial'; ctx.fillText('ITEM DROP DETECTED', 75, 130);
    ctx.fillStyle = '#83d5ff'; ctx.font = 'bold 44px Arial'; ctx.fillText(String(item).slice(0, 30), 80, 260);
    ctx.fillStyle = '#fff'; ctx.font = '28px Arial'; ctx.fillText(`RARITY: ${String(rarity).toUpperCase()}`, 80, 335);
    ctx.fillText(String(group).slice(0, 45), 80, 395);
    ctx.fillStyle = '#9ec5df'; ctx.font = '22px Arial'; ctx.fillText('Gunakan .claim untuk mengambil item ini.', 80, 600);
    return canvas.toBuffer('image/png');
  }
  async ticTacToe({ board, turn, title = 'TIC-TAC-TOE' }) {
    const { canvas, ctx } = await this.#base(900, 720);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 42px Arial'; ctx.fillText(title, 70, 85);
    const size = 150, left = 195, top = 160;
    ctx.strokeStyle = '#9bdcff'; ctx.lineWidth = 7;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(left + i * size, top); ctx.lineTo(left + i * size, top + 3 * size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(left, top + i * size); ctx.lineTo(left + 3 * size, top + i * size); ctx.stroke(); }
    for (let i = 0; i < 9; i++) {
      const x = left + (i % 3) * size + size / 2;
      const y = top + Math.floor(i / 3) * size + size / 2;
      ctx.fillStyle = '#fff'; ctx.font = 'bold 72px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(board[i] || String(i + 1), x, y);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#a8d8f5'; ctx.font = '24px Arial'; ctx.fillText(`Giliran: ${turn}`, 70, 675);
    return canvas.toBuffer('image/png');
  }
}
