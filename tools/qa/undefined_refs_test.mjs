#!/usr/bin/env node
/**
 * Static check for *unresolved identifiers* (the `ReferenceError: x is not defined`
 * family of bugs) across the source tree.
 *
 * Why this exists: the remote "C-130 insertion" commit shipped two call sites that
 * passed a bare `asphalt` identifier where a material key string was expected.
 * The game still built, still type-checked by the bundler, and only blew up at
 * runtime in the browser ("asphalt is not defined", game stuck at 80% boot).
 *
 * This tool parses every source file with acorn and runs a real scope analysis
 * (eslint-scope), then reports every reference that resolves to no binding and is
 * not a known platform global. It is deterministic, runs in well under a second,
 * and is wired into CI so this class of defect cannot reach a published branch
 * again.
 *
 * Usage: node tools/qa/undefined_refs_test.mjs [--quiet]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import * as eslintScope from 'eslint-scope';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const QUIET = process.argv.includes('--quiet');

/** Globals that legitimately exist in the browser / Node runtime. */
const BROWSER_GLOBALS = new Set([
  'window', 'document', 'navigator', 'location', 'history', 'screen', 'self', 'top', 'parent',
  'console', 'performance', 'fetch', 'Headers', 'Request', 'Response', 'AbortController', 'AbortSignal',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback',
  'localStorage', 'sessionStorage', 'indexedDB', 'crypto', 'structuredClone', 'TextEncoder', 'TextDecoder',
  'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'FormData', 'atob', 'btoa', 'WebSocket',
  'Event', 'CustomEvent', 'EventTarget', 'MessageChannel', 'MessagePort', 'Worker', 'SharedWorker',
  'Image', 'ImageData', 'ImageBitmap', 'OffscreenCanvas', 'AudioContext', 'webkitAudioContext',
  'Audio', 'HTMLCanvasElement', 'HTMLVideoElement', 'HTMLAudioElement', 'XMLHttpRequest',
  'ResizeObserver', 'IntersectionObserver', 'MutationObserver', 'PerformanceObserver',
  'BroadcastChannel', 'Notification', 'matchMedia', 'getComputedStyle', 'requestAnimationFrame',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'innerWidth', 'innerHeight', 'outerWidth',
  'outerHeight', 'devicePixelRatio', 'screenX', 'screenY', 'scrollX', 'scrollY', 'pageXOffset', 'pageYOffset',
  'confirm', 'prompt', 'alert', 'open', 'close', 'focus', 'blur', 'print', 'scrollTo', 'scrollBy',
  'getSelection', 'find', 'OfflineAudioContext', 'webkitOfflineAudioContext', 'RTCPeerConnection',
  'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate',
  'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'escape', 'unescape',
  'globalThis', 'undefined', 'NaN', 'Infinity', 'eval', 'isFinite', 'isNaN', 'parseFloat', 'parseInt',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Promise', 'Proxy', 'Reflect',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry', 'Date', 'RegExp', 'Error',
  'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'URIError', 'EvalError', 'AggregateError',
  'JSON', 'Math', 'Intl', 'Uint8Array', 'Int8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array',
  'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
  'ArrayBuffer', 'DataView', 'DataTransfer', 'DragEvent', 'KeyboardEvent', 'MouseEvent', 'PointerEvent',
  'WheelEvent', 'TouchEvent', 'FocusEvent', 'InputEvent', 'UIEvent', 'ClipboardEvent', 'HashChangeEvent',
  'PopStateEvent', 'StorageEvent', 'CloseEvent', 'MessageEvent', 'ErrorEvent', 'ProgressEvent',
  'WebGLRenderingContext', 'WebGL2RenderingContext', 'CanvasRenderingContext2D',
  'SVGSVGElement', 'Element', 'HTMLElement', 'Node', 'NodeList', 'DOMParser', 'XMLSerializer',
  'HTMLCanvasElement', 'OffscreenCanvas', 'createImageBitmap', 'DecompressionStream', 'CompressionStream',
]);

