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
const CONTEXT_FONT = new WeakMap();
const PROFILE_FONTS = Object.freeze({
  inter: { label: 'Inter', regular: 'Inter', semibold: 'Inter SemiBold', bold: 'Inter Bold' },
  lato: { label: 'Lato', regular: 'Lato', semibold: 'Lato', bold: 'Lato Bold' },
  dejavu: { label: 'DejaVu Sans', regular: 'DejaVu Sans', semibold: 'DejaVu Sans', bold: 'DejaVu Sans' }
});

export function normalizeProfileFont(value = 'inter') {
  const key = String(value || 'inter').trim().toLowerCase().replace(/[\s_-]+/g, '');
  const aliases = { inter: 'inter', lato: 'lato', dejavusans: 'dejavu', dejavu: 'dejavu' };
  const resolved = aliases[key];
  if (!resolved || !PROFILE_FONTS[resolved]) {
    throw new RangeError('Font tidak dikenal. Pilihan: ' + Object.keys(PROFILE_FONTS).join(', ') + '.');
  }
  return resolved;
}

export function listProfileFonts() {
  return Object.entries(PROFILE_FONTS).map(([id, item]) => ({ id, label: item.label }));
}

function fontFamilyFor(value = 'inter', weight = '600') {
  const item = PROFILE_FONTS[normalizeProfileFont(value)];
  if (String(weight) === '700' || String(weight).toLowerCase() === 'bold') return item.bold;
  if (String(weight) === '400' || String(weight).toLowerCase() === 'normal') return item.regular;
  return item.semibold;
}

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
    ['Lato-Bold.ttf', 'Lato Bold'],
    ['DejaVuSans.ttf', 'DejaVu Sans']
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
  const fontKey = options.fontKey || CONTEXT_FONT.get(ctx) || 'inter';
  ctx.save();
  ctx.font = (options.weight || '600') + ' ' + size + 'px ' + (options.family || fontFamilyFor(fontKey, options.weight));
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
function avatar(ctx, image, box, profile = {}) {
  if (!box) return;
  const s = boxSize(box);
  const radius = Math.max(8, Math.min(s.width, s.height) / 2 - 8);
  const cx = box.x + s.width / 2, cy = box.y + s.height / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();
  if (image) {
    const scale = Math.max(s.width / image.width, s.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, cx - w / 2, cy - h / 2, w, h);
  } else {
    const gradient = ctx.createRadialGradient(cx - radius * .25, cy - radius * .35, 4, cx, cy, radius);
    gradient.addColorStop(0, '#315d83');
    gradient.addColorStop(.58, '#142b49');
    gradient.addColorStop(1, '#071426');
    ctx.fillStyle = gradient;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = 'rgba(111, 221, 255, .22)';
    ctx.beginPath(); ctx.arc(cx, cy, radius * .78, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(226, 246, 255, .94)';
    ctx.beginPath(); ctx.arc(cx, cy - radius * .20, radius * .22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + radius * .45, radius * .48, radius * .34, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + radius * .48, cy + radius);
    ctx.lineTo(cx - radius * .48, cy + radius);
    ctx.closePath();
    ctx.fill();
    const initials = String(profile.name || 'O').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
    text(ctx, initials || 'O', cx, cy + radius * .78, {
      size: Math.max(24, Math.round(radius * .16)), align: 'center', maxWidth: radius * 1.2,
      color: '#ffffff', weight: '700'
    });
  }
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
function card(ctx, box, title, lines, accent = '#79DDF2', options = {}) {
  if (!box) return;
  const safe = Boolean(options.safe);
  const s = boxSize(box);
  const x = box.x + (safe ? 0 : 24);
  const width = Math.max(40, s.width - (safe ? 4 : 45));
  const titleY = box.y + (safe ? 15 : 28);
  const firstLineY = box.y + (safe ? 49 : 63);
  const titleSize = options.titleSize || 20;
  const lineSize = options.lineSize || 19;
  text(ctx, title, x, titleY, { size: titleSize, color: accent, maxWidth: width, weight: '700' });
  const lineGap = Math.min(options.lineGap || 30, (s.height - (safe ? 48 : 54)) / Math.max(1, lines.length));
  lines.forEach((line, index) => text(ctx, line, x, firstLineY + index * lineGap, {
    size: lineSize, maxWidth: width, weight: '400', color: options.color || '#F3F7FF'
  }));
}

function middle(slot) {
  return slot ? { x: slot.x + (slot.width || slot.w || 0) / 2, y: slot.y + (slot.height || slot.h || 0) / 2 } : null;
}

function fitBox(slot) {
  if (!slot) return null;
  return { x: slot.x, y: slot.y, width: slot.width || slot.w, height: slot.height || slot.h };
}

async function drawType1Or3(ctx, p, coords, avatarImage, rankImage) {
  const r = coords.regions || {};
  avatar(ctx, avatarImage, r.avatar, p);
  badge(ctx, rankImage, r.rank_emblem);

  const header = r.header?.text_box || r.header;
  if (header) {
    text(ctx, 'OCARLIZ BOT', header.x + header.width / 2, header.y + header.height * .34, {
      size: 42, align: 'center', maxWidth: header.width, weight: '700'
    });
    text(ctx, 'by Arifi Razzaq', header.x + header.width / 2, header.y + header.height * .76, {
      size: 22, align: 'center', color: '#C3D5ED', maxWidth: header.width, weight: '400'
    });
  }
  const nameSlot = r.identity?.fields?.member_name;
  const jidSlot = r.identity?.fields?.phone_jid;
  if (nameSlot) text(ctx, p.name, nameSlot.x, nameSlot.y + nameSlot.height / 2, {
    size: 44, maxWidth: nameSlot.width, weight: '700'
  });
  if (jidSlot) text(ctx, p.jid, jidSlot.x, jidSlot.y + jidSlot.height / 2, {
    size: 22, color: '#BFD0E7', maxWidth: jidSlot.width, weight: '400'
  });
  const rankSlot = r.progression?.fields?.rank_level;
  const xpSlot = r.progression?.fields?.xp_summary;
  if (rankSlot) text(ctx, 'RANK ' + p.rank + '  •  LEVEL ' + p.level,
    rankSlot.x, rankSlot.y + rankSlot.height / 2, { size: 30, color: '#FFD58B', maxWidth: rankSlot.width, weight: '700' });
  if (xpSlot) text(ctx, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'),
    xpSlot.x, xpSlot.y + xpSlot.height / 2, { size: 24, maxWidth: xpSlot.width, weight: '600' });

  xpBar(ctx, r.xp_progress, p.currentXp, p.requiredXp);
  const drawRegion = (region, title, lines, accent) => {
    if (!region) return;
    card(ctx, region.text || region.card, title, lines, accent, { safe: true, titleSize: 20, lineSize: 18, lineGap: 25 });
  };
  drawRegion(r.resources?.energy, 'ENERGY', [Number(p.energy).toFixed(2) + '%']);
  drawRegion(r.resources?.coins, 'COINS', [Number(p.coins).toLocaleString('id-ID')]);
  drawRegion(r.resources?.points, 'POINTS', [Number(p.points).toLocaleString('id-ID')]);
  drawRegion(r.activity, 'ACTIVITY', ['Commands ' + p.commandHits, 'Messages ' + p.messages]);
  drawRegion(r.ai_relationship, 'AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, 'Mood ' + p.mood]);
  drawRegion(r.premium_membership, 'PREMIUM MEMBERSHIP', ['Status ' + p.premiumStatus, 'Remaining ' + p.premiumRemaining, 'Expires ' + p.premiumExpiry]);
  drawRegion(r.account_safety, 'ACCOUNT SAFETY', ['Warnings ' + p.warnings + ' / ' + p.warningLimit]);
  if (r.footer) text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY',
    r.footer.x + r.footer.width / 2, r.footer.y + r.footer.height / 2,
    { size: 22, align: 'center', maxWidth: r.footer.width, weight: '600' });
}



function drawType2(ctx, p, coords, avatarImage) {
  const r = coords.regions || {};
  const safe = coords.text_safe_areas || {};
  const circle = r.avatar_circle;
  const avatarBox = circle
    ? { x: circle.center.x - circle.radius, y: circle.center.y - circle.radius, width: circle.radius * 2, height: circle.radius * 2 }
    : { x: 72, y: 378, width: 540, height: 540 };
  avatar(ctx, avatarImage, avatarBox, p);

  const identity = safe.identity_bar || r.identity_bar;
  if (identity) {
    const width = identity.width || identity.w;
    const height = identity.height || identity.h;
    text(ctx, p.name, identity.x + 10, identity.y + height * .34, {
      size: 46, maxWidth: width - 24, weight: '700'
    });
    text(ctx, p.jid, identity.x + 12, identity.y + height * .76, {
      size: 22, maxWidth: width - 30, color: '#C0D0E8', weight: '400'
    });
  }

  const emblem = r.rank_emblem_slot;
  const rankTextX = emblem ? emblem.x + emblem.width + 36 : 940;
  text(ctx, 'RANK ' + p.rank, rankTextX, 544, { size: 31, color: '#FFD58B', maxWidth: 360, weight: '700' });
  const levelSlot = r.rank_metric_slot || { x: 1360, y: 488, width: 368, height: 112 };
  const xpSlot = r.rank_tier_slot || { x: 1840, y: 488, width: 416, height: 112 };
  text(ctx, 'LEVEL ' + p.level, levelSlot.x + 82, levelSlot.y + levelSlot.height / 2, {
    size: 30, align: 'left', maxWidth: levelSlot.width - 90, weight: '700'
  });
  text(ctx, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'), xpSlot.x + 82, xpSlot.y + xpSlot.height / 2, {
    size: 26, align: 'left', maxWidth: xpSlot.width - 90, weight: '600'
  });

  const xpTrack = r.xp_progress_bar;
  if (xpTrack) xpBar(ctx, xpTrack, p.currentXp, p.requiredXp, '#6CCEFF');

  const values = [
    ['ENERGY', Number(p.energy).toFixed(2) + '%'],
    ['COINS', Number(p.coins).toLocaleString('id-ID')],
    ['POINTS', Number(p.points).toLocaleString('id-ID')],
    ['COMMANDS', p.commandHits],
    ['MESSAGES', p.messages]
  ];
  const statBoxes = safe.stat_cards || [];
  values.forEach((item, index) => {
    const slot = statBoxes[index] || r.stat_cards?.[index];
    if (slot) card(ctx, slot, item[0], [String(item[1])], '#79DDF2', {
      safe: true, titleSize: 19, lineSize: 19, lineGap: 24
    });
  });

  const secondary = safe.secondary_cards || [];
  const details = [
    ['AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, p.mood]],
    ['PREMIUM', [p.premiumStatus, p.premiumRemaining, p.premiumExpiry]],
    ['ACCOUNT SAFETY', ['Warnings ' + p.warnings + '/' + p.warningLimit]],
    ['PLAYER IDENTITY', [p.name, p.jid]]
  ];
  details.forEach((entry, index) => {
    const slot = secondary[index] || r.secondary_cards?.[index];
    if (slot) card(ctx, slot, entry[0], entry[1], '#79DDF2', {
      safe: true, titleSize: 19, lineSize: 17, lineGap: 24
    });
  });

  const footer = safe.footer_plate || r.footer_plate;
  if (footer) {
    const width = footer.width || footer.w;
    const height = footer.height || footer.h;
    text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY',
      footer.x + width / 2, footer.y + height / 2,
      { size: 22, align: 'center', maxWidth: width - 48, weight: '600' });
  }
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
  avatar(ctx, avatarImage, r.avatar, p);
  badge(ctx, rankImage, r.rankBadge);
  drawSlot(ctx, s.botTitle, 'OCARLIZ BOT', { weight: '700' });
  drawSlot(ctx, s.creatorCredit, 'by Arifi Razzaq', { color: '#C7D8EE', weight: '400' });

  if (r.identityLeft) {
    text(ctx, p.name, r.identityLeft.x + 48, r.identityLeft.y + 62, {
      size: 30, maxWidth: r.identityLeft.w - 96, weight: '700'
    });
    text(ctx, p.jid, r.identityLeft.x + 48, r.identityLeft.y + 122, {
      size: 21, maxWidth: r.identityLeft.w - 96, color: '#C5D7ED', weight: '400'
    });
  } else {
    drawSlot(ctx, s.memberName, p.name, { weight: '700' });
    drawSlot(ctx, s.phoneJid, p.jid, { color: '#C5D7ED', weight: '400' });
  }

  if (!r.identityRight) drawSlot(ctx, s.rank, 'RANK ' + p.rank, { color: '#FFD58B', weight: '700' });
  drawSlot(ctx, s.level, 'LEVEL ' + p.level);
  drawSlot(ctx, s.totalXp, 'TOTAL XP ' + Number(p.totalXp).toLocaleString('id-ID'));
  if (r.identity) text(ctx, p.name + '  •  ' + p.jid, r.identity.x + 48, r.identity.y + 52, {
    size: 31, maxWidth: r.identity.width - 96
  });
  if (r.identityRight) text(ctx, 'RANK ' + p.rank + '  •  LEVEL ' + p.level,
    r.identityRight.x + 48, r.identityRight.y + r.identityRight.h - 28, {
      size: 24, color: '#FFD58B', maxWidth: r.identityRight.w - 96, weight: '700'
    });
  if (r.progression) text(ctx, 'LEVEL ' + p.level + '  •  XP ' + p.currentXp + '/' + p.requiredXp,
    r.progression.x + r.progression.w / 2, r.progression.y + r.progression.h / 2 - 15, {
      size: 27, align: 'center', maxWidth: r.progression.w - 80
    });

  xpBar(ctx, r.xpTrack, p.currentXp, p.requiredXp);
  const safeCard = (slot, title, lines) => {
    if (slot) card(ctx, slot, title, lines, '#79DDF2', { safe: true, titleSize: 19, lineSize: 17, lineGap: 24 });
  };
  safeCard(s.resources || r.resources, 'RESOURCES', ['Energy ' + Number(p.energy).toFixed(2) + '%', 'Coins ' + p.coins, 'Points ' + p.points]);
  safeCard(s.activity || r.activity, 'ACTIVITY', ['Commands ' + p.commandHits, 'Messages ' + p.messages]);
  safeCard(s.aiRelationship || r.aiRelationship, 'AI RELATIONSHIP', ['Closeness ' + p.closeness, 'Level ' + p.relationship, 'Mood ' + p.mood]);
  safeCard(s.premium || r.premium, 'PREMIUM MEMBERSHIP', ['Status ' + p.premiumStatus, 'Remaining ' + p.premiumRemaining, 'Expires ' + p.premiumExpiry]);
  safeCard(s.accountSafety || r.accountSafety, 'ACCOUNT SAFETY', ['Warnings ' + p.warnings + '/' + p.warningLimit]);
  if (r.community) safeCard(s.community || r.community, 'PLAYER COMMUNITY', ['Messages ' + p.messages, 'Commands ' + p.commandHits]);
  drawSlot(ctx, s.footer, 'OCARLIZ BOT  •  PLAYER IDENTITY', { size: 18, color: '#C5D7ED' });
}



async function createOverlay(profile, type, coords) {
  registerFonts();
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  CONTEXT_FONT.set(ctx, normalizeProfileFont(profile.fontFamily || 'inter'));
  let avatarImage = profile.avatarPath ? await loadImage(profile.avatarPath).catch(() => null) : null;
  if (!avatarImage && profile.avatarUrl) {
    try {
      const response = await fetch(profile.avatarUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; OcarlizBot/1.0)',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        },
        signal: AbortSignal.timeout(10000),
        redirect: 'follow'
      });
      const declared = Number(response.headers.get('content-length') || 0);
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (response.ok && contentType.startsWith('image/') && (!declared || declared <= 5 * 1024 * 1024)) {
        const data = Buffer.from(await response.arrayBuffer());
        if (data.length > 0 && data.length <= 5 * 1024 * 1024) avatarImage = await loadImage(data);
      }
    } catch {}
  }
  const rankPath = path.join(ROOT, 'rank-badges', String(profile.rank || 'BRONZE').toLowerCase() + '.png');
  const rankImage = type === 2 ? null : (existsSync(rankPath) ? await loadImage(rankPath) : null);
  if (type === 1 || type === 3) await drawType1Or3(ctx, profile, coords, avatarImage, rankImage);
  else if (type === 2) drawType2(ctx, profile, coords, avatarImage);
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

