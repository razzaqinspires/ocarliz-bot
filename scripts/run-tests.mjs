import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootTestDirectory = path.join(projectRoot, 'test');
const engineRoot = path.join(projectRoot, 'data', 'nexora', 'engine');
const engineTestDirectory = path.join(engineRoot, 'tests');

function testFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.js'))
    .map(entry => path.join(directory, entry.name))
    .sort();
}

function runNodeTests(label, files, cwd) {
  if (!files.length) {
    console.log('[TEST] No ' + label + ' test files found; skipping.');
    return 0;
  }
  console.log('\n[TEST] Running ' + label + ' (' + files.length + ' test files) from ' + cwd);
  const result = spawnSync(process.execPath, ['--test', ...files], {
    cwd,
    env: process.env,
    stdio: 'inherit',
    windowsHide: true
  });
  if (result.error) {
    console.error('[TEST] Could not start ' + label + ': ' + result.error.message);
    return 1;
  }
  return Number.isInteger(result.status) ? result.status : 1;
}

const rootFiles = testFiles(rootTestDirectory);
const rootStatus = runNodeTests('Ocarliz BOT', rootFiles, projectRoot);
if (rootStatus !== 0) process.exit(rootStatus);

// NEXORA is an optional embedded engine. When present, its tests must execute
// with the engine as cwd because its fixtures and asset checks intentionally
// resolve paths relative to the NEXORA project root, not the Ocarliz root.
if (fs.existsSync(engineTestDirectory)) {
  const engineFiles = testFiles(engineTestDirectory);
  const engineStatus = runNodeTests('NEXORA Instagram Engine', engineFiles, engineRoot);
  if (engineStatus !== 0) process.exit(engineStatus);
} else {
  console.log('\n[TEST] Embedded NEXORA Engine tests are not installed; skipping optional engine suite.');
}

console.log('\n[TEST] All configured test suites passed.');
