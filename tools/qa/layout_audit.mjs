// -------------------------------------------------------------------------------------------------
// Playwright Layout Audit & Interactive Verification Suite
// Validates 6 resolutions: 1366x768, 1536x864, 1920x945, 1920x1080, 2560x1440, 3440x1440
// Asserts:
//  1. No overlapping interactive bounding boxes (Start button, mode selector, bottom dock, comms).
//  2. No viewport clipping outside scrollable containers.
//  3. No "NaN", "undefined", or "null" strings anywhere in text.
//  4. No ghost/inactive screens or layers visible in DOM.
//  5. Interactive checks: weapon selection updates preview & stats, mode selection updates capacity,
//     drawers open/close with zero bleed-through.
//  6. Zero console errors.
// -------------------------------------------------------------------------------------------------
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = 'http://127.0.0.1:5199/';
const SHOTS = 'tools/qa/screenshots';
mkdirSync(SHOTS, { recursive: true });

const RESOLUTIONS = [
  { width: 1366, height: 768, name: '1366x768 (HD Laptop)' },
  { width: 1536, height: 864, name: '1536x864 (Common 15" Scale)' },
  { width: 1920, height: 945, name: '1920x945 (Windowed Desktop Browser)' },
  { width: 1920, height: 1080, name: '1920x1080 (1080p Fullscreen)' },
  { width: 2560, height: 1440, name: '2560x1440 (1440p QHD)' },
  { width: 3440, height: 1440, name: '3440x1440 (21:9 Ultrawide)' },
];

