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
  ctx.shadowBlur = Math.max(0, Number(options.shadowBlur ?? 1.25));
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
    // Keep the generated fallback as a clean silhouette. Drawing initials at
    // the lower edge overlaps the shoulders and produced a stray "0" glyph.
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
  // Supplied artwork already contains decorative icons at the left edge of
  // each capsule. Keep all dynamic text in the clear text lane to their right.
  const x = box.x + (safe ? 54 : 24);
  const width = Math.max(40, s.width - (safe ? 60 : 45));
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
  if (rankSlot) text(ctx, p.rank + '  •  ' + p.level,
    rankSlot.x + 42, rankSlot.y + rankSlot.height / 2, { size: 30, color: '#FFD58B', maxWidth: rankSlot.width - 50, weight: '700' });
  if (xpSlot) text(ctx, Number(p.totalXp).toLocaleString('id-ID') + ' XP',
    xpSlot.x + 42, xpSlot.y + xpSlot.height / 2, { size: 26, maxWidth: xpSlot.width - 50, weight: '600' });

  xpBar(ctx, r.xp_progress, p.currentXp, p.requiredXp);
  const drawRegion = (region, title, lines, accent) => {
    if (!region) return;
    card(ctx, region.text || region.card, title, lines, accent, { safe: true, titleSize: 20, lineSize: 18, lineGap: 25 });
  };
  drawRegion(r.resources?.energy, 'ENERGY', [Number(p.energy).toFixed(2) + '%']);
  drawRegion(r.resources?.coins, 'COINS', [Number(p.coins).toLocaleString('id-ID')]);
  drawRegion(r.resources?.points, 'POINTS', [Number(p.points).toLocaleString('id-ID')]);
  drawRegion(r.activity, 'ACTIVITY', [String(p.commandHits), String(p.messages)]);
  drawRegion(r.ai_relationship, 'AI RELATIONSHIP', [String(p.closeness), 'Level ' + p.relationship, p.mood]);
  drawRegion(r.premium_membership, 'PREMIUM MEMBERSHIP', [p.premiumStatus, p.premiumRemaining, p.premiumExpiry]);
  drawRegion(r.account_safety, 'ACCOUNT SAFETY', [p.warnings + ' / ' + p.warningLimit]);
  if (r.footer) text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY',
    r.footer.x + r.footer.width / 2, r.footer.y + r.footer.height / 2,
    { size: 22, align: 'center', maxWidth: r.footer.width, weight: '600' });
}



export function formatType2IdentityText(profile = {}) {
  const name = String(profile.name || 'Unknown').trim();
  const status = String(profile.premiumStatus || 'FREE').trim().toUpperCase();
  const contact = String(profile.jid || '').trim().replace(/@(s\\.whatsapp\\.net|lid)$/i, '');
  return [name, status, contact].filter(Boolean).join('  |  ');
}

export function getType2IdentityBarLayout(slot) {
  const x = Number(slot?.x) || 0;
  const y = Number(slot?.y) || 0;
  const width = Number(slot?.width || slot?.w) || 0;
  const height = Number(slot?.height || slot?.h) || 0;
  return {
    x: x + width / 2,
    y: y + height / 2,
    maxWidth: Math.max(0, width - 72),
    align: 'center'
  };
}

export function getType2MetricTextLayout(slot) {
  const x = Number(slot?.x) || 0;
  const y = Number(slot?.y) || 0;
  const width = Number(slot?.width || slot?.w) || 0;
  const height = Number(slot?.height || slot?.h) || 0;
  return {
    x: x + 132,
    labelY: y + height * 0.28,
    valueY: y + height * 0.67,
    maxWidth: Math.max(0, width - 142)
  };
}

export function getType2SummaryTextLayout(slot) {
  const x = Number(slot?.x) || 0;
  const y = Number(slot?.y) || 0;
  const width = Number(slot?.width || slot?.w) || 0;
  const height = Number(slot?.height || slot?.h) || 0;
  return {
    centerX: x + width / 2,
    titleY: y + height * 0.32,
    valueY: y + height * 0.70,
    maxWidth: Math.max(0, width - 54)
  };
}

