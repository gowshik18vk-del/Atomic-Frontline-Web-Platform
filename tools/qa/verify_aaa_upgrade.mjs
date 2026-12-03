import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const outDir = new URL('../../artifacts/aaa-qa/', import.meta.url);
const outPath = fileURLToPath(outDir);
const url = process.env.AF_URL || 'http://127.0.0.1:5179/';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const warnings = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 400));
  else if (m.type() === 'warning') warnings.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => errors.push(`pageerror: ${(e.stack || e.message).slice(0, 600)}`));

await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && !document.querySelector('#loading'), null, { timeout: 120000, polling: 500 });

// Guest login & Ashfall BR launch
const guestBtn = page.locator('[data-guest-login]');
if (await guestBtn.count()) await guestBtn.click();
await page.waitForSelector('[data-party-start-btn]', { timeout: 20000 });
await page.locator('[data-party-mode="br"]').click();
await page.locator('[data-choose-map="ashfall"]').evaluate((b) => b.click());
await page.locator('[data-party-start-btn]').evaluate((b) => b.click());
await page.waitForFunction(() => window.__game?.started && window.__game?.airdrop?.active, null, { timeout: 60000 });
await page.waitForTimeout(1000);

// 1. Verify C-130J airborne insertion & pilot physics
const c130Initial = await page.evaluate(() => {
  const g = window.__game;
  return {
    phase: g.airdrop.phase,
    pos: g.airdrop.flightPhys.position.toArray(),
    airspeed: g.airdrop.flightPhys.airspeed,
    propRpm: g.airdrop.flightPhys.propRpm,
    propCount: g.airdrop.aircraftModel.propellers.length,
    bounds: g.level.getMapBounds('ashfall'),
    terrainAgents: g.nav.terrainAgents.size,
  };
});

await page.keyboard.press('KeyP'); // toggle Pilot Mode on C-130J
await page.waitForTimeout(200);
await page.keyboard.down('KeyD');
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyD');
await page.keyboard.up('KeyW');
await page.screenshot({ path: join(outPath, '01_c130_pilot_flight.png') });

const c130Pilot = await page.evaluate(() => {
  const g = window.__game;
  return {
    pilotMode: g.airdrop.pilotMode,
    pos: g.airdrop.flightPhys.position.toArray(),
    airspeed: g.airdrop.flightPhys.airspeed,
    surfaces: { ...g.airdrop.flightPhys.surfaces },
  };
});

// 2. Test Tactical Map [M] & Jump -> Freefall -> Parachute
await page.keyboard.press('KeyM');
await page.waitForTimeout(300);
await page.screenshot({ path: join(outPath, '02_tactical_map.png') });
await page.keyboard.press('KeyM');
await page.waitForTimeout(200);

await page.keyboard.press('Space'); // Jump!
await page.waitForTimeout(600);
const freefallState = await page.evaluate(() => ({
  phase: window.__game.airdrop.phase,
  alt: window.__game.airdrop.altitude,
}));
await page.keyboard.press('Space'); // Deploy chute!
await page.waitForTimeout(600);
await page.screenshot({ path: join(outPath, '03_parachute_descent.png') });
const chuteState = await page.evaluate(() => ({
  phase: window.__game.airdrop.phase,
  chuteVisible: window.__game.airdrop.chute?.visible,
}));

// Complete landing
await page.evaluate(() => {
  const g = window.__game;
  g.airdrop.touchdown();
  g.airdrop.landT = 2.0;
  g.airdrop.update(0.05);
});

// 3. Probe all 7 regions, terrain heightfield collision, and capture region screenshots
const regionChecks = await page.evaluate(() => {
  const g = window.__game;
  const probes = [
    ['city', 110, -51],
    ['industrial', 320, -60],
    ['forest', -215, 225],
    ['mountain', -145, -245],
    ['coast', 500, 42],
    ['rural', 345, 270],
    ['airport', 120, 257],
  ];
  const results = {};
  for (const [name, x, z] of probes) {
    const sample = g.level.sampleGround(x, z);
    const ray = g.physics.raycast(
      new g.player.position.constructor(x, 200, z),
      new g.player.position.constructor(0, -1, 0),
      300,
    );
    results[name] = {
      sampleH: Number(sample.height.toFixed(2)),
      surface: sample.surface,
      onRunway: sample.onRunway,
      rayHitY: ray ? Number(ray.point.y.toFixed(2)) : null,
    };
  }
  const cityWallHit = g.physics.raycast(
    new g.player.position.constructor(38, 1.5, -50),
    new g.player.position.constructor(0, 0, -1),
    50,
  );
  return { results, cityWallHit: cityWallHit ? Number(cityWallHit.distance.toFixed(2)) : null };
});

