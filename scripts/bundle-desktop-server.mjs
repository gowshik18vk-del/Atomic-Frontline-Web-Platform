import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';

const ROOT = resolve(import.meta.dirname, '..');
const entry = resolve(ROOT, 'server/multiplayer.js');
const outfile = resolve(ROOT, 'electron/server-bundle.mjs');

const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

const bundle = await rolldown({
  input: entry,
  platform: 'node',
  external: (id) => nodeBuiltins.has(id),
});

try {
  await bundle.write({
    file: outfile,
    format: 'esm',
    banner: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    codeSplitting: false,
    minify: true,
  });
} finally {
  await bundle.close();
}

console.log(`Bundled desktop multiplayer server -> ${outfile}`);
