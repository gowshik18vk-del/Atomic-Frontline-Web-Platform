// Flight quality probe: proves the player-facing C-130 -> freefall -> parachute -> touchdown
// -> combat hand-off flow on the airdrop map, with screenshots per phase.
// Run: node tools/qa/flight_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/flight';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 400)));

const snapFlight = () => page.evaluate(() => {
  const g = window.__game, a = g.airdrop, p = g.player;
  const heal = document.getElementById('healingBar');
  return {
    phase: a?.phase, active: !!a?.active,
    pos: p?.position?.toArray?.().map((v) => +v.toFixed(1)),
    velY: +(p?.velocity?.y ?? 0).toFixed(1),
    alt: +(p?.position?.y ?? 0).toFixed(1),
    chuteVisible: !!a?.chute?.visible,
    alive: p?.alive, grounded: !!p?.grounded,
    deploymentState: p?.deploymentState,
    health: +(p?.health ?? 0).toFixed(1),
    healBar: heal ? { display: heal.style.display, channel: !!g.inventorySystem?.channeling } : null,
    stormAlert: document.getElementById('stormAlert')?.style.display || '',
    prompt: document.querySelector('#prompt')?.textContent?.slice(0, 60) || '',
  };
});

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1200);

  // ---------------------------------------------------------------- start Battle Royale
  await page.evaluate(() => {
    const g = window.__game;
    try { g.renderer.autoQuality?.(); } catch {}
    g.selectedMap = 'airdrop';
    g.menu.action('ffa');
  });
  await page.waitForTimeout(3000);
  const boarding = await page.evaluate(async () => {
    const g = window.__game, a = g.airdrop;
    // Wait for the aircraft phase (the C-130 starts inbound; the player boards automatically).
    for (let i = 0; i < 60 && (!a?.active || a?.phase !== 'aircraft'); i++) await new Promise((r) => setTimeout(r, 500));
    return { active: !!a?.active, phase: a?.phase, started: g.started };
  });
  boarding.active && boarding.phase === 'aircraft' && boarding.started
    ? pass('BR deploy starts and boards the C-130', JSON.stringify(boarding))
    : fail('BR deploy boarding', JSON.stringify(boarding));

  // ---------------------------------------------------------------- aircraft phase really flies
  const s1 = await snapFlight();
  await page.waitForTimeout(2000);
  const s2 = await snapFlight();
  const moved = Math.hypot(s2.pos[0] - s1.pos[0], s2.pos[2] - s1.pos[2]);
  moved > 20 && s1.phase === 'aircraft'
    ? pass(`the C-130 is flying (moved ${moved.toFixed(0)} m in 2 s)`, `alt ${s1.alt} m`)
    : fail('the C-130 is flying', JSON.stringify({ moved, s1, s2 }));
  s1.stormAlert === 'none' && s1.health === 200
    ? pass('no false storm warning or damage aboard the C-130', `health ${s2.health}`)
    : fail('aircraft insertion is storm-immune', JSON.stringify({ storm: s1.stormAlert, h1: s1.health, h2: s2.health }));
  await page.screenshot({ path: `${SHOTS}/01-aircraft.png` });

  // ---------------------------------------------------------------- jump when over the safe zone
  // The insertion corridor runs across the map, so jumping at the corridor start drops the player
  // outside the ring: the storm kills them on the first on-foot frame and the match respawns them
  // (a Battle Royale map re-inserts the player), which made the touchdown and combat hand-off
  // checks report false failures on the published build.
  const overZone = await page.evaluate(async () => {
    const g = window.__game;
    const t0 = performance.now();
    let d = Infinity;
    while (performance.now() - t0 < 120000) {
      const p = g.airdrop?.flightPhys?.position;
      const zc = g.zoneCircle;
      if (p && zc?.active) {
        d = Math.hypot(p.x - zc.center.x, p.z - zc.center.y);
        if (d < 100) break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return {
      distance: Math.round(d),
      radius: Math.round(g.zoneCircle?.currentRadius ?? 0),
      phase: g.airdrop?.phase,
    };
  });
  overZone.distance < 100
    ? pass(`the C-130 reaches the safe zone (${overZone.distance} m from the centre, ring ${overZone.radius} m)`, JSON.stringify(overZone))
    : fail('the C-130 reaches the safe zone', JSON.stringify(overZone));

  // ---------------------------------------------------------------- jump -> freefall
  const jumped = await page.evaluate(() => window.__game.airdrop.jump());
  await page.waitForTimeout(400);
  const f1 = await snapFlight();
  // Deploy while still well above the 55 m auto-chute safety net so the MANUAL path is exercised.
  await page.waitForTimeout(600);
  const f2 = await snapFlight();
  jumped && f1.phase === 'freefall' && f2.phase === 'freefall'
    ? pass('jump exits the C-130 into freefall', JSON.stringify({ jumped, phase: f2.phase, velY: f2.velY }))
    : fail('jump -> freefall', JSON.stringify({ jumped, f1, f2 }));
  const falling = f2.alt < f1.alt && f2.velY < -10;
  falling
    ? pass(`freefall gains speed (${f2.velY} m/s at ${f2.alt} m)`, '')
    : fail('freefall accelerates downward', JSON.stringify({ f1, f2 }));
  // Insertion must be damage-free: the flight path is outside the first safe zone, and a regression
  // here silently eats health before the player lands.
  f1.health === 200 && f2.health === 200
    ? pass('storm damage is suppressed during insertion (200 HP intact)', `health ${f2.health}`)
    : fail('insertion is damage-free', JSON.stringify({ f1h: f1.health, f2h: f2.health }));
  f2.healBar?.display === 'none' && !f2.healBar?.channel
    ? pass('no phantom medkit channel during freefall')
    : fail('phantom medkit channel during freefall', JSON.stringify(f2.healBar));
  await page.screenshot({ path: `${SHOTS}/02-freefall.png` });

  // ---------------------------------------------------------------- parachute
  const deployed = await page.evaluate(() => window.__game.airdrop.deployParachute());
  await page.waitForTimeout(800);
  const c1 = await snapFlight();
  await page.waitForTimeout(1500);
  const c2 = await snapFlight();
  deployed && c1.phase === 'chute' && c1.chuteVisible
    ? pass('parachute deploys and the canopy is visible', JSON.stringify({ deployed, phase: c1.phase }))
    : fail('parachute deploy', JSON.stringify({ deployed, c1 }));
  const descent = (c1.alt - c2.alt) / 1.5;
  c2.alt < c1.alt && descent > 0.5 && descent < 20 && Math.abs(c2.velY) < 15
    ? pass(`steering descent is controlled (${descent.toFixed(1)} m/s average)`, `velY ${c2.velY}`)
    : fail('parachute descent rate', JSON.stringify({ c1, c2, descent }));
  c2.health === 200
    ? pass('parachute descent takes no storm damage', `health ${c2.health}`)
    : fail('parachute descent is storm-immune', JSON.stringify({ health: c2.health }));
  await page.screenshot({ path: `${SHOTS}/03-chute.png` });

  // ---------------------------------------------------------------- touchdown + combat hand-off
  const landed = await page.evaluate(async () => {
    const g = window.__game, a = g.airdrop;
    for (let i = 0; i < 120 && a?.phase !== 'idle' && a?.phase !== 'landing'; i++) await new Promise((r) => setTimeout(r, 500));
    // 'landing' is the touchdown ANIMATION (velocity zeroed, recovery playing) — grounded flips true
    // when the recovery settles. Sample after it settles, not at the first landing frame.
    for (let i = 0; i < 24 && (!g.player.grounded || a?.phase !== 'idle'); i++) await new Promise((r) => setTimeout(r, 500));
    return { phase: a?.phase, alive: g.player.alive, grounded: g.player.grounded, y: +g.player.position.y.toFixed(1), deploymentState: g.player.deploymentState };
  });
  landed.alive && landed.grounded && (landed.phase === 'idle' || landed.phase === 'landing')
    ? pass('touchdown hands off to on-foot combat (alive + grounded)', JSON.stringify(landed))
    : fail('touchdown', JSON.stringify(landed));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/04-landed.png` });

  // The healing channel bar must still work after landing, and must disappear again on cancel — the
  // HUD layout applier used to force it visible for the entire match.
  const heal = await page.evaluate(async () => {
    const g = window.__game, bar = document.getElementById('healingBar');
    const before = bar.style.display;
    g.player.health = 120;
    const started = g.inventorySystem.startUse('medkit');
    await new Promise((r) => setTimeout(r, 300));
    const during = { display: bar.style.display, title: bar.querySelector('.hb-title')?.textContent };
    g.inventorySystem.cancelChanneling('');
    await new Promise((r) => setTimeout(r, 100));
    return { before, started, during, after: bar.style.display, supplies: g.inventorySystem.get('medkit') };
  });
  heal.before === 'none' && heal.started && heal.during.display === 'flex' && heal.after === 'none'
    ? pass('healing bar is hidden at rest and shows only while channelling', JSON.stringify(heal))
    : fail('healing bar visibility', JSON.stringify(heal));

  // Combat hand-off.
  await page.evaluate(() => {
    const g = window.__game, p = g.player, cam = g.renderer.camera;
    let best = null;
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2;
      const dir = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const hit = g.physics.raycast(cam.position.clone(), dir, 60, 0x00020001);
      if (hit && (!best || hit.distance < best.distance)) best = { yaw, distance: hit.distance };
    }
    if (best) { p.yaw = best.yaw; p.pitch = 0; }
  });
  await page.mouse.move(640, 400);
  await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  const combat = await page.evaluate(() => ({ shots: window.__game.matchStats?.shots, fx: window.__game.effects?.stats?.() }));
  (combat.shots || 0) > 0
    ? pass(`combat hand-off works (${combat.shots} shots fired, fx active)`, JSON.stringify(combat.fx))
    : fail('combat after landing', JSON.stringify(combat));

  // ---------------------------------------------------------------- console errors
  if (errors.length === 0) pass('zero console errors across the whole flight');
  else fail('console errors during flight', [...new Set(errors)].slice(0, 6).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

writeFileSync(`${SHOTS}/flight-results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d.slice(0, 300) : ''}`);
}
process.exit(failed.length ? 1 : 0);
