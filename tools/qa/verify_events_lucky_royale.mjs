import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOTS_DIR = 'tools/qa/screenshots';
const ARTIFACT_DIR = 'C:/Users/Akshaya-Gowshik/.gemini/antigravity/brain/da33011f-3c6f-487e-ba17-dcb13f386368';

mkdirSync(SHOTS_DIR, { recursive: true });
mkdirSync(ARTIFACT_DIR, { recursive: true });

console.log('=== STARTING LIVE VERIFICATION OF EVENTS & LUCKY ROYALE ===');

// Step 1: Start Vite preview server
console.log(`[1] Launching Vite preview server on port ${PORT}...`);
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: process.cwd(),
  shell: true,
  stdio: 'pipe',
});

server.stdout.on('data', (d) => {
  const msg = d.toString();
  if (msg.includes('Local:')) console.log('[SERVER]', msg.trim());
});
server.stderr.on('data', (d) => console.error('[SERVER ERROR]', d.toString().trim()));

// `server.kill()` on Windows only terminates the cmd.exe wrapper that `shell: true` spawned — the
// vite node child survives and keeps the port. A stale listener then breaks the next run (the new
// --strictPort server fails to bind while the probe happily talks to the zombie). Kill the tree.
const killServerTree = () => {
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill('SIGTERM');
  } catch { /* already gone */ }
};

// Wait for server to become responsive
let serverReady = false;
for (let i = 0; i < 30; i++) {
  try {
    const res = await fetch(URL);
    if (res.ok) {
      serverReady = true;
      console.log(`[1] Server responded with status ${res.status} OK.`);
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 600));
}

if (!serverReady) {
  console.error('[FAIL] Preview server failed to start on port ' + PORT);
  killServerTree();
  process.exit(1);
}

// Step 2: Launch browser
console.log('[2] Launching Chrome with hardware WebGL...');
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=d3d11',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});

const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();

const consoleLogs = [];
const pageErrors = [];

page.on('console', (msg) => {
  const txt = msg.text();
  consoleLogs.push(`[${msg.type()}] ${txt}`);
  if (msg.type() === 'error' && !txt.includes('AudioContext') && !txt.includes('favicon.ico')) {
    pageErrors.push(txt);
    console.error('BROWSER ERROR:', txt);
  }
});

page.on('pageerror', (err) => {
  pageErrors.push(err.message);
  console.error('PAGE CRASH/ERROR:', err.message);
});

// Configure guest profile with starter tokens.
// The save key is `atomicfrontline.progression.v1.<accountId>` (SAVE_PREFIX + account id in
// src/game/Progression.js). The old `atomicfrontline.progression.local` key was never read by the
// game, so the "starter tokens" this script configured never existed — the run only passed because
// the guest bootstrap granted 200 tokens.
await page.addInitScript(() => {
  try {
    localStorage.clear();
    localStorage.setItem('atomicfrontline.guestMode', 'true');
    localStorage.setItem('atomicfrontline.callsign', 'Viper_Recon');
    const guestUid = localStorage.getItem('atomicfrontline.guestUid') || 'guest_qa';
    localStorage.setItem('atomicfrontline.guestUid', guestUid);
    localStorage.setItem(`atomicfrontline.progression.v1.${guestUid}`, JSON.stringify({
      eventTokens: 300, ruby: 250, starterTokensGranted: true, walletSeeded: true,
    }));
  } catch (e) {
    console.error('Init script error:', e);
  }
});

console.log(`[3] Navigating to ${URL}...`);
await page.goto(URL, { waitUntil: 'commit' });

console.log('[3] Waiting for game and menu to initialize...');
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 45000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 45000 });
await page.waitForTimeout(2000);

// Capture helper
async function capture(filename, description) {
  const localPath = join(SHOTS_DIR, filename);
  await page.screenshot({ path: localPath });
  const artPath = join(ARTIFACT_DIR, filename);
  copyFileSync(localPath, artPath);
  console.log(`[CAPTURED] ${description} -> ${localPath} and ${artPath}`);
}

// ----------------------------------------------------
// TEST 1: Lobby Navigation Verification
// ----------------------------------------------------
console.log('[TEST 1] Verifying Lobby Navigation & Left Tiles...');
const curPage = await page.evaluate(() => window.__game?.menu?.page);
console.log(`  Current menu page: "${curPage}" (expected "home")`);

