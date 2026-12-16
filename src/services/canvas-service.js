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
  async menu({ name, owner = 'Arifi Razzaq', level, progress, weather, menuGroups = [], total = 0, categoryCount = menuGroups.length, time, status = 'ONLINE' }) {
    const cardWidth = 620, cardGap = 28, left = 64, right = 712;
    const rows = Math.ceil(menuGroups.length / 2);
    const heights = menuGroups.map(group => 104 + Math.ceil(group.commands.length / 2) * 34);
    let contentHeight = 0;
    for (let row = 0; row < rows; row++) contentHeight += Math.max(heights[row * 2] || 0, heights[row * 2 + 1] || 0) + 22;
    const height = Math.max(980, 440 + contentHeight + 120);
    const { canvas, ctx } = await this.#base(1360, height);
    const rounded = (x, y, w, h, r, fill, stroke) => {
      ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
    };

    rounded(48, 42, 1264, 250, 30, 'rgba(5, 16, 38, .84)', 'rgba(117, 202, 255, .35)');
    ctx.fillStyle = '#70d7ff'; ctx.font = 'bold 25px Arial';
    ctx.fillText('⚡ WHATSAPP AUTOMATION PLATFORM', 86, 94);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 58px Arial'; ctx.fillText('OCARLIZ BOT', 82, 164);
    ctx.fillStyle = '#b8d8ef'; ctx.font = '26px Arial';
    ctx.fillText(`by ${String(owner).slice(0, 38)}  •  Halo, ${String(name).slice(0, 28)}`, 86, 211);
    ctx.fillStyle = '#77dfff'; ctx.font = 'bold 21px Arial'; ctx.fillText(`LEVEL ${level}  •  ${progress}% XP`, 86, 258);
    rounded(770, 95, 470, 18, 9, 'rgba(255,255,255,.16)');
    rounded(770, 95, 470 * Math.max(0, Math.min(100, progress)) / 100, 9, 9, '#35c8ff');
    ctx.fillStyle = '#d9f1ff'; ctx.font = '21px Arial'; ctx.fillText(`STATUS  •  ${status}`, 770, 151);
    ctx.fillText(`COMMANDS  •  ${total}     CATEGORIES  •  ${categoryCount}`, 770, 193);
    ctx.fillText(String(weather || 'Cuaca tidak tersedia').slice(0, 42), 770, 235);

    ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Arial'; ctx.fillText('COMMAND DIRECTORY', 66, 360);
    ctx.fillStyle = '#9fc7e2'; ctx.font = '19px Arial'; ctx.fillText('Daftar perintah berdasarkan kategori', 68, 395);
    let y = 430;
    for (let row = 0; row < rows; row++) {
      const groups = [menuGroups[row * 2], menuGroups[row * 2 + 1]];
      const rowHeight = Math.max(heights[row * 2] || 0, heights[row * 2 + 1] || 0);
      groups.forEach((group, column) => {
        if (!group) return;
        const x = column === 0 ? left : right;
        rounded(x, y, cardWidth, rowHeight, 22, 'rgba(4, 15, 34, .84)', 'rgba(119, 201, 255, .28)');
        ctx.fillStyle = '#76ddff'; ctx.font = 'bold 25px Arial';
        ctx.fillText(`${group.icon}  ${group.label}`, x + 28, y + 48);
        ctx.fillStyle = 'rgba(133, 211, 255, .28)'; ctx.fillRect(x + 28, y + 66, cardWidth - 56, 2);
        group.commands.forEach((command, index) => {
          const tx = x + 34 + (index % 2) * 275, ty = y + 108 + Math.floor(index / 2) * 34;
          ctx.fillStyle = '#64d3ff'; ctx.font = 'bold 22px Arial'; ctx.fillText('›', tx, ty);
          ctx.fillStyle = '#edf7ff'; ctx.font = '22px Arial'; ctx.fillText(command.slice(0, 23), tx + 22, ty);
        });
      });
      y += rowHeight + 22;
    }
    ctx.fillStyle = '#a9cde5'; ctx.font = '19px Arial';
    ctx.fillText(`${time}  •  OCARLIZ BOT  •  ${total} COMMANDS`, 66, height - 56);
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