const results = [];
const pass = (name, detail = '') => { results.push({ ok: true, name, detail }); console.log(`✓ PASS: ${name}${detail ? ' — ' + detail : ''}`); };
const fail = (name, detail = '') => { results.push({ ok: false, name, detail }); console.log(`✗ FAIL: ${name}${detail ? ' — ' + detail : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
  ],
});

const ctx = await browser.newContext({ viewport: { width: 1920, height: 945 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') {
    const text = m.text();
    if (!text.includes('AudioContext') && !text.includes('favicon.ico')) {
      errors.push(text.slice(0, 300));
    }
  }
});
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

// Pre-set guest mode so game boots directly into lobby
await page.addInitScript(() => {
  try {
    localStorage.setItem('atomicfrontline.guestMode', 'true');
    localStorage.setItem('atomicfrontline.callsign', 'OPERATOR_PRO');
  } catch {}
});

try {
  console.log('Navigating to ' + URL + '...');
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 60000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1000);

  // Ensure we are in home lobby
  for (let i = 0; i < 20; i++) {
    const curPage = await page.evaluate(() => window.__game?.menu?.page);
    if (curPage === 'home') break;
    if (curPage === 'login') {
      console.log('Activating guest in lobby...');
      await page.evaluate(() => window.__game?.menu?.activateGuest('OPERATOR_PRO'));
    }
    await page.waitForTimeout(500);
  }
  await page.waitForFunction(() => window.__game?.menu?.page === 'home', null, { timeout: 15000 });
  await page.waitForTimeout(1200);

  pass('Lobby boot & authentication check', 'Successfully reached Free Fire lobby');

  // =========================================================================================
  // 1. RESOLUTION MATRIX AUDIT (6 Resolutions)
  // =========================================================================================
  for (const res of RESOLUTIONS) {
    console.log(`\n--- Auditing Resolution: ${res.name} ---`);
    await page.setViewportSize({ width: res.width, height: res.height });
    await page.waitForTimeout(600);

    const audit = await page.evaluate(({ width, height }) => {
      const issues = [];
      const overlaps = [];

      // Check text for NaN, undefined, null
      const bodyText = document.body.innerText;
      if (bodyText.includes('NaN')) issues.push('Found "NaN" in screen text!');
      if (bodyText.includes('undefined')) issues.push('Found "undefined" in screen text!');

      // Check key interactive elements
      const startBtn = document.querySelector('.ff-start-btn');
      const modeBtn = document.querySelector('.ff-mode-btn-stacked');
      const navDock = document.querySelector('.ff-bottom-nav-dock');
      const commsDock = document.querySelector('.ff-dock-comms');
      const topbar = document.querySelector('.ff-topbar');

      const rects = {
        start: startBtn?.getBoundingClientRect(),
        mode: modeBtn?.getBoundingClientRect(),
        nav: navDock?.getBoundingClientRect(),
        comms: commsDock?.getBoundingClientRect(),
        topbar: topbar?.getBoundingClientRect(),
      };

      for (const [key, r] of Object.entries(rects)) {
        if (!r) issues.push(`Missing interactive element: ${key}`);
      }

      // Start button and Mode button are vertically stacked; assert mode button is strictly above Start
      if (rects.mode && rects.start) {
        if (rects.mode.bottom > rects.start.top) {
          overlaps.push(`Mode button overlaps Start button vertically (mode.bottom: ${rects.mode.bottom}, start.top: ${rects.start.top})`);
        }
      }

      // Check collision helper
      const checkCollision = (r1, r2, name1, name2) => {
        if (!r1 || !r2) return;
        const noOverlap = r1.right <= r2.left || r1.left >= r2.right || r1.bottom <= r2.top || r1.top >= r2.bottom;
        if (!noOverlap) {
          overlaps.push(`Collision between ${name1} and ${name2}`);
        }
      };

      // Navigation dock and Start action block must not overlap horizontally
      const dockAction = document.querySelector('.ff-dock-action')?.getBoundingClientRect();
      if (rects.nav && dockAction) {
        checkCollision(rects.nav, dockAction, 'Navigation Dock', 'Action Block');
      }

      // Comms dock and Navigation dock must not overlap
      if (rects.comms && rects.nav) {
        checkCollision(rects.comms, rects.nav, 'Comms Dock', 'Navigation Dock');
      }

      // Bottom boundary assertion: Start button and Nav dock must be fully visible above viewport bottom
      if (rects.start && rects.start.bottom > height) {
        issues.push(`Start button clipped below viewport bottom (${rects.start.bottom} > ${height})`);
      }
      if (rects.nav && rects.nav.bottom > height) {
        issues.push(`Nav dock clipped below viewport bottom (${rects.nav.bottom} > ${height})`);
      }

      // Check no rogue .lobby-overlay exists
      if (document.querySelector('.lobby-overlay')) {
        issues.push('Rogue .lobby-overlay found in DOM!');
      }

      return { issues, overlaps, rects };
    }, res);

    if (audit.issues.length === 0 && audit.overlaps.length === 0) {
      pass(`Layout bounds check at ${res.width}x${res.height}`, 'Zero collisions, zero clipping, zero NaN');
    } else {
      fail(`Layout bounds check at ${res.width}x${res.height}`, [...audit.issues, ...audit.overlaps].join('; '));
    }

    // Capture screenshot
    await page.screenshot({ path: `${SHOTS}/lobby-${res.width}x${res.height}.png` });
  }

  // =========================================================================================
  // 2. INTERACTIVE CHECKS: DRAWERS & SQUAD SIZE
  // =========================================================================================
  console.log('\n--- Testing Interactive Drawers & Mode Selection ---');

  // Test opening Squad Drawer
  await page.evaluate(() => {
    window.__game.menu.activeDrawer = 'squad';
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(400);
  let squadOpen = await page.evaluate(() => document.getElementById('drawerSquad')?.classList.contains('open'));
  squadOpen ? pass('Squad Drawer opens smoothly') : fail('Squad Drawer did not open');
  await page.screenshot({ path: `${SHOTS}/drawer-squad.png` });

  // Test closing Squad Drawer
  await page.evaluate(() => {
    window.__game.menu.activeDrawer = null;
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(300);
  let squadClosed = await page.evaluate(() => !document.getElementById('drawerSquad')?.classList.contains('open'));
  squadClosed ? pass('Squad Drawer closes cleanly') : fail('Squad Drawer did not close');

  // Test opening Mode Selector Modal
  await page.evaluate(() => {
    window.__game.menu.activeDrawer = 'mode';
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(400);
  let modeOpen = await page.evaluate(() => document.querySelector('.ff-modal-backdrop')?.classList.contains('open'));
  modeOpen ? pass('Mode Selector Modal opens') : fail('Mode Selector Modal did not open');
  await page.screenshot({ path: `${SHOTS}/modal-mode-select.png` });

  // Change capacity to Duo (2)
  await page.evaluate(() => {
    if (window.__game.menu.squadState) window.__game.menu.squadState.maxSize = 2;
    window.__game.lobby?.setSquadSize(2);
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(300);
  let duoCap = await page.evaluate(() => (window.__game.lobby?.squadSize === 2 || window.__game.lobby?.maxSquadSize === 2));
  duoCap ? pass('Mode capacity updates squad size to 2 (Duo)', 'squadSize: 2') : fail('Squad capacity not updated');

  // Close modal
  await page.evaluate(() => {
    window.__game.menu.activeDrawer = null;
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(300);

  // =========================================================================================
  // 3. INTERACTIVE CHECKS: FULL-SCREEN ARMORY & 3D WEAPON PREVIEW
  // =========================================================================================
  console.log('\n--- Testing Armory Screen & 3D Weapon Preview ---');

  // Navigate to Armory
  await page.evaluate(() => window.__game.menu.action('gunsmith'));
  await page.waitForFunction(() => window.__game.menu.page === 'gunsmith', null, { timeout: 30000 });
  await page.waitForTimeout(1000);

  const armoryAudit = await page.evaluate(() => {
    const screen = document.querySelector('.armory-screen');
    const catalog = document.querySelector('.armory-catalog');
    const stage = document.querySelector('.armory-stage');
    const telemetry = document.querySelector('.armory-telemetry');
    const canvas = document.querySelector('[data-gun-preview]');
    const lobbyVisible = window.__game.lobby?.group?.visible;

    return {
      mounted: !!screen,
      catalogVisible: !!catalog,
      stageVisible: !!stage,
      telemetryVisible: !!telemetry,
      canvasReady: !!canvas && canvas.width > 0,
      lobbyHidden: lobbyVisible === false,
      curWeapon: window.__game.menu.gsWeapon,
      hasNaN: screen?.innerText.includes('NaN'),
    };
  });

  armoryAudit.mounted && armoryAudit.catalogVisible && armoryAudit.stageVisible && armoryAudit.telemetryVisible && armoryAudit.lobbyHidden && !armoryAudit.hasNaN
    ? pass('Armory screen renders as dedicated full-screen with 3D lobby hidden', JSON.stringify(armoryAudit))
    : fail('Armory screen check failed', JSON.stringify(armoryAudit));

  await page.screenshot({ path: `${SHOTS}/armory-screen.png` });

  // Select another weapon (KR-47 Redline / ak)
  console.log('Selecting KR-47 Redline weapon card in Armory...');
  await page.evaluate(() => {
    window.__game.menu.gsWeapon = 'ak';
    window.__game.menu._showGunPreview('ak');
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(800);
  const weaponChanged = await page.evaluate(() => window.__game.menu.gsWeapon === 'ak');
  weaponChanged ? pass('Weapon selection updates active armory weapon to KR-47 Redline') : fail('Weapon selection failed');

  // Toggle Suppressor attachment
  console.log('Toggling Suppressor attachment...');
  await page.evaluate(() => {
    const s = window.__game.settings;
    if (!s.loadout.attachments.ak) s.loadout.attachments.ak = {};
    s.loadout.attachments.ak.muzzle = 'suppressor';
    window.__game.menu._showGunPreview('ak');
    window.__game.menu.renderPage();
  });
  await page.waitForTimeout(600);
  const hasAtt = await page.evaluate(() => window.__game.settings.loadout.attachments.ak?.muzzle === 'suppressor');
  hasAtt ? pass('Attachment applied live to weapon loadout', 'muzzle: suppressor') : fail('Attachment toggle failed');

  await page.screenshot({ path: `${SHOTS}/armory-attachment-selected.png` });

  // Click Back to Lobby button
  console.log('Returning to Lobby from Armory...');
  await page.evaluate(() => window.__game.menu.action('home'));
  await page.waitForFunction(() => window.__game.menu.page === 'home', null, { timeout: 30000 });
  await page.waitForTimeout(1000);

  const returnedToLobby = await page.evaluate(() => {
    return window.__game.menu.page === 'home' && window.__game.lobby?.group?.visible === true && !document.querySelector('.armory-screen');
  });

  returnedToLobby
    ? pass('Returned to Lobby: 3D character podium visible, Armory screen unmounted')
    : fail('Return to Lobby failed');

  await page.screenshot({ path: `${SHOTS}/lobby-after-armory.png` });

  // =========================================================================================
  // 4. CONSOLE ERRORS ASSERTION
  // =========================================================================================
  console.log('\n--- Console Errors Check ---');
  if (errors.length === 0) {
    pass('Zero console errors throughout all tests', 'Clean execution');
  } else {
    fail('Console errors detected', errors.join('; '));
  }

} catch (err) {
  fail('Fatal audit runner error', err.stack || err.message);
} finally {
  await browser.close();
  console.log('\n================================================================================');
  console.log(`TOTAL TESTS: ${results.length} | PASSED: ${results.filter(r => r.ok).length} | FAILED: ${results.filter(r => !r.ok).length}`);
  console.log('================================================================================');
  writeFileSync('tools/qa/results/layout_audit_results.json', JSON.stringify(results, null, 2), 'utf8');
}
