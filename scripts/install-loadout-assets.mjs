#!/usr/bin/env node
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const archive = process.argv[2] ? path.resolve(process.argv[2]) : '';
const target = path.join(ROOT, 'assets', 'profile', 'loadout-ui');

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || command + ' exited with ' + result.status);
  }
  return result.stdout;
}

function validateEntries(entries) {
  if (entries.length !== 42) {
    throw new Error('Bundle harus berisi 42 file; ditemukan ' + entries.length + '.');
  }

  const safe = /^(background\/[a-zA-Z0-9_.-]+\.png|icons\/(manifest\.json|png_cyan\/[a-zA-Z0-9_.-]+\.png|png_white\/[a-zA-Z0-9_.-]+\.png|svg\/[a-zA-Z0-9_.-]+\.svg)|icon_backgrounds\/[a-zA-Z0-9_.-]+\.png|coordinates\.json|README\.md)$/;
  for (const entry of entries) {
    if (!safe.test(entry)) throw new Error('Path ZIP tidak diizinkan: ' + entry);
  }

  const count = (prefix, suffix) => entries.filter(entry => entry.startsWith(prefix) && entry.endsWith(suffix)).length;
  const expected = [
    ['background/', '.png', 1],
    ['icons/png_cyan/', '.png', 10],
    ['icons/png_white/', '.png', 10],
    ['icons/svg/', '.svg', 10],
    ['icon_backgrounds/', '.png', 8]
  ];
  for (const [prefix, suffix, amount] of expected) {
    if (count(prefix, suffix) !== amount) {
      throw new Error(prefix + ' harus berisi ' + amount + ' file.');
    }
  }
  for (const required of ['coordinates.json', 'icons/manifest.json', 'README.md']) {
    if (!entries.includes(required)) throw new Error('File wajib tidak ditemukan: ' + required);
  }
}

if (!archive || !existsSync(archive)) {
  console.error('Usage: npm run loadout:assets:install -- ./ocarliz_loadout_lengkap_bundle-v5.zip');
  process.exit(2);
}

run('unzip', ['-tq', archive]);
const entries = run('unzip', ['-Z1', archive]).trim().split(/\r?\n/).filter(Boolean);
validateEntries(entries);

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-loadout-assets-'));
const extracted = path.join(temp, 'extracted');
const backup = target + '.previous';
try {
  await fs.mkdir(extracted, { recursive: true });
  run('unzip', ['-q', archive, '-d', extracted]);

  const coordinateFile = path.join(extracted, 'coordinates.json');
  const coordinates = JSON.parse(await fs.readFile(coordinateFile, 'utf8'));
  if (coordinates.canvas?.width !== 2688 || coordinates.canvas?.height !== 1512) {
    throw new Error('Resolusi template tidak sesuai. Diharapkan 2688x1512.');
  }
  if (!existsSync(path.join(extracted, 'background', 'loadout_kosongan_modern.png'))) {
    throw new Error('Background utama loadout tidak ditemukan.');
  }

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.rm(backup, { recursive: true, force: true });
  if (existsSync(target)) await fs.rename(target, backup);
  try {
    await fs.rename(extracted, target);
  } catch (error) {
    if (existsSync(backup) && !existsSync(target)) await fs.rename(backup, target);
    throw error;
  }
  await fs.rm(backup, { recursive: true, force: true });

  console.log(JSON.stringify({
    installed: true,
    destination: path.relative(ROOT, target),
    archiveEntries: entries.length,
    canvas: coordinates.canvas,
    iconFiles: 30,
    note: 'Aset loadout dipasang terpisah dan tidak menimpa skin Type 1–5.'
  }, null, 2));
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