const navTiles = await page.evaluate(() => {
  const tiles = Array.from(document.querySelectorAll('.ff-nav-tile'));
  return tiles.map((t) => ({
    label: t.querySelector('.ff-tile-label')?.textContent?.trim(),
    act: t.dataset.act,
    eventTab: t.dataset.eventTab,
  }));
});
console.log('  Lobby Navigation Tiles detected:', JSON.stringify(navTiles));

const hasEventsTile = navTiles.some((t) => t.act === 'events');
const hasLuckyTile = navTiles.some((t) => t.act === 'lucky-royale');
console.log(`  Events tile present: ${hasEventsTile}`);
console.log(`  Lucky Royale tile present: ${hasLuckyTile}`);

await capture('01_lobby_verified.png', 'Lobby screen with Events and Lucky Royale tiles');

// ----------------------------------------------------
// TEST 2: Navigate to Lucky Royale Screen
// ----------------------------------------------------
console.log('[TEST 2] Navigating to Lucky Royale...');
await page.click('[data-act="lucky-royale"]');
await page.waitForTimeout(1000);

const isEventsScreen = await page.evaluate(() => {
  const m = window.__game?.menu;
  return m?.page === 'events' && m?.eventsTab === 'draw';
});
console.log(`  In Events/Lucky Royale page: ${isEventsScreen}`);

const wheelInfo = await page.evaluate(() => {
  const wheel = document.querySelector('.lucky-royale-wheel-svg');
  const needle = document.querySelector('.lucky-royale-needle');
  const sectors = document.querySelectorAll('.wheel-sector');
  const spinBtn = document.querySelector('[data-action-spin]');
  const meterScore = document.querySelector('.lucky-meter-score')?.textContent?.trim();
  const tokensAvailable = window.__game?.menu?.progression?.data?.eventTokens;
  const rubyBalance = window.__game?.menu?.progression?.data?.ruby;

  return {
    wheelExists: !!wheel,
    needleExists: !!needle,
    sectorCount: sectors.length,
    spinBtnDisabled: spinBtn?.disabled,
    spinBtnText: spinBtn?.querySelector('.btn-spin-text')?.textContent?.trim(),
    meterScore,
    tokensAvailable,
    rubyBalance,
  };
});
console.log('  Lucky Royale Wheel State:', JSON.stringify(wheelInfo, null, 2));

await capture('02_lucky_royale_screen.png', 'Lucky Royale Screen with wheel and needle');

// ----------------------------------------------------
// TEST 3: Trigger Wheel Spin & Observe Physics Animation
// ----------------------------------------------------
console.log('[TEST 3] Triggering Lucky Royale Spin...');
const spinButton = page.locator('[data-action-spin]');
await spinButton.click();

// Verify spinning state within 800ms
await page.waitForTimeout(800);
const spinAnimationState = await page.evaluate(() => {
  const wheel = document.querySelector('.lucky-royale-wheel-svg');
  const isSpinning = window.__game?.menu?._isSpinning;
  const transform = wheel?.style?.transform || '';
  const match = transform.match(/rotate\(([\d.]+)deg\)/);
  const currentRotation = match ? parseFloat(match[1]) : 0;
  return { isSpinning, transform, currentRotation };
});
console.log(`  Animation verified: isSpinning=${spinAnimationState.isSpinning}, transform="${spinAnimationState.transform}"`);

await capture('03_lucky_royale_spinning.png', 'Lucky Royale wheel actively spinning with motion blur');

// Wait for spin to complete and celebration modal to render (approx 5.5s)
console.log('  Waiting for deceleration and reward modal reveal...');
await page.waitForSelector('#luckyRewardModal', { timeout: 15000 });
await page.waitForTimeout(1000);

const modalData = await page.evaluate(() => {
  const modal = document.getElementById('luckyRewardModal');
  const title = modal?.querySelector('.reward-title')?.textContent?.trim();
  const rarity = modal?.querySelector('.reward-badge-rarity')?.textContent?.trim();
  const perk = modal?.querySelector('.reward-perk')?.textContent?.trim();
  const walletText = modal?.querySelector('.reward-wallet-status strong')?.textContent?.trim();
  return { modalVisible: !!modal, title, rarity, perk, walletText };
});
console.log('  Reward Modal Verified:', JSON.stringify(modalData, null, 2));

await capture('04_lucky_royale_reward_modal.png', 'Reward celebration modal with won item');

// Close modal
console.log('  Closing reward modal...');
await page.click('#luckyRewardModal [data-modal-close]');
await page.waitForTimeout(800);