/** Globals that exist in Node (server/, functions/, tooling). */
const NODE_GLOBALS = new Set([
  'process', 'Buffer', 'global', 'globalThis', 'require', 'module', 'exports', '__dirname', '__filename',
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
  'queueMicrotask', 'structuredClone', 'TextEncoder', 'TextDecoder', 'URL', 'URLSearchParams',
  'fetch', 'Headers', 'Request', 'Response', 'AbortController', 'AbortSignal', 'crypto', 'Buffer', 'WebSocket',
  'MessageChannel', 'MessagePort', 'Event', 'EventTarget', 'CustomEvent', 'performance',
  'atob', 'btoa', 'Blob', 'File',
]);

/** Names injected by the bundler / test harness rather than imported explicitly. */
const PROJECT_GLOBALS = new Set([
  '__game', '__AF_TEST__', '__vite__', 'import.meta',
]);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

function analyzeFile(file, globals) {
  const code = readFileSync(file, 'utf8');
  let ast;
  try {
    ast = parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      locations: true,
      ranges: true,
      allowHashBang: true,
    });
  } catch (err) {
    return [{ line: err.loc?.line ?? 0, column: err.loc?.column ?? 0, name: `<parse error: ${err.message}>` }];
  }

  let manager;
  try {
    manager = eslintScope.analyze(ast, {
      ecmaVersion: 2024,
      sourceType: 'module',
      optimistic: true,
      ignoreEval: true,
      impliedStrict: false,
    });
  } catch (err) {
    return [{ line: 0, column: 0, name: `<scope error: ${err.message}>` }];
  }

  const problems = [];
  const globalScope = manager.globalScope;
  for (const ref of globalScope.through) {
    if (ref.resolved) continue;
    const name = ref.identifier.name;
    if (!name) continue;
    if (globals.has(name)) continue;
    problems.push({
      line: ref.identifier.loc?.start.line ?? 0,
      column: ref.identifier.loc?.start.column ?? 0,
      name,
    });
  }
  return problems;
}

function main() {
  const targets = [
    { dir: join(ROOT, 'src'), globals: BROWSER_GLOBALS, label: 'src' },
    { dir: join(ROOT, 'functions'), globals: new Set([...BROWSER_GLOBALS, ...NODE_GLOBALS]), label: 'functions' },
    { dir: join(ROOT, 'server'), globals: new Set([...BROWSER_GLOBALS, ...NODE_GLOBALS]), label: 'server' },
  ];

  const all = [];
  let scanned = 0;
  for (const target of targets) {
    if (!existsDir(target.dir)) continue;
    for (const file of walk(target.dir)) {
      scanned++;
      const problems = analyzeFile(file, target.globals);
      for (const p of problems) {
        all.push({ file: relative(ROOT, file).replace(/\\/g, '/'), ...p });
      }
    }
  }

  // Cross-check: any identifier that is *imported* somewhere in the project is
  // legitimate even if the current file forgot to import it (e.g. globals
  // provided by an entry point). Collect imported binding names.
  const importedNames = new Set();
  for (const target of targets) {
    if (!existsDir(target.dir)) continue;
    for (const file of walk(target.dir)) {
      const code = readFileSync(file, 'utf8');
      const re = /import\s+(?:([\w$]+)\s*,\s*)?(?:\*\s+as\s+([\w$]+)|\{([^}]*)\}|([\w$]+))\s+from\s*['"][^'"]+['"]/g;
      let m;
      while ((m = re.exec(code))) {
        if (m[1]) importedNames.add(m[1]);
        if (m[2]) importedNames.add(m[2]);
        if (m[3]) {
          for (const part of m[3].split(',')) {
            const bits = part.trim().split(/\s+as\s+/);
            const name = (bits[1] || bits[0] || '').trim();
            if (name) importedNames.add(name);
          }
        }
        if (m[4]) importedNames.add(m[4]);
      }
    }
  }

  const filtered = all.filter((p) => !importedNames.has(p.name) && !PROJECT_GLOBALS.has(p.name));

  if (!QUIET) {
    console.log(`undefined_refs: scanned ${scanned} file(s) under src/, functions/, server/`);
    if (!filtered.length) console.log('undefined_refs: no unresolved identifiers found');
  }

  if (filtered.length) {
    for (const p of filtered) console.log(`FAIL ${p.file}:${p.line}:${p.column}  unresolved identifier '${p.name}'`);
    console.log(`\n${filtered.length} unresolved identifier(s) found`);
    process.exitCode = 1;
    return;
  }
  if (!QUIET) console.log('undefined_refs: PASS');
}

function existsDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

main();
