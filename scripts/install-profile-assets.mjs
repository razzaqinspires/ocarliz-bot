#!/usr/bin/env node
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const archive = process.argv[2] ? path.resolve(process.argv[2]) : '';
const target = path.join(ROOT, 'assets', 'profile');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || command + ' exited ' + result.status);
  return result.stdout;
}
async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return (await fs.readdir(dir, { withFileTypes: true })).filter(item => item.isFile()).map(item => item.name);
}
async function copyPath(from, to, extracted, staged) {
  const source = path.join(extracted, from);
  if (!existsSync(source)) throw new Error('Archive path missing: ' + from);
  await fs.mkdir(path.dirname(path.join(staged, to)), { recursive: true });
  await fs.cp(source, path.join(staged, to), { recursive: true });
}
if (!archive || !existsSync(archive)) {
  console.error('Usage: npm run profile:assets:install -- ./OCARLIZ_PROFILE_FLAGSHIP_V8_RECOVERY_COMPLETE.zip');
  process.exit(2);
}

run('unzip', ['-tq', archive]);
const entries = run('unzip', ['-Z1', archive]).trim().split(/\r?\n/).filter(Boolean);
if (entries.length !== 181) throw new Error('Expected 181 ZIP entries; found ' + entries.length + '.');
for (const entry of entries) {
  const normalized = path.posix.normalize(entry);
  if (entry.startsWith('/') || normalized === '..' || normalized.startsWith('../')) {
    throw new Error('Unsafe ZIP path rejected: ' + entry);
  }
}

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocarliz-profile-assets-'));
const extracted = path.join(temp, 'extracted');
const staged = path.join(temp, 'profile');
const backup = target + '.previous';
try {
  await fs.mkdir(extracted, { recursive: true });
  await fs.mkdir(staged, { recursive: true });
  run('unzip', ['-q', archive, '-d', extracted]);
  await copyPath('templates', 'type1/skins', extracted, staged);
  await copyPath('coordinates_type1.json', 'type1/coordinates_type1.json', extracted, staged);
  await copyPath('templates/catalog_type1.json', 'type1/catalog_type1.json', extracted, staged);
  await copyPath('profile-type2', 'type2', extracted, staged);
  await copyPath('profile-type3', 'type3', extracted, staged);
  await copyPath('profile-type4-v8-prototype', 'type4', extracted, staged);
  await copyPath('profile-type5-v8-prototype', 'type5', extracted, staged);
  await copyPath('rank-badges', 'rank-badges', extracted, staged);
  await copyPath('rank-badges-type2-gif', 'rank-badges-type2-gif', extracted, staged);
  await copyPath('fonts', 'fonts', extracted, staged);

  const type1 = (await listFiles(path.join(staged, 'type1/skins'))).filter(x => x.endsWith('.png')).length;
  const type2 = (await listFiles(path.join(staged, 'type2'))).filter(x => x.startsWith('ocarliz_profile_type2_') && x.endsWith('.png')).length;
  const type3 = (await listFiles(path.join(staged, 'type3/skins'))).filter(x => x.endsWith('.gif')).length;
  const type4 = (await listFiles(path.join(staged, 'type4/skins'))).filter(x => x.endsWith('.gif')).length;
  const type5 = (await listFiles(path.join(staged, 'type5/skins'))).filter(x => x.endsWith('.gif')).length;
  const badges = (await listFiles(path.join(staged, 'rank-badges'))).filter(x => x.endsWith('.png') && x !== 'preview.png').length;
  const animatedRanks = (await listFiles(path.join(staged, 'rank-badges-type2-gif'))).filter(x => x.endsWith('.gif')).length;
  const fonts = (await listFiles(path.join(staged, 'fonts'))).filter(x => /\.(ttf|otf)$/i.test(x)).length;
  const actual = { type1, type2, type3, type4, type5, staticRankBadges: badges, animatedType2RankBadges: animatedRanks, fonts };
  const expected = { type1: 23, type2: 23, type3: 26, type4: 1, type5: 1, staticRankBadges: 7, animatedType2RankBadges: 7, fonts: 6 };
  for (const [key, count] of Object.entries(expected)) {
    if (actual[key] !== count) throw new Error(key + ': expected ' + count + ', found ' + actual[key]);
  }
  const report = {
    archive: path.basename(archive), archiveEntries: entries.length,
    installedAt: new Date().toISOString(), assets: actual,
    note: 'Type 4 and Type 5 are prototypes in this recovery archive; one GIF each.'
  };
  await fs.writeFile(path.join(staged, 'PROFILE_ASSET_INSTALL_REPORT.json'), JSON.stringify(report, null, 2));
  await fs.rm(backup, { recursive: true, force: true });
  if (existsSync(target)) await fs.rename(target, backup);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.rename(staged, target);
  await fs.rm(backup, { recursive: true, force: true });
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  if (existsSync(backup) && !existsSync(target)) await fs.rename(backup, target).catch(() => {});
  throw error;
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
