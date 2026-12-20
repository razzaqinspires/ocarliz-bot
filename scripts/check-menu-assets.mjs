import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'assets', 'menu', 'templates');
const variants = ['purple', 'red', 'green'];
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let failed = false;
for (const variant of variants) {
  const file = path.join(directory, 'ocarliz-menu-' + variant + '.png');
  try {
    const buffer = await readFile(file);
    const validSignature = buffer.subarray(0, 8).equals(pngSignature);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    const validDimensions = width === 1536 && height === 864;
    if (!validSignature || !validDimensions) {
      failed = true;
      console.error('[FAIL] ' + file + ' — expected valid PNG 1536x864');
      continue;
    }
    console.log('[OK] ' + variant + ' — ' + width + 'x' + height + ', ' + buffer.length + ' bytes');
  } catch (error) {
    failed = true;
    console.error('[MISSING] ' + file + ' — ' + error.message);
  }
}

if (failed) {
  console.error('Install the three original PNG files from ocarliz-menu-final-png.zip into assets/menu/templates/.');
  process.exitCode = 1;
} else {
  console.log('All official Ocarliz menu variants are installed and valid.');
}
