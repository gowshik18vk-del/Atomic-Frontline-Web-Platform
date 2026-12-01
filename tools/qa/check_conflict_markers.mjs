// Guard against shipping unresolved Git conflict markers.
//
// The December 2026 audit found that `origin/main` had 106 conflict markers committed into the
// source tree (src/main.js, src/game/Match.js, src/ui/Menu.js, ...). Because `src/main.js` is the
// Vite entry point, `vite build` failed outright and the game did not load at all for anyone
// cloning the repository.
//
// Run: node tools/qa/check_conflict_markers.mjs
// Exit code 0 = clean, 1 = markers found.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const MARKER = /^(<<<<<<< |=======$|>>>>>>> )/m;

// Only inspect text sources that can actually carry a merge conflict.
const INCLUDE = /\.(js|mjs|css|json|md|html|ts|jsx|tsx|yml|yaml)$/i;
const EXCLUDE = /^(node_modules|dist|\.git|artifacts\/.*\.png)/;

const files = execFileSync('git', ['ls-files'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  .split('\n')
  .map((f) => f.trim())
  .filter(Boolean)
  .filter((f) => INCLUDE.test(f))
  .filter((f) => !EXCLUDE.test(f));

const offenders = [];
for (const file of files) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue; // binary
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/^(<<<<<<< |>>>>>>> )/.test(line) || line === '=======') {
      offenders.push(`${file}:${i + 1}: ${line.slice(0, 80)}`);
    }
  });
}

if (offenders.length === 0) {
  console.log(`PASS no conflict markers in ${files.length} tracked source files`);
  process.exit(0);
}

console.error(`FAIL ${offenders.length} unresolved conflict marker(s):`);
for (const o of offenders) console.error('  ' + o);
console.error('\nResolve the merge properly — do not commit the markers.');
process.exit(1);
