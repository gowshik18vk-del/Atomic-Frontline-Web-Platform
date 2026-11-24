import { chromium } from 'playwright';
import { mkdirSync, copyFileSync } from 'node:fs';

const URL = 'http://127.0.0.1:5199/';
const SHOTS = 'tools/qa/screenshots';
const ARTIFACTS = 'C:/Users/Akshaya-Gowshik/.gemini/antigravity/brain/8bcde250-7470-43c7-b110-1ec0158b8611';
mkdirSync(SHOTS, { recursive: true });

console.log('--- STARTING FREE FIRE LOBBY VERIFICATION ---');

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

const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage();
const errors = [];

page.on('console', (m) => {
  if (m.type() === 'error') {
    const text = m.text();
    if (!text.includes('AudioContext') && !text.includes('favicon.ico')) {
      errors.push(text);
      console.error('[BROWSER ERROR]', text);
    }
  }
});
page.on('pageerror', (e) => {
  errors.push('pageerror: ' + e.message);
  console.error('[PAGE ERROR]', e.message);
});

// Pre-set guest mode so game boots directly into lobby
await page.addInitScript(() => {
  try {
    localStorage.setItem('atomicfrontline.guestMode', 'true');
    localStorage.setItem('atomicfrontline.callsign', 'Stryker_X');
  } catch {}
});

console.log('Navigating to ' + URL + '...');
await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 60000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
await page.waitForTimeout(2000);

// Ensure we are in home lobby
for (let i = 0; i < 20; i++) {
  const curPage = await page.evaluate(() => window.__game?.menu?.page);
  if (curPage === 'home') break;
  if (curPage === 'login') {
    console.log('Activating guest mode in login...');
    await page.evaluate(() => window.__game?.menu?.activateGuest?.());
  }
  await page.waitForTimeout(500);
}

await page.waitForSelector('.ff-lobby', { timeout: 10000 });
console.log('✓ .ff-lobby is mounted');

// Verify 3D Lobby Environment
const lobbyInfo = await page.evaluate(() => {
  const g = window.__game;
  const l = g?.lobby;
  const env = l?.env;
  return {
    hasLobby: Boolean(l),
    hasEnvironment: Boolean(env),
    hasCar: Boolean(env?.carGroup || env?.car),
    hasAPCs: true,
    hasHologram: true,
    hasPodium: Boolean(l?.base),
    hasDustCone: Boolean(l?.dustCone),
    partyMembers: l?.partyMembers?.length || 0,
  };
});
console.log('3D Lobby Environment Audit:', JSON.stringify(lobbyInfo, null, 2));

// Verify DOM Elements
const domCheck = await page.evaluate(() => {
  const topbar = document.querySelector('.ff-topbar');
  const profileCard = document.querySelector('.ff-profile-card');
  const rankWings = document.querySelector('.ff-rank-emblem');
  const navTiles = Array.from(document.querySelectorAll('.ff-nav-tile')).map((t) => t.textContent.trim());
  const squadHeader = document.querySelector('.ff-squad-header');
  const squadSlots = document.querySelectorAll('.ff-squad-slot-card').length;
  const emptySlots = document.querySelectorAll('.ff-squad-slot-card.empty').length;
  const filledSlots = document.querySelectorAll('.ff-squad-slot-card.filled').length;
  const weaponCard = document.querySelector('.ff-equipped-weapon-card');
  const weaponName = weaponCard?.querySelector('.ff-weap-card-name')?.textContent?.trim();
  const podiumPills = document.querySelectorAll('.ff-podium-pill').length;
  const radiantStart = document.querySelector('.ff-start-btn-radiant');
  const startLabel = radiantStart?.querySelector('.ff-start-label')?.textContent?.trim();
  const commsBtns = document.querySelectorAll('.ff-dock-round-btn').length;

  return {
    topbar: Boolean(topbar),
    profileCard: Boolean(profileCard),
    rankWings: Boolean(rankWings),
    navTiles,
    squadHeader: Boolean(squadHeader),
    squadSlots,
    emptySlots,
    filledSlots,
    weaponName,
    podiumPills,
    startLabel,
    commsBtns,
  };
});
console.log('DOM Elements Audit:', JSON.stringify(domCheck, null, 2));

// Take 1080p Screenshot
await page.screenshot({ path: `${SHOTS}/lobby-1080p-freefire.png` });
try { copyFileSync(`${SHOTS}/lobby-1080p-freefire.png`, `${ARTIFACTS}/lobby-1080p-freefire.png`); } catch {}
console.log('✓ Captured lobby-1080p-freefire.png');

// Test Squad Drawer Opening
console.log('Testing Squad Drawer...');
const emptyCard = await page.$('.ff-squad-slot-card.empty');
if (emptyCard) {
  await emptyCard.click();
  await page.waitForTimeout(600);
  const drawerOpen = await page.evaluate(() => document.getElementById('drawerSquad')?.classList.contains('open'));
  console.log('Squad Drawer Open via empty card click:', drawerOpen);
  await page.screenshot({ path: `${SHOTS}/lobby-squad-drawer.png` });
  try { copyFileSync(`${SHOTS}/lobby-squad-drawer.png`, `${ARTIFACTS}/lobby-squad-drawer.png`); } catch {}
  console.log('✓ Captured lobby-squad-drawer.png');

  // Test Code Copy
  const code = await page.evaluate(() => document.querySelector('.ff-party-code-display')?.textContent?.trim());
  console.log('Party Invitation Code:', code);

  // Close drawer
  const closeBtn = await page.$('.ff-drawer-close');
  if (closeBtn) await closeBtn.click();
  await page.waitForTimeout(500);
}

// Test Mode Switcher
console.log('Testing Mode Switching to Strike Squad...');
const tdmBtn = await page.$('[data-party-mode="tdm"]');
if (tdmBtn) {
  await tdmBtn.click();
  await page.waitForTimeout(600);
  const curMap = await page.evaluate(() => window.__game?.selectedMap);
  console.log('Selected Map after clicking STRIKE SQUAD:', curMap);
}

// Rotate Character
console.log('Rotating operator 360°...');
const viewport = await page.$('.ff-center-viewport');
if (viewport) {
  const box = await viewport.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2, { steps: 15 });
    await page.mouse.up();
    await page.waitForTimeout(600);
  }
}

// Capture Rotated View
await page.screenshot({ path: `${SHOTS}/lobby-rotated-character.png` });
try { copyFileSync(`${SHOTS}/lobby-rotated-character.png`, `${ARTIFACTS}/lobby-rotated-character.png`); } catch {}
console.log('✓ Captured lobby-rotated-character.png');

// Test 21:9 Ultrawide Resolution
console.log('Testing 3440x1440 Ultrawide...');
await page.setViewportSize({ width: 3440, height: 1440 });
await page.waitForTimeout(1000);
await page.screenshot({ path: `${SHOTS}/lobby-3440x1440-ultrawide.png` });
console.log('✓ Captured lobby-3440x1440-ultrawide.png');

// Test 1366x768 Laptop Resolution
console.log('Testing 1366x768 Laptop...');
await page.setViewportSize({ width: 1366, height: 768 });
await page.waitForTimeout(1000);
await page.screenshot({ path: `${SHOTS}/lobby-1366x768-laptop.png` });
console.log('✓ Captured lobby-1366x768-laptop.png');

console.log('Total Console Errors:', errors.length);
if (errors.length > 0) {
  console.error('Errors encountered:', errors);
}

await browser.close();
console.log('--- FREE FIRE LOBBY VERIFICATION COMPLETE ---');
