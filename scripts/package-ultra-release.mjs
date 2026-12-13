import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'dist-electron-ultra');
const OUT = path.join(ROOT, 'release');

// Canonical release names the paid download endpoints expect (api/ultra/_catalog.js).
// electron-builder output names have changed style before (spaced vs hyphenated), so pick the
// newest matching .exe in dist-electron-ultra instead of hard-coding one spelling.
const files = [
  ['Setup', 'Atomic-Frontline-Ultra-1.0.0-Setup.exe'],
  ['Portable', 'Atomic-Frontline-Ultra-1.0.0-Portable.exe'],
];

function newestExe(kind) {
  if (!fs.existsSync(SRC)) return null;
  const candidates = fs.readdirSync(SRC)
    .filter((name) => name.toLowerCase().endsWith('.exe') && name.toLowerCase().includes(kind.toLowerCase()))
    .filter((name) => !name.toLowerCase().includes('unpacked'))
    .map((name) => ({ name, mtime: fs.statSync(path.join(SRC, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return candidates[0]?.name || null;
}

fs.mkdirSync(OUT, { recursive: true });
for (const [kind, to] of files) {
  const from = newestExe(kind);
  if (!from) {
    console.warn(`[ultra-release] no ${kind} .exe in dist-electron-ultra/ — run "npm run app:build:ultra" first.`);
    continue;
  }
  const dst = path.join(OUT, to);
  fs.copyFileSync(path.join(SRC, from), dst);
  const mb = (fs.statSync(dst).size / 1024 ** 2).toFixed(1);
  console.log(`[ultra-release] ${from} -> ${to}  ${mb} MB`);
}

console.log('\nNext: create a GitHub release tagged "ultra-v1.0.0" and upload the files in release/.');
console.log('The paid download endpoints expect exactly these asset names:');
for (const [, to] of files) console.log(`  - ${to}`);
