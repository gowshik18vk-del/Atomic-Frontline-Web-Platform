/**
 * Captures a screenshot of the Ultra lobby for visual QA.
 * Run with: node scripts/shoot-ultra-lobby.mjs
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist');
const PORT = 5275;
const OUT = path.resolve('tools/shots/ultra-lobby.png');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.hdr': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

function findChromium() {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    const p = path.join(root, d, 'chrome-win/chrome.exe');
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.addInitScript(() => {
  window.atomicDesktop = { isDesktop: true, edition: 'ultra', isUltra: true, toggleFullscreen: () => {}, quitApp: () => {} };
  try {
    localStorage.setItem('atomicfrontline.deviceChoice', 'pc');
    localStorage.setItem('atomicfrontline.rememberDevice', '1');
  } catch { /* ignore */ }
});
await page.goto(`http://127.0.0.1:${PORT}/ultra.html`, { waitUntil: 'domcontentloaded' });
// Wait for the engine loader to be removed (software rendering is very slow).
for (let i = 0; i < 400; i++) {
  const ready = await page.evaluate(() => !!window.__game?.menu && !!window.__game?.player && !document.getElementById('loading'));
  if (ready) break;
  await page.waitForTimeout(500);
}
await page.evaluate(() => {
  const menu = window.__game?.menu;
  if (menu && menu.page !== 'home') menu.activateGuest('PROBE_OPERATOR');
});
await page.waitForTimeout(4000);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await page.screenshot({ path: OUT, animations: 'disabled', caret: 'initial', timeout: 180000 });
console.log(`Wrote ${OUT}`);
await browser.close();
server.close();