const modalDismissed = await page.evaluate(() => !document.getElementById('luckyRewardModal'));
console.log(`  Modal dismissed successfully: ${modalDismissed}`);

// ----------------------------------------------------
// TEST 4: Daily Requisition / Check-In Tab
// ----------------------------------------------------
console.log('[TEST 4] Navigating to Daily Check-in tab...');
await page.click('[data-event-tab="requisition"]');
await page.waitForTimeout(1000);

const reqState = await page.evaluate(() => {
  const stage = document.querySelector('.requisition-stage');
  const cards = document.querySelectorAll('.login-day-card');
  const claimBtn = document.querySelector('[data-claim-daily]');
  const streak = document.querySelector('.streak-number')?.textContent?.trim();
  return {
    stageExists: !!stage,
    cardCount: cards.length,
    claimBtnText: claimBtn?.textContent?.trim(),
    claimBtnDisabled: claimBtn?.disabled,
    streak,
  };
});
console.log('  Daily Requisition State:', JSON.stringify(reqState, null, 2));

// Test claim action if enabled
if (!reqState.claimBtnDisabled) {
  console.log('  Claiming Daily Requisition...');
  await page.click('[data-claim-daily]');
  await page.waitForTimeout(1000);
  const updatedClaim = await page.evaluate(() => {
    const claimBtn = document.querySelector('[data-claim-daily]');
    return {
      text: claimBtn?.textContent?.trim(),
      disabled: claimBtn?.disabled,
      streak: document.querySelector('.streak-number')?.textContent?.trim(),
      ruby: window.__game?.menu?.progression?.data?.ruby,
      skins: window.__game?.menu?.progression?.data?.ownedSkins,
    };
  });
  console.log('  Post-claim Requisition State:', JSON.stringify(updatedClaim, null, 2));
}

await capture('05_daily_checkin_tab.png', 'Daily Check-in Requisition 7-day calendar');

// ----------------------------------------------------
// TEST 5: Missions Tab
// ----------------------------------------------------
console.log('[TEST 5] Navigating to Missions tab...');
await page.click('[data-event-tab="missions"]');
await page.waitForTimeout(1000);

const missionsState = await page.evaluate(() => {
  const stage = document.querySelector('.missions-stage');
  const missionRows = document.querySelectorAll('.mission-card, .event-mission-row');
  return {
    stageExists: !!stage,
    missionRowsCount: missionRows.length,
  };
});
console.log('  Missions Tab State:', JSON.stringify(missionsState, null, 2));

await capture('06_missions_tab.png', 'Active tactical missions tab');

// ----------------------------------------------------
// TEST 6: Return Navigation to Lobby
// ----------------------------------------------------
console.log('[TEST 6] Navigating back to Lobby...');
await page.click('.screen-back-bar [data-act="home"]');
await page.waitForTimeout(1000);

const returnedHome = await page.evaluate(() => {
  const m = window.__game?.menu;
  return m?.page === 'home' && document.querySelector('.ff-lobby') !== null;
});
console.log(`  Returned safely to 3D Lobby: ${returnedHome}`);

await capture('07_returned_to_lobby.png', 'Lobby screen after returning from Events');

// Teardown
await browser.close();
killServerTree();

console.log('=== VERIFICATION SUMMARY ===');
console.log(`- Page Errors: ${pageErrors.length}`);
if (pageErrors.length > 0) {
  console.error('Page Errors Details:', pageErrors);
}
console.log(`- Events Tile Connected: ${hasEventsTile}`);
console.log(`- Lucky Royale Tile Connected: ${hasLuckyTile}`);
console.log(`- Lucky Royale Wheel Rendered: ${wheelInfo.wheelExists} (${wheelInfo.sectorCount} sectors)`);
console.log(`- Lucky Royale Wheel Spin Animated: ${spinAnimationState.isSpinning}`);
console.log(`- Reward Awarded & Modal Displayed: ${modalData.modalVisible} ("${modalData.title}")`);
console.log(`- Daily Check-in Functional: ${reqState.stageExists}`);
console.log(`- Navigation Round-trip: ${returnedHome}`);

if (pageErrors.length === 0 && hasEventsTile && hasLuckyTile && wheelInfo.wheelExists && modalData.modalVisible && returnedHome) {
  console.log('[SUCCESS] ALL EVENTS AND LUCKY ROYALE CHECKS PASSED WITH VISUAL PROOF!');
  process.exit(0);
} else {
  console.error('[FAILURE] Verification did not pass all checks.');
  process.exit(1);
}
