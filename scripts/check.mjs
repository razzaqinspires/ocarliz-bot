import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve('src');
const files = [path.resolve('config.js'), path.resolve('config.local.example.js'), path.resolve('scripts/setup-nexora-engine.mjs')];
async function walk(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) await walk(full);
    else if (full.endsWith('.js')) files.push(full);
  }
}
await walk(root);
files.push(path.resolve('scripts/check-blood-plugins.mjs'));
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed++;
    process.stderr.write(`\n[FAIL] ${file}\n${result.stderr}`);
  }
}
console.log(`Syntax check: ${files.length - failed}/${files.length} JavaScript files passed.`);
process.exitCode = failed ? 1 : 0;