async function loadSkinPreview(item) {
  if (!item?.path || !existsSync(item.path)) return null;
  try { return await loadImage(item.path); }
  catch {
    if (!String(item.path).toLowerCase().endsWith('.gif')) return null;
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-loadout-preview-'));
    try {
      const output = path.join(temp, 'preview.png');
      await runFfmpeg(['-hide_banner', '-loglevel', 'error', '-i', item.path, '-frames:v', '1', '-y', output]);
      return await loadImage(output);
    } catch { return null; }
    finally { await fs.rm(temp, { recursive: true, force: true }); }
  }
}

function drawCover(ctx, image, x, y, width, height, radius = 24) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.clip();
  if (image) {
    const scale = Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * scale, drawHeight = image.height * scale;
    ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  } else {
    const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
    gradient.addColorStop(0, '#12395a'); gradient.addColorStop(1, '#171b3d');
    ctx.fillStyle = gradient; ctx.fillRect(x, y, width, height);
  }
  const shade = ctx.createLinearGradient(x, y + height * .55, x, y + height);
  shade.addColorStop(0, 'rgba(2,8,20,0)'); shade.addColorStop(1, 'rgba(2,8,20,.86)');
  ctx.fillStyle = shade; ctx.fillRect(x, y, width, height);
  ctx.restore();
}

