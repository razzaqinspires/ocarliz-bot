import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/profile');
const WIDTH = 2560;
const HEIGHT = 1440;
const TYPES = {
  1: { folder: 'type1/skins', prefix: 'ocarliz_profile_aligned_blank_', ext: '.png', coords: 'type1/coordinates_type1.json' },
  2: { folder: 'type2', prefix: 'ocarliz_profile_type2_', ext: '.png', coords: 'type2/coordinates_type2.json' },
  3: { folder: 'type3/skins', prefix: 'ocarliz_profile_type3_mythic_', ext: '.gif', coords: 'type3/coordinates_type3.json' },
  4: { folder: 'type4/skins', prefix: 'ocarliz_profile_type4_mythic_', ext: '.gif', coords: 'type4/coordinates_type4.json' },
  5: { folder: 'type5/skins', prefix: 'ocarliz_profile_type5_mythic_', ext: '.gif', coords: 'type5/coordinates_type5.json' }
};
const RANKS = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND', 'MYTHIC', 'SINGULARITY'];
let fontsReady = false;

function configFor(type) {
  const config = TYPES[Number(type)];
  if (!config) throw new RangeError('Profile type harus 1 sampai 5.');
  return config;
}
function registerFonts() {
  if (fontsReady) return;
  const dir = path.join(ROOT, 'fonts');
  for (const [file, family] of [
    ['Inter-Regular.otf', 'Inter'],
    ['Inter-SemiBold.otf', 'Inter SemiBold'],
    ['Inter-Bold.otf', 'Inter Bold'],
    ['Lato-Regular.ttf', 'Lato'],
    ['Lato-Bold.ttf', 'Lato Bold']
  ]) {
    const filePath = path.join(dir, file);
    if (existsSync(filePath)) GlobalFonts.registerFromPath(filePath, family);
  }
  fontsReady = true;
}

export async function listProfileSkins(type = null) {
  const selectedTypes = type == null ? [1, 2, 3, 4, 5] : [Number(type)];
  const output = [];
  for (const currentType of selectedTypes) {
    const config = configFor(currentType);
    const dir = path.join(ROOT, config.folder);
    if (!existsSync(dir)) continue;
    const names = (await fs.readdir(dir)).filter(name =>
      name.startsWith(config.prefix) && name.endsWith(config.ext)
    ).sort();
    names.forEach((file, index) => output.push({
      type: currentType,
      number: index + 1,
      id: file.slice(config.prefix.length, -config.ext.length),
      file,
      animated: config.ext === '.gif',
      path: path.join(dir, file)
    }));
  }
  return output;
}

export async function resolveProfileSkin(type, selection = 1) {
  const skins = await listProfileSkins(type);
  if (!skins.length) throw new Error('Aset Profile Type ' + type + ' belum dipasang. Jalankan npm run profile:assets:install terlebih dahulu.');
  const value = String(selection || '1').trim().toLowerCase();
  const result = /^\d+$/.test(value)
    ? skins[Number(value) - 1]
    : skins.find(skin => skin.id.toLowerCase() === value || skin.file.toLowerCase() === value);
  if (!result) throw new Error('Skin tidak ditemukan. Gunakan .profile skin list ' + type + '.');
  return result;
}

