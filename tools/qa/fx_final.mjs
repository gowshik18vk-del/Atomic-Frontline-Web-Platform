// Final comprehensive verification and before/after screenshot capture
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/final';
mkdirSync(OUT, { recursive: true });

async function waitForGame(page) {
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const g = window.__game;
    try { g.renderer.autoQuality?.(); } catch {}
    try { g.applySettings?.(g.settings); } catch {}
  });
}

async function startMatch(page, modeKey, map, primary, secondary) {
  await page.evaluate(([modeKey, map, primary, secondary]) => {
    const g = window.__game;
    g.selectedMap = map;
    g.settings.loadout.primary = primary;
    g.settings.loadout.secondary = secondary;
    g.menu.action(modeKey);
  }, [modeKey, map, primary, secondary]);
  await page.waitForTimeout(1500);
}

async function aimAtWall(page) {
  await page.evaluate(() => {
    const g = window.__game, p = g.player, cam = g.renderer.camera;
    const origin = cam.position.clone();
    let best = null;
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2;
      const dir = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const hit = g.physics.raycast(origin, dir, 45, 0x00020001);
      if (hit && (!best || hit.distance < best.distance)) best = { yaw, distance: hit.distance };
    }
    if (best) { p.yaw = best.yaw; p.pitch = 0; }
  });
  await page.waitForTimeout(300);
  await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {});
  await page.waitForTimeout(200);
}

async function fireSustained(page, durationMs, auto) {
  await page.mouse.move(640, 400);
  if (auto) {
    await page.mouse.down();
    await page.waitForTimeout(durationMs);
    await page.mouse.up();
  } else {
    const interval = 250;
    const shots = Math.floor(durationMs / interval);
    for (let i = 0; i < shots; i++) {
      await page.mouse.down();
      await page.waitForTimeout(30);
      await page.mouse.up();
      await page.waitForTimeout(interval - 30);
    }
  }
}

async function getFullState(page) {
  return await page.evaluate(() => {
    const g = window.__game;
    const info = g.renderer?.renderer?.info;
    return {
      mode: g.mode.key,
      shots: g.matchStats?.shots,
      fx: g.effects?.stats?.(),
      draws: info?.render?.calls ?? 0,
      tris: info?.render?.triangles ?? 0,
      memJS: info?.memory ? {
        geometries: g.renderer.renderer.info.memory.geometries,
        textures: g.renderer.renderer.info.memory.textures,
      } : null,
    };
  });
}

async function setFXQuality(page, q) {
  await page.evaluate((q) => {
    const g = window.__game;
    g.settings.fxQuality = q;
    g.effects?.applySettings();
  }, q);
  await page.waitForTimeout(300);
}

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion']});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 500)));

await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await waitForGame(page);

const visualResults = [];

// ===== BEFORE/AFTER CAPTURES FOR EACH MODE =====
for (const [modeKey, modeName, map] of [
  ['ffa', 'Battle Royale', 'airdrop'],
  ['strike-squad', 'Strike Squad', 'dockyard'],
  ['tdm', 'Team Deathmatch', 'dockyard'],
]) {
  console.log(`=== ${modeName} (${modeKey}) ===`);
  await startMatch(page, modeKey, map, 'm4', 'p226');
  await aimAtWall(page);

  // Idle
  await page.screenshot({ path: `${OUT}/${modeKey}-idle.png` });

  // Firing - primary (AR)
  await fireSustained(page, 500, true);
  await page.screenshot({ path: `${OUT}/${modeKey}-m4-firing.png` });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${modeKey}-m4-impact.png` });

  const s1 = await getFullState(page);
  visualResults.push({ mode: modeKey, weapon: 'm4', ...s1 });
  console.log(`  m4: Shots=${s1.shots}, Draws=${s1.draws}, Tracers=${s1.fx?.tracers}, Particles=${s1.fx?.particles}, Decals=${s1.fx?.decals}, Casings=${s1.fx?.casings}`);

  // Switch to secondary
  await page.evaluate(() => { const g = window.__game; g.slot = 1; g.currentWeapon = g.inventory[1]; g.viewmodel.setWeapon(g.inventory[1]); g.currentWeapon.equip(); });
  await page.waitForTimeout(300);
  await aimAtWall(page);

  // Firing - secondary (Pistol)
  await fireSustained(page, 500, false);
  await page.screenshot({ path: `${OUT}/${modeKey}-p226-firing.png` });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${modeKey}-p226-impact.png` });

  const s2 = await getFullState(page);
  visualResults.push({ mode: modeKey, weapon: 'p226', ...s2 });
  console.log(`  p226: Shots=${s2.shots}, Draws=${s2.draws}, Tracers=${s2.fx?.tracers}, Particles=${s2.fx?.particles}, Decals=${s2.fx?.decals}, Casings=${s2.fx?.casings}`);
}

// ===== TEST ALL WEAPON CLASSES IN TDM =====
console.log('=== Weapon Class Coverage (TDM) ===');

for (const [primary, secondary, clsName] of [
  ['m4', 'p226', 'Assault Rifle'],
  ['mp5', 'm1911', 'SMG'],
  ['rpk', 'p226', 'LMG'],
  ['m24', 'm1911', 'Marksman Rifle'],
  ['awm', 'p226', 'Sniper Rifle'],
  ['m870', 'm1911', 'Shotgun'],
]) {
  console.log(`  ${clsName}: ${primary} + ${secondary}`);
  await startMatch(page, 'tdm', 'dockyard', primary, secondary);
  await aimAtWall(page);

  // Primary
  const primaryAuto = ['m4', 'mp5', 'rpk'].includes(primary);
  await fireSustained(page, 400, primaryAuto);
  await page.screenshot({ path: `${OUT}/tdm-${primary}-firing.png` });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/tdm-${primary}-impact.png` });

  // Secondary
  await page.evaluate(() => { const g = window.__game; g.slot = 1; g.currentWeapon = g.inventory[1]; g.viewmodel.setWeapon(g.inventory[1]); g.currentWeapon.equip(); });
  await page.waitForTimeout(300);
  await aimAtWall(page);
  await fireSustained(page, 400, false);
  await page.screenshot({ path: `${OUT}/tdm-${secondary}-firing.png` });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/tdm-${secondary}-impact.png` });

  const st = await getFullState(page);
  visualResults.push({ mode: 'tdm', weapon: primary, cls: clsName, ...st });
  console.log(`    Shots=${st.shots}, Draws=${st.draws}, Tracers=${st.fx?.tracers}, Particles=${st.fx?.particles}, Decals=${st.fx?.decals}, Casings=${st.fx?.casings}`);
}

// ===== F3 DEBUG OVERLAY =====
console.log('=== F3 Debug Overlay ===');
await page.evaluate(() => { window.__game.hud.toggleFxDebug(true); });
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/f3-debug-overlay.png` });

// ===== QUALITY SETTINGS UI =====
console.log('=== Quality Settings UI ===');
await page.evaluate(() => { window.__game.menu.open(); });
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/settings-fx-quality.png` });
await page.evaluate(() => { window.__game.menu.close(); });

// ===== SUMMARY =====
const summary = {
  timestamp: new Date().toISOString(),
  visualResults,
  consoleErrors: errors.slice(0, 20),
  zeroErrors: errors.length === 0,
  fxWorking: visualResults.some(r => r.fx && (r.fx.tracers > 0 || r.fx.particles > 0 || r.fx.decals > 0 || r.fx.casings > 0)),
};

writeFileSync(`${OUT}/final-verification.json`, JSON.stringify(summary, null, 2));
console.log('=== FINAL VERIFICATION SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));

await browser.close();