export function getPlayerIdentityTextLayout(slot) {
  const x = Number(slot?.x) || 0;
  const y = Number(slot?.y) || 0;
  const width = Number(slot?.width || slot?.w) || 0;
  const height = Number(slot?.height || slot?.h) || 0;
  const inset = Math.min(28, width * 0.035);
  const usableX = x + inset;
  const usableWidth = Math.max(0, width - inset * 2);
  const weights = [0.40, 0.30, 0.30];
  let cursor = usableX;
  const lanes = weights.map((weight, index) => {
    const laneWidth = index === weights.length - 1
      ? usableX + usableWidth - cursor
      : usableWidth * weight;
    const lane = {
      x: cursor,
      width: laneWidth,
      labelY: y + height * 0.57,
      valueY: y + height * 0.78
    };
    cursor += laneWidth;
    return lane;
  });
  return {
    title: { x: x + width / 2, y: y + height * 0.19, width: usableWidth },
    lanes
  };
}

function drawType2(ctx, p, coords, avatarImage) {
  const r = coords.regions || {};
  const safe = coords.text_safe_areas || {};
  const circle = r.avatar_circle;
  const avatarBox = circle
    ? { x: circle.center.x - circle.radius, y: circle.center.y - circle.radius, width: circle.radius * 2, height: circle.radius * 2 }
    : { x: 72, y: 378, width: 540, height: 540 };
  avatar(ctx, avatarImage, avatarBox, p);

  const header = r.header_center;
  if (header) {
    text(ctx, 'OCARLIZ BOT', header.x + header.width / 2, header.y + header.height * .61, {
      size: 66, align: 'center', maxWidth: header.width - 120, weight: '700'
    });
    text(ctx, 'by Arifi Razzaq', header.x + header.width / 2, header.y + header.height * .79, {
      size: 30, align: 'center', maxWidth: header.width - 120, color: '#C3D5ED', weight: '400'
    });
  }

  const skinBadge = r.top_right_skin_badge;
  if (skinBadge) {
    const rawTier = String(p.skinTier || 'STARTER').toUpperCase();
    const tier = ({
      STARTER: 'COMMON', STANDARD: 'COMMON', PREMIUM: 'RARE',
      SPECIAL: 'EPIC', LEGENDARY: 'LEGENDARY', MYTHIC: 'MYTHIC',
      'MYTHIC · SINGULARITY': 'MYTHIC', 'ASCENDANT PROTOTYPE': 'LEGENDARY',
      'SINGULARITY PROTOTYPE': 'MYTHIC'
    })[rawTier] || rawTier;
    const tierColors = {
      COMMON: '#B8D9EA', RARE: '#68C8FF', EPIC: '#D58BFF',
      LEGENDARY: '#FFC76B', MYTHIC: '#FF78D4'
    };
    text(ctx, tier, skinBadge.x + skinBadge.width / 2, skinBadge.y + skinBadge.height / 2, {
      size: 43, align: 'center', maxWidth: skinBadge.width - 80,
      color: tierColors[tier] || '#D9E8FF', weight: '700'
    });
  }

  const identity = safe.identity_bar || r.identity_bar;
  if (identity) {
    const layout = getType2IdentityBarLayout(identity);
    text(ctx, formatType2IdentityText(p), layout.x, layout.y, {
      size: 44, align: layout.align, maxWidth: layout.maxWidth, weight: '700'
    });
  }

  const emblem = r.rank_emblem_slot;
  const rankTextX = emblem ? emblem.x + emblem.width + 104 : 1008;
  const rankSummary = r.rank_summary;
  const rankTextY = rankSummary
    ? rankSummary.y + rankSummary.height * 0.52
    : 544;
  text(ctx, p.rank, rankTextX, rankTextY, {
    size: 31, color: '#FFD58B', maxWidth: 330, weight: '700'
  });
  const levelSlot = r.rank_metric_slot || { x: 1360, y: 488, width: 368, height: 112 };
  const xpSlot = r.rank_tier_slot || { x: 1840, y: 488, width: 416, height: 112 };
  const levelLayout = getType2MetricTextLayout(levelSlot);
  const xpLayout = getType2MetricTextLayout(xpSlot);
  text(ctx, 'LEVEL', levelLayout.x, levelLayout.labelY, {
    size: 18, color: '#9BC9DC', maxWidth: levelLayout.maxWidth, weight: '600'
  });
  text(ctx, String(p.level), levelLayout.x, levelLayout.valueY, {
    size: 30, align: 'left', maxWidth: levelLayout.maxWidth, weight: '700'
  });
  text(ctx, 'XP', xpLayout.x, xpLayout.labelY, {
    size: 18, color: '#9BC9DC', maxWidth: xpLayout.maxWidth, weight: '600'
  });
  text(ctx, Number(p.totalXp).toLocaleString('id-ID') + ' XP', xpLayout.x, xpLayout.valueY, {
    size: 28, align: 'left', maxWidth: xpLayout.maxWidth, weight: '600'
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
    ['AI RELATIONSHIP', ['Lv. ' + p.relationship + '  |  ♥ ' + p.closeness]],
    ['PREMIUM', [String(p.premiumStatus || 'FREE')]],
    ['ACCOUNT SAFETY', [String(p.warnings || 0) + ' / ' + String(p.warningLimit || 5)]],
    ['PLAYER IDENTITY', [p.skinTier || 'STARTER', p.premiumRemaining || '—', p.premiumExpiry || '—']]
  ];
  details.forEach((entry, index) => {
    const slot = secondary[index] || r.secondary_cards?.[index];
    if (!slot) return;
    if (entry[0] !== 'PLAYER IDENTITY') {
      const layout = getType2SummaryTextLayout(slot);
      text(ctx, entry[0], layout.centerX, layout.titleY, {
        size: 19, color: '#79DDF2', maxWidth: layout.maxWidth,
        align: 'center', weight: '700'
      });
      text(ctx, entry[1][0], layout.centerX, layout.valueY, {
        size: 22, color: '#F3F7FF', maxWidth: layout.maxWidth,
        align: 'center', weight: '700'
      });
      return;
    }

    // The wide Player Identity plate has three visual lanes separated by
    // decorative dividers. Keep each value in its own lane instead of
    // stacking all three strings beneath the title.
    const layout = getPlayerIdentityTextLayout(slot);
    text(ctx, 'PLAYER IDENTITY / SKIN', layout.title.x, layout.title.y, {
      size: 19, color: '#79DDF2', maxWidth: layout.title.width,
      align: 'center', weight: '700'
    });
    const identityValues = [
      { label: 'SKIN TIER', value: p.skinTier || 'STARTER' },
      { label: 'PREMIUM TIME', value: p.premiumRemaining || '—' },
      { label: 'PREMIUM UNTIL', value: p.premiumExpiry || '—' }
    ];
    identityValues.forEach((item, lane) => {
      const area = layout.lanes[lane];
      text(ctx, item.label, area.x + area.width / 2, area.labelY, {
        size: 16, color: '#9BC9DC', maxWidth: area.width - 18,
        align: 'center', weight: '600'
      });
      text(ctx, item.value, area.x + area.width / 2, area.valueY, {
        size: 19, color: '#F3F7FF', maxWidth: area.width - 18,
        align: 'center', weight: '700'
      });
    });
  });

  const safety = safe.account_safety_bar || r.account_safety_bar;
  if (safety) {
    const safetyBox = fitBox(safety);
    const safetyValue = Number(p.warnings || 0) >= Number(p.warningLimit || 5)
      ? 'ACCOUNT LOCK RISK'
      : String(p.warnings || 0) + ' / ' + String(p.warningLimit || 5) + ' WARNINGS  •  ' + (Number(p.warnings || 0) >= 3 ? 'CAUTION' : 'SAFE');
    text(ctx, safetyValue, safetyBox.x + 58, safetyBox.y + safetyBox.height / 2, {
      size: 27, maxWidth: safetyBox.width - 90, weight: '700', color: Number(p.warnings || 0) >= 3 ? '#FFC27D' : '#D9F4FF'
    });
  }

  const footer = safe.footer_plate || r.footer_plate;
  if (footer) {
    const width = footer.width || footer.w;
    const height = footer.height || footer.h;
    text(ctx, 'OCARLIZ BOT  •  PLAYER IDENTITY',
      footer.x + width / 2, footer.y + height * .92,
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

  if (!r.identityRight) drawSlot(ctx, s.rank, p.rank, { color: '#FFD58B', weight: '700' });
  drawSlot(ctx, s.level, String(p.level));
  drawSlot(ctx, s.totalXp, Number(p.totalXp).toLocaleString('id-ID') + ' XP');
  if (r.identity) text(ctx, p.name + '  •  ' + p.jid, r.identity.x + 48, r.identity.y + 52, {
    size: 31, maxWidth: r.identity.width - 96
  });
  if (r.identityRight) text(ctx, p.rank + '  •  ' + p.level,
    r.identityRight.x + 48, r.identityRight.y + r.identityRight.h - 28, {
      size: 24, color: '#FFD58B', maxWidth: r.identityRight.w - 96, weight: '700'
    });
  if (r.progression) text(ctx, p.level + '  •  ' + p.currentXp + '/' + p.requiredXp + ' XP',
    r.progression.x + r.progression.w / 2, r.progression.y + r.progression.h / 2 - 15, {
      size: 27, align: 'center', maxWidth: r.progression.w - 80
    });

  xpBar(ctx, r.xpTrack, p.currentXp, p.requiredXp);
  const safeCard = (slot, title, lines) => {
    if (slot) card(ctx, slot, title, lines, '#79DDF2', { safe: true, titleSize: 19, lineSize: 17, lineGap: 24 });
  };
  safeCard(s.resources || r.resources, 'RESOURCES', [Number(p.energy).toFixed(2) + '%', String(p.coins), String(p.points)]);
  safeCard(s.activity || r.activity, 'ACTIVITY', [String(p.commandHits), String(p.messages)]);
  safeCard(s.aiRelationship || r.aiRelationship, 'AI RELATIONSHIP', [String(p.closeness), 'Level ' + p.relationship, String(p.mood)]);
  safeCard(s.premium || r.premium, 'PREMIUM MEMBERSHIP', [String(p.premiumStatus), String(p.premiumRemaining), String(p.premiumExpiry)]);
  safeCard(s.accountSafety || r.accountSafety, 'ACCOUNT SAFETY', [p.warnings + ' / ' + p.warningLimit]);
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
      if (response.ok && (!declared || declared <= 5 * 1024 * 1024)) {
        const data = Buffer.from(await response.arrayBuffer());
        if (data.length > 0 && data.length <= 5 * 1024 * 1024) {
          try { avatarImage = await loadImage(data); } catch {}
        }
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

let loadoutUiCoordinatesPromise = null;
let loadoutFontMarkPromise = null;
const loadoutUiImageCache = new Map();

async function loadLoadoutFontMark() {
  if (!loadoutFontMarkPromise) {
    const filePath = path.join(ROOT, 'loadout-font-mark.svg');
    loadoutFontMarkPromise = existsSync(filePath)
      ? loadImage(filePath).catch(() => null)
      : Promise.resolve(null);
  }
  return loadoutFontMarkPromise;
}

async function loadLoadoutUiImage(relativePath) {
  const filePath = path.join(ROOT, 'loadout-ui', relativePath);
  if (!existsSync(filePath)) return null;
  if (!loadoutUiImageCache.has(filePath)) {
    loadoutUiImageCache.set(filePath, loadImage(filePath).catch(() => null));
  }
  return loadoutUiImageCache.get(filePath);
}

async function loadLoadoutUiCoordinates() {
  if (!loadoutUiCoordinatesPromise) {
    const filePath = path.join(ROOT, 'loadout-ui', 'coordinates.json');
    loadoutUiCoordinatesPromise = fs.readFile(filePath, 'utf8')
      .then(JSON.parse)
      .catch(() => ({
        canvas: { width: 2688, height: 1512 },
        header: {
          title_center: { x: 1344, y: 152, maxWidth: 720 },
          status_pill: { x: 2080, y: 110, width: 460, height: 86, textCenter: { x: 2310, y: 153 } }
        },
        preview_box: { x: 148, y: 330, width: 1310, height: 670, icon_dock_vertical: { x: 1372, y: 356, width: 100, height: 580 } },
        stat_cards: {
          card_size: { width: 450, height: 195 },
          slots: {
            type: { x: 1592, y: 330, label: [1626, 392], value: [1626, 468], icon: [1960, 368] },
            tier: { x: 2086, y: 330, label: [2120, 392], value: [2120, 468], icon: [2454, 368] },
            format: { x: 1592, y: 566, label: [1626, 628], value: [1626, 704], icon: [1960, 604] },
            status: { x: 2086, y: 566, label: [2120, 628], value: [2120, 704], icon: [2454, 604] },
            collection: { x: 1592, y: 802, label: [1626, 864], value: [1626, 940], icon: [1960, 840] },
            custom_6th: { x: 2086, y: 802, label: [2120, 864], value: [2120, 940], icon: [2454, 840] }
          }
        },
        owned_skins_slots: { positions_x: [244, 688, 1132, 1576, 2020], y: 1174, slot_size: { width: 416, height: 190 }, arrow_left: { x: 144, y: 1222, size: 76 }, arrow_right: { x: 2472, y: 1222, size: 76 } }
      }));
  }
  return loadoutUiCoordinatesPromise;
}

function drawContainedLoadoutImage(ctx, image, x, y, width, height, radius = 12) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.clip();
  if (image) {
    const scale = Math.min(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  }
  ctx.restore();
}

function drawLoadoutFrame(ctx, x, y, width, height, radius, color, lineWidth = 1.5) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

export function getLoadoutPageState(itemCount, requestedPage = 0) {
  const total = Math.max(0, Math.floor(Number(itemCount) || 0));
  const pageCount = Math.max(1, Math.ceil(total / 5));
  const parsedPage = Number.isInteger(Number(requestedPage)) ? Number(requestedPage) : 0;
  const page = Math.max(0, Math.min(pageCount - 1, parsedPage));
  return {
    page,
    pageCount,
    startIndex: page * 5,
    endIndex: Math.min(total, (page + 1) * 5),
    hasPrevious: page > 0,
    hasNext: page + 1 < pageCount
  };
}

export function shouldShowLoadoutNextArrow(itemCount, page = 0) {
  return getLoadoutPageState(itemCount, page).hasNext;
}

export async function renderLoadoutCard({ user = {}, items = [], active = null, filterType = null, profile = null, page = 0 } = {}) {
  registerFonts();
  const selected = active || items[0] || null;
  const coordinates = await loadLoadoutUiCoordinates();
  const width = Math.max(1, Math.trunc(Number(coordinates.canvas?.width) || 2688));
  const height = Math.max(1, Math.trunc(Number(coordinates.canvas?.height) || 1512));
  const pageState = getLoadoutPageState(items.length, page);
  const visible = items.slice(pageState.startIndex, pageState.endIndex);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const fontKey = normalizeProfileFont(user.profileFont || 'inter');
  CONTEXT_FONT.set(ctx, fontKey);

  const scale = width / Number(coordinates.canvas?.width || width);
  const px = value => Number(value || 0) * scale;
  const background = await loadLoadoutUiImage('background/loadout_kosongan_modern.png');

  if (background) {
    ctx.drawImage(background, 0, 0, width, height);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#071827');
    gradient.addColorStop(.56, '#122b42');
    gradient.addColorStop(1, '#11172b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(105,190,255,.10)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(132,205,255,.35)';
    ctx.strokeRect(22, 22, width - 44, height - 44);
  }

  const drawText = (value, x, y, size, color, weight = '600', maxWidth = 600, align = 'left') => {
    text(ctx, value, px(x), px(y), {
      size: Math.max(9, px(size)),
      color,
      weight,
      maxWidth: px(maxWidth),
      align,
      fontKey
    });
  };

  // The background artwork already contains the header and equipped-status copy.
  // Do not redraw those labels; doing so creates the doubled text visible in the old card.

  // Main equipped-skin preview. The image is contained, never cropped, so all skin families remain legible.
  const previewBox = coordinates.preview_box || { x: 148, y: 330, width: 1310, height: 670 };
  const preview = await loadSkinPreview(selected);
  const previewX = previewBox.x + 28;
  const previewY = previewBox.y + 56;
  const sourceDock = previewBox.icon_dock_vertical || { x: 1372, y: 356, width: 100, height: 580 };
  const dock = {
    ...sourceDock,
    x: Math.round(width * 0.519 - Number(sourceDock.width || sourceDock.w || 100) / 2),
    y: Math.round(height * 0.363 - Number(sourceDock.height || sourceDock.h || 580) / 2)
  };
  const availableWidth = Math.max(320, dock.x - previewX - 42);
  const availableHeight = previewBox.height - 112;
  ctx.save();
  ctx.fillStyle = 'rgba(2,10,24,.34)';
  ctx.beginPath();
  ctx.roundRect(px(previewX), px(previewY), px(availableWidth), px(availableHeight), px(18));
  ctx.fill();
  ctx.restore();
  if (preview) {
    const imageX = px(previewX + 10);
    const imageY = px(previewY + 10);
    const imageWidth = px(availableWidth - 20);
    const imageHeight = px(availableHeight - 20);
    let completedPreview = preview;

    // Compose the template and profile overlay at their native 16:9 resolution
    // before fitting the finished image into the preview frame. This prevents
    // the overlay from stretching into the frame's wider letterboxed area.
    if (profile && selected?.type) {
      const profileConfig = configFor(selected.type);
      const coordinatesPath = path.join(ROOT, profileConfig.coords);
      if (existsSync(coordinatesPath)) {
        const profileCoordinates = JSON.parse(await fs.readFile(coordinatesPath, 'utf8'));
        const liveProfile = {
          ...profile,
          type: selected.type,
          skinSelection: selected.id || selected.number || 1,
          skinTier: selected.tier || profile.skinTier || 'STARTER',
          skinName: selected.name || profile.skinName || 'Default',
          fontFamily: fontKey
        };
        const overlayBuffer = await createOverlay(liveProfile, selected.type, profileCoordinates);
        const compositeCanvas = createCanvas(WIDTH, HEIGHT);
        const compositeContext = compositeCanvas.getContext('2d');
        compositeContext.drawImage(preview, 0, 0, WIDTH, HEIGHT);
        compositeContext.drawImage(await loadImage(overlayBuffer), 0, 0, WIDTH, HEIGHT);
        completedPreview = await loadImage(compositeCanvas.toBuffer('image/png'));
      }
    }

    drawContainedLoadoutImage(ctx, completedPreview, imageX, imageY, imageWidth, imageHeight, px(12));
  } else {
    drawText('NO SKIN SELECTED', previewX + availableWidth / 2, previewY + availableHeight / 2, 29, '#b8d4e8', '700', availableWidth - 50, 'center');
  }
  drawLoadoutFrame(ctx, px(previewX), px(previewY), px(availableWidth), px(availableHeight), px(18), 'rgba(111,219,255,.38)', px(2));

  // A six-position glass dock uses only the supplied icon/background components.
  const dockBackground = await loadLoadoutUiImage('icon_backgrounds/icon_dock_vertical.png');
  if (dockBackground) {
    ctx.drawImage(dockBackground, px(dock.x), px(dock.y), px(dock.width), px(dock.height));
  }
  const dockIcons = ['status_shield', 'layers', 'settings_gear', 'network_nodes', 'heart', 'star'];
  const tileTop = dock.y + 16;
  const tileGap = 92;
  for (let index = 0; index < dockIcons.length; index += 1) {
    const activeTile = index === 0;
    const tile = await loadLoadoutUiImage(activeTile
      ? 'icon_backgrounds/icon_tile_active.png'
      : 'icon_backgrounds/icon_tile_normal.png');
    const icon = await loadLoadoutUiImage('icons/png_' + (activeTile ? 'cyan' : 'white') + '/' + dockIcons[index] + '.png');
    const tileSize = 76;
    const tileX = dock.x + (dock.width - tileSize) / 2;
    const tileY = tileTop + index * tileGap;
    if (tile) ctx.drawImage(tile, px(tileX), px(tileY), px(tileSize), px(tileSize));
    if (icon) ctx.drawImage(icon, px(tileX + 17), px(tileY + 17), px(42), px(42));
  }

  // Stat-card frames and symbols are baked into the master background.
  // Draw only dynamic values; never repaint those existing boxes or icons.
  const slots = coordinates.stat_cards?.slots || {};
  const details = [
    { key: 'type', value: selected ? 'TYPE ' + selected.type : '—' },
    { key: 'tier', value: selected?.tier || '—' },
    { key: 'format', value: selected?.animated ? 'ANIMATED GIF' : selected ? 'PNG IMAGE' : '—' },
    { key: 'status', value: selected ? 'EQUIPPED' : 'EMPTY' },
    { key: 'collection', value: String(items.length) + ' SKINS' },
    { key: 'custom_6th', value: fontKey.toUpperCase() }
  ];
  for (const detail of details) {
    const slot = slots[detail.key];
    if (!slot?.value) continue;
    drawText(detail.value, slot.value[0], slot.value[1], 31,
      detail.key === 'status' ? '#91f0c2' : '#f1f7ff', '700', 350);

    if (detail.key === 'custom_6th') {
      const labelPosition = slot.label || [slot.x + 34, slot.y + 62];
      drawText('FONT', labelPosition[0], labelPosition[1], 24, '#8fa4b9', '600', 260);
      const fontMark = await loadLoadoutFontMark();
      if (fontMark && slot.icon) {
        ctx.drawImage(fontMark, px(slot.icon[0]), px(slot.icon[1]), px(76), px(76));
      }
    }
  }

  // Five owned-skin cards: an equipped marker is drawn over the matching owned item.
  const ownedSlots = coordinates.owned_skins_slots || {};
  const positions = ownedSlots.positions_x || [244, 688, 1132, 1576, 2020];
  const slotY = Number(ownedSlots.y || 1174);
  for (let index = 0; index < Math.min(5, positions.length); index += 1) {
    const item = visible[index];
    if (!item) continue;
    const slotX = Number(positions[index]);
    const image = item.sku === selected?.sku ? preview : await loadSkinPreview(item);
    const thumbX = slotX + 30;
    const thumbY = slotY + 30;
    drawContainedLoadoutImage(ctx, image, px(thumbX), px(thumbY), px(124), px(124), px(10));
    drawLoadoutFrame(ctx, px(thumbX), px(thumbY), px(124), px(124), px(10),
      item.sku === selected?.sku ? '#67e8f9' : 'rgba(195,216,235,.52)',
      item.sku === selected?.sku ? px(3) : px(1.5));
    drawText(item.name || item.sku, slotX + 170, slotY + 72, 20, '#f5faff', '700', 220);
    drawText(item.sku + ' · ' + (item.tier || 'OWNED'), slotX + 170, slotY + 122, 14, '#9fc0d7', '600', 220);
    if (item.sku === selected?.sku) {
      drawText('EQUIPPED', slotX + 170, slotY + 158, 12, '#7df0c2', '700', 210);
    }
  }

  // Previous appears only after moving beyond the first five owned skins.
  // Next appears only while another page remains.
  const arrows = ownedSlots;
  const arrowDirections = [
    ...(pageState.hasPrevious ? ['left'] : []),
    ...(pageState.hasNext ? ['right'] : [])
  ];
  for (const direction of arrowDirections) {
    const arrow = arrows['arrow_' + direction];
    if (!arrow) continue;
    const buttonBackground = await loadLoadoutUiImage('icon_backgrounds/arrow_btn_bg.png');
    const arrowIcon = await loadLoadoutUiImage('icons/png_cyan/arrow_' + direction + '.png');
    if (buttonBackground) ctx.drawImage(buttonBackground, px(arrow.x), px(arrow.y), px(arrow.size), px(arrow.size));
    if (arrowIcon) ctx.drawImage(arrowIcon, px(arrow.x + 16), px(arrow.y + 16), px(arrow.size - 32), px(arrow.size - 32));
  }

  // The template already includes its bottom instruction text. Keep it untouched.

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
