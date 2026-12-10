import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'ultra-assets');
const DEST = path.join(ROOT, 'dist', 'ultra-assets');

if (!fs.existsSync(SRC)) {
  console.warn('[ultra-assets] ultra-assets/ not found. Run "python scripts/build-ultra-hd-pack.py" to build the 2 GB HD pack.');
  process.exit(0);
}

fs.rmSync(DEST, { recursive: true, force: true });
fs.mkdirSync(DEST, { recursive: true });
fs.cpSync(SRC, DEST, { recursive: true });

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => {
  const p = path.join(dir, e.name);
  return sum + (e.isDirectory() ? walk(p) : fs.statSync(p).size);
}, 0);
const bytes = walk(DEST);
console.log(`[ultra-assets] copied ${(bytes / 1024 ** 3).toFixed(2)} GB into dist/ultra-assets`);
