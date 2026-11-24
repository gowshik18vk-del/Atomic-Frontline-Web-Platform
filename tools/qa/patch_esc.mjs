// One-off patch: give HudEditor.js a real HTML entity escape map.
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'src/ui/HudEditor.js';
let src = readFileSync(path, 'utf8');

const lines = src.split(/\r?\n/);
const idx = lines.findIndex((l) => l.startsWith('const ESC_MAP ='));
if (idx === -1) { console.error('ESC_MAP line not found'); process.exit(1); }

// Build the replacement using char codes so this script itself has no literal entities.
const AMP = String.fromCharCode(38);
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const QUOT = String.fromCharCode(34);
const APOS = String.fromCharCode(39);

const replacement = [
  'const ESC_MAP = {',
  `  '${AMP}': '${AMP}amp;',`,
  `  '${LT}': '${AMP}lt;',`,
  `  '${GT}': '${AMP}gt;',`,
  `  '${QUOT}': '${AMP}quot;',`,
  `  '${APOS}': '${AMP}#39;',`,
  '};',
].join('\n');

lines.splice(idx, 1, replacement);
writeFileSync(path, lines.join('\n'), 'utf8');
console.log('patched ESC_MAP at line', idx + 1);
console.log(lines.slice(idx - 4, idx + 9).join('\n'));
