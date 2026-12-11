/**
 * Boots the built Standard and Ultra entries in a headless browser and compares the two.
 * Run with: node scripts/probe-editions.mjs
 *
 * Checks:
 *  - Standard boots as 'standard', keeps 60 Hz physics / 4 solver iterations and uses the
 *    bundled standard texture tier.
 *  - Ultra boots as 'ultra', applies the AUTO hardware profile and exposes the Ultra-only
 *    Clash Squad revival system.
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('dist');
const PORT = 5271;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.glb': 'model/glt3-binary', '.gltf': 'model/gltf+json', '.hdr': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.env': 'text/plain',
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    res.writeHead(500); res.end(String(err));
  }
});

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  PASS  ${name}`);
  else { console.log(`  FAIL  ${name} ${extra}`); failures++; }
}

// The installed Playwright browser revision does not always match the package version, so locate
// a usable chromium binary instead of relying on the default download path.
function findChromium() {
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs.readdirSync(root)
    .filter((d) => d.startsWith('chromium-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const rel of ['chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const p = path.join(root, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

const executablePath = findChromium();
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : { channel: 'chromium' }),
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
});

async function probe(pageName, edition) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  // The game redirects to the marketing site in a plain browser unless it runs inside a native
  // shell, so pretend to be the Electron shell before any page script runs.
  await page.addInitScript((ed) => {
    window.atomicDesktop = {
      isDesktop: true,
      edition: ed,
      isUltra: ed === 'ultra',
      toggleFullscreen: () => {},
      quitApp: () => {},
    };
    // Skip the PC / mobile platform picker so the game boots unattended.
    try {
      localStorage.setItem('atomicfrontline.deviceChoice', 'pc');
      localStorage.setItem('atomicfrontline.rememberDevice', '1');
    } catch { /* storage unavailable */ }
  }, edition);
  await page.goto(`http://127.0.0.1:${PORT}/${pageName}`, { waitUntil: 'domcontentloaded' });

  // Wait for the game to finish initialising. Under software rendering the asset load is slow,
  // so poll for the lobby (which is created last) rather than using a fixed delay.
  let booted = false;
  for (let i = 0; i < 180; i++) {
    booted = await page.evaluate(() => !!window.__game?.menu && !!window.__game?.player);
    if (booted) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1200);

  // The lobby is behind the operator profile. In the native shell a guest profile can be
  // activated without Firebase, which is what the desktop app does on first run.
  await page.evaluate(() => {
    const menu = window.__game?.menu;
    if (menu && menu.page !== 'home') menu.activateGuest('PROBE_OPERATOR');
  });
  await page.waitForTimeout(1500);

  const info = await page.evaluate(() => {
    const w = window;
    const g = w.__game || null;
    const s = g?.settings || null;
    return {
      url: location.pathname,
      edition: w.__ATOMIC_EDITION__ || 'standard',
      isUltraClass: !!document.documentElement.classList.contains('is-ultra'),
      ultraLobbyActive: !!document.documentElement.classList.contains('ultra-lobby-active'),
      hasUltraLobby: !!document.querySelector('.ultra-lobby'),
      bootOverlayGone: !document.getElementById('ultraBootOverlay'),
      title: document.title,
      hasGame: !!g,
      menuPage: g?.menu?.page ?? null,
      physicsHz: s?.physicsHz ?? null,
      physicsIterations: s?.physicsIterations ?? null,
      ultraHdTier: s?.ultraHdTier ?? null,
      ultraPreset: s?.ultraPreset ?? null,
      hasRevive: !!g?.ultraRevive,
      noRegen: !!g?.ultraRules?.noPassiveRegen,
      playerDownedProp: !!g?.player && 'downed' in g.player,
    };
  });
  await page.close();
  return { info, errors };
}

console.log('\n=== Edition regression probe ===\n');

const std = await probe('play.html', 'standard');
console.log('  Standard play.html:', JSON.stringify(std.info));
check('standard stays on the game page', std.info.url.includes('play.html'), std.info.url);
check('standard reports edition "standard"', std.info.edition === 'standard', std.info.edition);
check('standard is NOT classed as ultra', std.info.isUltraClass === false);
check('standard has NO Ultra lobby', std.info.hasUltraLobby === false);
check('standard game instance booted', std.info.hasGame === true);
check('standard lobby reached the home page', std.info.menuPage === 'home', std.info.menuPage);
check('standard keeps 60 Hz physics', std.info.physicsHz === 60, String(std.info.physicsHz));
check('standard keeps 4 solver iterations', std.info.physicsIterations === 4, String(std.info.physicsIterations));
check('standard uses the standard texture tier', std.info.ultraHdTier === 0 || std.info.ultraHdTier === null, String(std.info.ultraHdTier));
check('standard has NO revive system', std.info.hasRevive === false);
check('standard still has passive regen enabled', std.info.noRegen === false);
check('standard page raised no fatal errors', std.errors.length === 0, std.errors.slice(0, 2).join(' | '));

const ultra = await probe('ultra.html', 'ultra');
console.log('  Ultra ultra.html:  ', JSON.stringify(ultra.info));
check('ultra stays on the game page', ultra.info.url.includes('ultra.html'), ultra.info.url);
check('ultra reports edition "ultra"', ultra.info.edition === 'ultra', ultra.info.edition);
check('ultra is classed as ultra', ultra.info.isUltraClass === true);
check('ultra game instance booted', ultra.info.hasGame === true);
check('ultra lobby reached the home page', ultra.info.menuPage === 'home', ultra.info.menuPage);
check('ultra has the revive system', ultra.info.hasRevive === true);
check('ultra disables passive regen', ultra.info.noRegen === true);
check('ultra exposes the downed flag on the player', ultra.info.playerDownedProp === true);
check('ultra shows the professional Ultra lobby', ultra.info.hasUltraLobby === true);
check('ultra dismisses the boot overlay', ultra.info.bootOverlayGone === true);
check('ultra physics rate is 60 / 120 / 144', [60, 120, 144].includes(ultra.info.physicsHz), String(ultra.info.physicsHz));
check('ultra solver iterations are 4 / 6 / 8 / 12', [4, 6, 8, 12].includes(ultra.info.physicsIterations), String(ultra.info.physicsIterations));
check('ultra page raised no fatal errors', ultra.errors.length === 0, ultra.errors.slice(0, 2).join(' | '));

await browser.close();
server.close();
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