// View: Blackridge Mountain overlooking Central City & Forest
await page.evaluate(() => {
  const g = window.__game;
  const y = g.level.sampleGround(-145, -235).height;
  g.player.spawn(new g.player.position.constructor(-145, y + 0.1, -235), -Math.PI * 0.78);
});
await page.waitForTimeout(700);
await page.screenshot({ path: join(outPath, '04_mountain_overlook.png') });

// 4. Test Flyable Runway Aircraft (AF-29 Peregrine) at Northstar Airport
await page.evaluate(() => {
  const g = window.__game;
  g.player.spawn(new g.player.position.constructor(52, 1.1, 260), 0);
});
await page.waitForTimeout(300);
await page.keyboard.press('KeyF'); // Board AF-29
await page.waitForTimeout(200);
await page.keyboard.down('ShiftLeft'); // Full throttle down runway
await page.waitForFunction(() => (window.__game?.airdrop?.reconPhys?.airspeed || 0) >= 34, null, { timeout: 12000 });
await page.keyboard.down('KeyS'); // Rotate / pull up at Vr
await page.waitForFunction(() => !window.__game?.airdrop?.reconPhys?.grounded && (window.__game?.airdrop?.altitude || 0) >= 3.5, null, { timeout: 8000 }).catch(() => {});
await page.waitForTimeout(700);
await page.keyboard.up('KeyS');
await page.keyboard.up('ShiftLeft');
await page.keyboard.press('KeyG'); // Retract gear once airborne
await page.waitForTimeout(450);
await page.screenshot({ path: join(outPath, '05_af29_takeoff_flight.png') });

const reconFlight = await page.evaluate(() => {
  const g = window.__game;
  return {
    active: g.airdrop.active,
    kind: g.airdrop.activeAircraft,
    airspeed: Number(g.airdrop.reconPhys.airspeed.toFixed(1)),
    grounded: g.airdrop.reconPhys.grounded,
    gearTarget: g.airdrop.reconPhys.gearTarget,
    altitude: Number(g.airdrop.altitude.toFixed(1)),
  };
});

// Exit AF-29 via parachute & land
await page.keyboard.press('Space');
await page.waitForTimeout(300);
await page.evaluate(() => {
  const g = window.__game;
  g.airdrop.touchdown();
  g.airdrop.landT = 2.0;
  g.airdrop.update(0.05);
});

// 5. Test 4x4 Tactical Vehicle with 4-wheel suspension
await page.evaluate(() => {
  const g = window.__game;
  g.player.spawn(new g.player.position.constructor(110, 0.2, 18), 0);
});
await page.waitForTimeout(300);
await page.keyboard.press('KeyF'); // Enter 4x4
await page.waitForTimeout(200);
await page.keyboard.down('KeyW');
await page.waitForTimeout(1400);
await page.keyboard.up('KeyW');
await page.screenshot({ path: join(outPath, '06_4x4_vehicle_drive.png') });

const vehicleState = await page.evaluate(() => {
  const v = window.__game.vehicles.activeVehicle;
  return v ? {
    speed: Number(v.speed.toFixed(2)),
    wheelsGrounded: v.wheels.filter((w) => w.grounded).length,
    pos: v.position.toArray().map((n) => Number(n.toFixed(2))),
  } : null;
});
await page.keyboard.press('KeyF'); // Exit 4x4

// 6. Measure FPS, Draw Calls, Tris, Memory across LOW (0), MEDIUM (1), HIGH (2)
const presetMetrics = {};
for (const [label, q] of [['LOW', 0], ['MEDIUM', 1], ['HIGH', 2]]) {
  await page.evaluate((qual) => {
    const g = window.__game;
    g.settings.quality = qual;
    g.settings.qualityAuto = false;
    g.renderer.applySettings();
  }, q);
  await page.waitForTimeout(500);
  presetMetrics[label] = await page.evaluate(async () => {
    let frames = 0;
    const t0 = performance.now();
    await new Promise((res) => {
      const tick = () => { frames++; if (frames < 90) requestAnimationFrame(tick); else res(); };
      requestAnimationFrame(tick);
    });
    const dt = performance.now() - t0;
    const g = window.__game;
    return {
      fps: Math.round((frames * 1000) / dt),
      calls: g.renderer.renderer.info.render.calls,
      tris: g.renderer.renderer.info.render.triangles,
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
      terrainChunks: g.level.ashfallWorld.streamer.chunks.length,
    };
  });
}

const report = {
  url,
  c130Initial,
  c130Pilot,
  freefallState,
  chuteState,
  regionChecks,
  reconFlight,
  vehicleState,
  presetMetrics,
  errors,
  warningsCount: warnings.length,
};
await writeFile(join(outPath, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