function clamp(value) { return Math.max(0, Math.min(1, Number(value) || 0)); }
function text(ctx, value, x, y, options = {}) {
  if (value === undefined || value === null) return;
  const size = options.size || 26;
  const maxWidth = options.maxWidth || 900;
  ctx.save();
  ctx.font = (options.weight || '600') + ' ' + size + 'px ' + (options.family || '"Inter SemiBold"');
  ctx.fillStyle = options.color || '#F3F7FF';
  ctx.textAlign = options.align || 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.72)';
  ctx.shadowBlur = 4;
  let valueText = String(value);
  while (valueText.length > 3 && ctx.measureText(valueText).width > maxWidth) valueText = valueText.slice(0, -2) + '…';
  ctx.fillText(valueText, x, y, maxWidth);
  ctx.restore();
}
function boxSize(box) {
  return { width: box.width || box.w, height: box.height || box.h };
}
function avatar(ctx, image, box) {
  if (!image || !box) return;
  const s = boxSize(box);
  const radius = Math.min(s.width, s.height) / 2 - 8;
  const cx = box.x + s.width / 2, cy = box.y + s.height / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();
  const scale = Math.max(s.width / image.width, s.height / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
}
function badge(ctx, image, box) {
  if (!image || !box) return;
  const s = boxSize(box);
  const scale = Math.min((s.width - 12) / image.width, (s.height - 12) / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, box.x + (s.width - w) / 2, box.y + (s.height - h) / 2, w, h);
}
function xpBar(ctx, box, current, required, accent = '#58D5F2') {
  if (!box) return;
  const s = boxSize(box), ratio = clamp((Number(current) || 0) / Math.max(1, Number(required) || 1));
  const radius = Math.min(24, s.height / 2);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(box.x, box.y, s.width, s.height, radius);
  ctx.fillStyle = 'rgba(1,7,18,.97)'; ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  const fillWidth = Math.max(0, (s.width - 8) * ratio);
  if (fillWidth > 0) {
    const gradient = ctx.createLinearGradient(box.x, box.y, box.x + fillWidth, box.y);
    gradient.addColorStop(0, accent); gradient.addColorStop(.7, '#B69AFF'); gradient.addColorStop(1, '#FFFFFF');
    ctx.beginPath(); ctx.roundRect(box.x + 4, box.y + 4, fillWidth, Math.max(1, s.height - 8), Math.max(2, radius - 4));
    ctx.fillStyle = gradient; ctx.shadowColor = accent; ctx.shadowBlur = 9; ctx.fill();
  }
  ctx.restore();
  text(ctx, Number(current || 0).toLocaleString('id-ID') + ' / ' + Number(required || 0).toLocaleString('id-ID') + ' XP  •  ' + (ratio * 100).toFixed(1) + '%',
    box.x + s.width / 2, box.y + s.height / 2, { size: Math.min(22, s.height * .42), align: 'center', maxWidth: s.width - 28 });
}
function card(ctx, box, title, lines, accent = '#79DDF2') {
  if (!box) return;
  const s = boxSize(box);
  text(ctx, title, box.x + 24, box.y + 28, { size: 20, color: accent, maxWidth: s.width - 45, weight: '700', family: '"Inter Bold"' });
  const gap = Math.min(32, (s.height - 54) / Math.max(1, lines.length));
  lines.forEach((line, index) => text(ctx, line, box.x + 24, box.y + 63 + index * gap, { size: 19, maxWidth: s.width - 48, family: 'Inter' }));
}

async function drawType1Or3(ctx, p, coords, avatarImage, rankImage) {
  const r = coords.regions;
  avatar(ctx, avatarImage, r.avatar);
  badge(ctx, rankImage, r.rank_emblem);
  text(ctx, 'OCARLIZ BOT', 1280, 162, { size: 42, align: 'center', maxWidth: 1100, weight: '700', family: '"Inter Bold"' });
  text(ctx, 'by Arifi Razzaq', 1280, 216, { size: 22, align: 'center', color: '#C3D5ED', maxWidth: 900, family: 'Inter' });
  text(ctx, p.name, 790, 378, { size: 44, maxWidth: 980, weight: '700', family: '"Inter Bold"' });
  text(ctx, p.jid, 790, 430, { size: 22, color: '#BFD0E7', maxWidth: 980, family: 'Inter' });
  text(ctx, 'RANK ' + p.rank + '  •  LEVEL ' + p.level, 785, 530, { size: 30, color: '#FFD58B', maxWidth: 1000, weight: '700' });
  text(ctx, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'), 785, 580, { size: 24, maxWidth: 1000 });
  xpBar(ctx, r.xp_progress, p.currentXp, p.requiredXp);
  card(ctx, r.resources.energy.card, 'ENERGY', [Number(p.energy).toFixed(2) + '%']);
  card(ctx, r.resources.coins.card, 'COINS', [Number(p.coins).toLocaleString('id-ID')]);
  card(ctx, r.resources.points.card, 'POINTS', [Number(p.points).toLocaleString('id-ID')]);
  card(ctx, r.activity.card, 'ACTIVITY', ['Commands ' + p.commandHits, 'Messages ' + p.messages]);
  card(ctx, r.ai_relationship.card, 'AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, 'Mood ' + p.mood]);
  card(ctx, r.premium_membership.card, 'PREMIUM MEMBERSHIP', ['Status ' + p.premiumStatus, 'Remaining ' + p.premiumRemaining, 'Expires ' + p.premiumExpiry]);
  card(ctx, r.account_safety.card, 'ACCOUNT SAFETY', ['Warnings ' + p.warnings + ' / ' + p.warningLimit]);
  text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY', 1280, 1326, { size: 22, align: 'center', maxWidth: 1100 });
}

function drawType2(ctx, p, avatarImage, rankImage) {
  avatar(ctx, avatarImage, { x: 72, y: 378, width: 540, height: 540 });
  badge(ctx, rankImage, { x: 696, y: 480, width: 208, height: 125 });
  text(ctx, p.name, 840, 382, { size: 46, maxWidth: 1350, weight: '700', family: '"Inter Bold"' });
  text(ctx, p.jid, 840, 426, { size: 23, maxWidth: 1350, color: '#C0D0E8', family: 'Inter' });
  text(ctx, 'RANK ' + p.rank, 950, 544, { size: 31, color: '#FFD58B', maxWidth: 500 });
  text(ctx, 'LEVEL ' + p.level, 1540, 544, { size: 30, align: 'center', maxWidth: 350 });
  text(ctx, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'), 2028, 544, { size: 26, align: 'center', maxWidth: 380 });
  xpBar(ctx, { x: 690, y: 600, width: 1670, height: 40 }, p.currentXp, p.requiredXp, '#6CCEFF');
  const values = [
    ['ENERGY', Number(p.energy).toFixed(2) + '%'],
    ['COINS', Number(p.coins).toLocaleString('id-ID')],
    ['POINTS', Number(p.points).toLocaleString('id-ID')],
    ['COMMANDS', p.commandHits],
    ['MESSAGES', p.messages]
  ];
  const boxes = [
    { x: 640, y: 728, width: 328, height: 136 }, { x: 976, y: 728, width: 344, height: 136 },
    { x: 1328, y: 728, width: 336, height: 136 }, { x: 1672, y: 728, width: 352, height: 136 },
    { x: 2032, y: 728, width: 424, height: 136 }
  ];
  values.forEach((item, i) => card(ctx, boxes[i], item[0], [String(item[1])]));
  card(ctx, {x:544,y:864,width:328,height:168}, 'AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, p.mood]);
  card(ctx, {x:880,y:864,width:328,height:168}, 'PREMIUM', [p.premiumStatus, p.premiumRemaining, p.premiumExpiry]);
  card(ctx, {x:1216,y:864,width:328,height:168}, 'ACCOUNT SAFETY', ['Warnings ' + p.warnings + '/' + p.warningLimit]);
  card(ctx, {x:1552,y:864,width:904,height:168}, 'PLAYER IDENTITY', [p.name, p.jid]);
  text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY', 1280, 1270, { size: 22, align: 'center', maxWidth: 1100 });
}

function drawSlot(ctx, slot, value, options = {}) {
  if (!slot) return;
  const align = slot.align || 'left';
  const x = align === 'center' ? slot.x + slot.w / 2 : align === 'right' ? slot.x + slot.w - 12 : slot.x + 12;
  text(ctx, value, x, slot.y + slot.h / 2, {
    size: slot.size || 24, align, maxWidth: slot.w - 24,
    color: options.color, weight: options.weight, family: options.family
  });
}
function drawType4Or5(ctx, p, coords, avatarImage, rankImage) {
  const r = coords.regions || {}, s = coords.textSlots || {};
  avatar(ctx, avatarImage, r.avatar);
  badge(ctx, rankImage, r.rankBadge);
  drawSlot(ctx, s.botTitle, 'OCARLIZ BOT', { family: '"Inter Bold"', weight: '700' });
  drawSlot(ctx, s.creatorCredit, 'by Arifi Razzaq', { family: 'Inter', color: '#C7D8EE' });
  drawSlot(ctx, s.memberName, p.name, { family: '"Inter Bold"', weight: '700' });
  drawSlot(ctx, s.phoneJid, p.jid, { family: 'Inter', color: '#C5D7ED' });
  drawSlot(ctx, s.rank, 'RANK ' + p.rank, { color: '#FFD58B' });
  drawSlot(ctx, s.level, 'LEVEL ' + p.level);
  drawSlot(ctx, s.totalXp, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'));
  if (r.identity) text(ctx, p.name + '  •  ' + p.jid, r.identity.x + 24, r.identity.y + 52, { size: 31, maxWidth: r.identity.width - 48 });
  if (r.identityLeft) text(ctx, p.name + '  •  ' + p.jid, r.identityLeft.x + 24, r.identityLeft.y + 70, { size: 27, maxWidth: r.identityLeft.w - 48 });
  if (r.identityRight) text(ctx, 'RANK ' + p.rank + '  •  LEVEL ' + p.level, r.identityRight.x + 20, r.identityRight.y + 65, { size: 25, color: '#FFD58B', maxWidth: r.identityRight.w - 40 });
  if (r.progression) text(ctx, 'LEVEL ' + p.level + '  •  XP ' + p.currentXp + '/' + p.requiredXp, r.progression.x + r.progression.w / 2, r.progression.y + r.progression.h / 2 - 15, { size: 27, align: 'center', maxWidth: r.progression.w - 50 });
  xpBar(ctx, r.xpTrack, p.currentXp, p.requiredXp);
  card(ctx, r.resources, 'RESOURCES', ['Energy ' + Number(p.energy).toFixed(2) + '%', 'Coins ' + p.coins, 'Points ' + p.points]);
  card(ctx, r.activity, 'ACTIVITY', ['Commands ' + p.commandHits, 'Messages ' + p.messages]);
  card(ctx, r.aiRelationship, 'AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, 'Mood ' + p.mood]);
  card(ctx, r.premium, 'PREMIUM MEMBERSHIP', ['Status ' + p.premiumStatus, 'Remaining ' + p.premiumRemaining, 'Expires ' + p.premiumExpiry]);
  card(ctx, r.accountSafety, 'ACCOUNT SAFETY', ['Warnings ' + p.warnings + '/' + p.warningLimit]);
  if (r.community) card(ctx, r.community, 'PLAYER COMMUNITY', ['Messages ' + p.messages, 'Commands ' + p.commandHits]);
  drawSlot(ctx, s.footer, 'OCARLIZ BOT  •  PLAYER IDENTITY', { size: 18, color: '#C5D7ED' });
}

async function createOverlay(profile, type, coords) {
  registerFonts();
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  let avatarImage = profile.avatarPath ? await loadImage(profile.avatarPath).catch(() => null) : null;
  if (!avatarImage && profile.avatarUrl) {
    try {
      const response = await fetch(profile.avatarUrl, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
      const declared = Number(response.headers.get('content-length') || 0);
      if (response.ok && (!declared || declared <= 5 * 1024 * 1024)) {
        const data = Buffer.from(await response.arrayBuffer());
        if (data.length > 0 && data.length <= 5 * 1024 * 1024) avatarImage = await loadImage(data);
      }
    } catch {}
  }
  const rankPath = path.join(ROOT, 'rank-badges', String(profile.rank || 'BRONZE').toLowerCase() + '.png');
  const rankImage = type === 2 ? null : (existsSync(rankPath) ? await loadImage(rankPath) : null);
  if (type === 1 || type === 3) await drawType1Or3(ctx, profile, coords, avatarImage, rankImage);
  else if (type === 2) drawType2(ctx, profile, avatarImage, null);
  else drawType4Or5(ctx, profile, coords, avatarImage, rankImage);
  return canvas.toBuffer('image/png');
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const errors = [];
    child.stderr.on('data', part => errors.push(part));
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(Buffer.concat(errors).toString('utf8') || 'ffmpeg exited ' + code)));
  });
}
async function composeAnimated(background, overlay, type, profile) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-profile-'));
  try {
    const overlayPath = path.join(temp, 'overlay.png');
    const outputPath = path.join(temp, 'profile.mp4');
    await fs.writeFile(overlayPath, overlay);
    const args = ['-hide_banner', '-loglevel', 'error'];
    if (type === 2) {
      const rankGif = path.join(ROOT, 'rank-badges-type2-gif', String(profile.rank || 'BRONZE').toLowerCase() + '.gif');
      args.push('-loop', '1', '-framerate', '25', '-i', background);
      if (existsSync(rankGif)) args.push('-stream_loop', '-1', '-i', rankGif);
      args.push('-loop', '1', '-framerate', '25', '-i', overlayPath);
      if (existsSync(rankGif)) {
        args.push('-filter_complex', '[1:v]scale=208:125:force_original_aspect_ratio=decrease[badge];[0:v][badge]overlay=696+(208-overlay_w)/2:480+(125-overlay_h)/2[base];[base][2:v]overlay=0:0:format=auto,format=yuv420p[v]');
      } else {
        args.push('-filter_complex', '[0:v][1:v]overlay=0:0:format=auto,format=yuv420p[v]');
      }
    } else {
      args.push('-stream_loop', '-1', '-i', background, '-loop', '1', '-framerate', '25', '-i', overlayPath);
      args.push('-filter_complex', '[0:v][1:v]overlay=0:0:format=auto,format=yuv420p[v]');
    }
    args.push('-map', '[v]', '-an', '-t', '3', '-r', '25', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', '-y', outputPath);
    await runFfmpeg(args);
    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

export async function listProfileSkins(type = null) {
  const selectedTypes = type == null ? [1, 2, 3, 4, 5] : [Number(type)];
  const output = [];
  for (const currentType of selectedTypes) {
    const config = configFor(currentType);
    const dir = path.join(ROOT, config.folder);
    if (!existsSync(dir)) continue;
    const names = (await fs.readdir(dir)).filter(name => name.startsWith(config.prefix) && name.endsWith(config.ext)).sort();
    names.forEach((file, index) => output.push({
      type: currentType, number: index + 1,
      id: file.slice(config.prefix.length, -config.ext.length),
      file, animated: config.ext === '.gif', path: path.join(dir, file)
    }));
  }
  return output;
}
export async function resolveProfileSkin(type, selection = 1) {
  const skins = await listProfileSkins(type);
  if (!skins.length) throw new Error('Aset Profile Type ' + type + ' belum terpasang. Jalankan npm run profile:assets:install terlebih dahulu.');
  const value = String(selection || '1').trim().toLowerCase();
  const found = /^\d+$/.test(value) ? skins[Number(value) - 1] : skins.find(item => item.id.toLowerCase() === value);
  if (!found) throw new Error('Skin tidak ditemukan. Gunakan .profile skin list ' + type + '.');
  return found;
}
export async function renderProfileCard(profile) {
  const type = Number(profile.type || 1);
  const config = configFor(type);
  const skin = await resolveProfileSkin(type, profile.skinSelection || profile.skinId || 1);
  const coordsFile = path.join(ROOT, config.coords);
  const coords = existsSync(coordsFile) ? JSON.parse(await fs.readFile(coordsFile, 'utf8')) : { regions: {} };
  const overlay = await createOverlay(profile, type, coords);
  if (type === 1) {
    const canvas = createCanvas(WIDTH, HEIGHT), ctx = canvas.getContext('2d');
    ctx.drawImage(await loadImage(skin.path), 0, 0, WIDTH, HEIGHT);
    ctx.drawImage(await loadImage(overlay), 0, 0);
    return { kind: 'image', buffer: canvas.toBuffer('image/png'), skin };
  }
  try {
    const buffer = await composeAnimated(skin.path, overlay, type, profile);
    return { kind: 'video', buffer, mimeType: 'video/mp4', skin };
  } catch (error) {
    const poster = skin.path.replace(/\.gif$/i, '_poster.png');
    if (type === 2 || existsSync(poster)) {
      const canvas = createCanvas(WIDTH, HEIGHT), ctx = canvas.getContext('2d');
      ctx.drawImage(await loadImage(type === 2 ? skin.path : poster), 0, 0, WIDTH, HEIGHT);
      ctx.drawImage(await loadImage(overlay), 0, 0);
      if (type === 2) {
        const badgePath = path.join(ROOT, 'rank-badges', String(profile.rank || 'BRONZE').toLowerCase() + '.png');
        if (existsSync(badgePath)) {
          const badgeImage = await loadImage(badgePath);
          const scale = Math.min(192 / badgeImage.width, 110 / badgeImage.height);
          const badgeWidth = badgeImage.width * scale, badgeHeight = badgeImage.height * scale;
          ctx.drawImage(badgeImage, 704 + (192 - badgeWidth) / 2, 487 + (110 - badgeHeight) / 2, badgeWidth, badgeHeight);
        }
      }
      return { kind: 'image', buffer: canvas.toBuffer('image/png'), skin, warning: 'FFmpeg unavailable; static fallback used.' };
    }
    throw new Error('FFmpeg diperlukan untuk skin GIF Type ' + type + '. ' + error.message);
  }
}
