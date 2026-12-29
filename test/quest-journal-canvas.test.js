import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage } from '@napi-rs/canvas';
import { CanvasService } from '../src/services/canvas-service.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/quest');

test('Quest Journal shell SVG and elemental sprite sheet load with correct geometry', async () => {
  const shell = await loadImage(path.join(ASSETS, 'quest-journal-shell.svg'));
  const elements = await loadImage(path.join(ASSETS, 'elements.svg'));
  assert.equal(shell.width, 1600);
  assert.equal(shell.height, 900);
  assert.equal(elements.width, 768);
  assert.equal(elements.height, 96);
  const svg = await readFile(path.join(ASSETS, 'elements.svg'), 'utf8');
  for (const element of ['fire', 'water', 'earth', 'wind', 'lightning', 'ice', 'light', 'shadow']) {
    assert.match(svg, new RegExp(element));
  }
});

test('CanvasService renders live QuestEngine data to a 1600x900 PNG', async () => {
  const renderer = new CanvasService();
  const image = await renderer.questJournal({
    name: 'Player Test',
    timezone: 'Asia/Jakarta',
    daily: { key: '2026-12-29', quests: [
      { title: 'Pengumpul Hadiah', description: 'Klaim 1 item drop yang tersedia.', category: 'collection', difficulty: 'NORMAL', progress: 0, goal: 1 }
    ] },
    weekly: { key: '2026-W53', quests: [
      { title: 'Pilar Komunitas', description: 'Kirim 20 pesan non-command minimal 12 karakter di grup.', category: 'community', difficulty: 'ELITE', progress: 4, goal: 20 }
    ] },
    dailySummary: { completed: 0, total: 3, percent: 0 },
    weeklySummary: { completed: 0, total: 3, percent: 0 },
    achievementProgress: [
      { title: 'Legenda Komunitas', description: 'Kirim 250 pesan non-command minimal 12 karakter di grup.', rarity: 'LEGENDARY', category: 'community', progress: 0, goal: 250 }
    ],
    unlockedAchievementCount: 0,
    totalAchievementCount: 13,
    workChain: { steps: ['command'], nextStep: 'ai', percent: 25 },
    allTime: { groupContributions: 4 }
  });
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const decoded = await loadImage(image);
  assert.equal(decoded.width, 1600);
  assert.equal(decoded.height, 900);
});
