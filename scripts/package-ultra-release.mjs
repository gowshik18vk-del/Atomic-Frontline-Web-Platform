import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'dist-electron-ultra');
const OUT = path.join(ROOT, 'release');

const files = [
  ['Atomic Frontline Ultra Setup 1.0.0.exe', 'Atomic-Frontline-Ultra-1.0.0-Setup.exe'],
  ['Atomic Frontline Ultra-1.0.0-Portable.exe', 'Atomic-Frontline-Ultra-1.0.0-Portable.exe'],
];

fs.mkdirSync(OUT, { recursive: true });
for (const [from, to] of files) {
  const src = path.join(SRC, from);
  if (!fs.existsSync(src)) {
    console.warn(`[ultra-release] missing ${from} — run "npm run app:build:ultra" first.`);
    continue;
  }
  const dst = path.join(OUT, to);
  fs.copyFileSync(src, dst);
  const mb = (fs.statSync(dst).size / 1024 ** 2).toFixed(1);
  console.log(`[ultra-release] ${to}  ${mb} MB`);
}

console.log('\nNext: create a GitHub release tagged "ultra-v1.0.0" and upload the files in release/.');
console.log('The paid download endpoints expect exactly these asset names:');
for (const [, to] of files) console.log(`  - ${to}`);