export async function renderLoadoutCard({ user = {}, items = [], active = null, filterType = null } = {}) {
  registerFonts();
  const selected = active || items[0] || null;
  const visible = items.slice(0, 4);
  const width = 1600, height = 900;
  const canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
  const fontKey = normalizeProfileFont(user.profileFont || 'inter');
  CONTEXT_FONT.set(ctx, fontKey);
  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#061427'); background.addColorStop(.55, '#0b2340'); background.addColorStop(1, '#151331');
  ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(105,190,255,.075)'; ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
  for (let y = 0; y <= height; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }

  const preview = await loadSkinPreview(selected);
  drawCover(ctx, preview, 54, 92, 860, 748, 28);
  ctx.strokeStyle = 'rgba(102,214,255,.72)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(54, 92, 860, 748, 28); ctx.stroke();

  text(ctx, 'OCARLIZ BOT  /  PLAYER LOADOUT', 980, 112, { size: 20, color: '#72dcff', weight: '700', maxWidth: 560 });
  text(ctx, selected?.name || 'No skin selected', 980, 200, { size: 48, color: '#ffffff', weight: '700', maxWidth: 560 });
  text(ctx, selected?.sku || '—', 980, 258, { size: 25, color: '#c4d9ed', weight: '600', maxWidth: 560 });
  const details = [
    ['TYPE', selected ? 'TYPE ' + selected.type : '—'],
    ['TIER', selected?.tier || '—'],
    ['FORMAT', selected?.animated ? 'ANIMATED GIF' : 'PNG IMAGE'],
    ['STATUS', selected ? 'EQUIPPED / OWNED' : 'EMPTY INVENTORY'],
    ['COLLECTION', String(items.length) + ' SKINS']
  ];
  details.forEach((entry, index) => {
    const y = 350 + index * 66;
    text(ctx, entry[0], 982, y, { size: 15, color: '#75b6d9', weight: '700', maxWidth: 150 });
    text(ctx, entry[1], 1160, y, { size: 22, color: '#f1f7ff', weight: '600', maxWidth: 360 });
  });

  text(ctx, filterType ? 'TYPE ' + filterType + ' COLLECTION' : 'YOUR OWNED SKINS', 980, 728, {
    size: 16, color: '#83dfff', weight: '700', maxWidth: 560
  });
  visible.forEach((item, index) => {
    const x = 980 + index * 138;
    const image = item.sku === selected?.sku ? preview : await loadSkinPreview(item);
    drawCover(ctx, image, x, 756, 118, 88, 12);
    ctx.strokeStyle = item.sku === selected?.sku ? '#75e0ff' : 'rgba(150,190,220,.38)';
    ctx.lineWidth = item.sku === selected?.sku ? 3 : 1;
    ctx.beginPath(); ctx.roundRect(x, 756, 118, 88, 12); ctx.stroke();
  });

  text(ctx, String(selected?.name || 'PROFILE COSMETICS').toUpperCase(), 86, 770, {
    size: 24, color: '#ffffff', weight: '700', maxWidth: 780
  });
  text(ctx, 'Pilih skin melalui tombol daftar di bawah pesan.', 980, 872, {
    size: 15, color: '#9fbad2', weight: '400', maxWidth: 560
  });
  return canvas.toBuffer('image/png');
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
