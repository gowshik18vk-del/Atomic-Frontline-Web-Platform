// Regression tests for the Battle Royale insertion (C-130 / skydive / parachute) state machine.
//
// December 2026 audit, round 4 (against the owner's AAA procedural-world rewrite, commit b1cb7e8).
// The rewrite replaced the island with a 1.2 km procedural terrain, so the map bounds are read from
// the level instead of being hard-coded.
//
// Each test starts from a known-clean insertion state (Airdrop.cancel()) so that one leaked state
// cannot mask the next result. The "state leak" tests deliberately do NOT clean up first.
//
// Run: node tools/qa/airdrop_test.mjs [url]   (needs a preview server; defaults to :5173)
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://127.0.0.1:5173/';
// On Windows use the system Chrome; elsewhere (CI) fall back to Playwright's bundled Chromium.
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
const LAUNCH_ARGS = ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'];
if (process.platform === 'win32') LAUNCH_ARGS.unshift('--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist');
const browser = await chromium.launch({
  ...(CHROME ? { executablePath: CHROME } : {}),
  headless: true,
  args: LAUNCH_ARGS,
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
<<<<<<< Updated upstream
// The probe drives the game directly, so it does not need the loading screen to be gone. It is
// given a short budget anyway: the AAA world compiles ~95 shader programs on the first drawn
// frame, which can take minutes on a software GL stack.
try {
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 30000 });
} catch {
  const stuck = await page.evaluate(() => {
    const el = document.getElementById('loading');
    return el ? el.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) : null;
  });
  console.log('WARNING the loading screen is still up, continuing anyway:', JSON.stringify(stuck));
}
=======
// Wait for the loader to go away so the probe does not race the game's own animation loop.
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
>>>>>>> Stashed changes

const results = await page.evaluate(() => {
  const g = window.__game;
  const out = {};

  // The real game loop catches per-frame exceptions (src/main.js), so the harness does the same
  // and records them instead of aborting the whole probe.
  const frameErrors = [];
  const step = (seconds, dt = 1 / 30, until = null) => {
    const r = g.renderer.render; g.renderer.render = () => {};
    const wasPaused = g.paused; g.paused = false;
    const n = Math.max(1, Math.round(seconds / dt));
    let t = 0;
    try {
      for (let i = 0; i < n; i++) {
        try { g.update(dt); } catch (e) { const m = String(e?.message || e); if (!frameErrors.includes(m)) frameErrors.push(m); }
        t += dt;
        if (until && until()) break;
      }
    } finally { g.renderer.render = r; g.paused = wasPaused; }
    return t;
  };
  out.frameErrors = frameErrors;

  const snap = () => ({
    active: !!g.airdrop?.active,
    phase: g.airdrop?.phase ?? null,
    y: +g.player.position.y.toFixed(2),
    x: +g.player.position.x.toFixed(2),
    z: +g.player.position.z.toFixed(2),
    vy: +g.player.velocity.y.toFixed(2),
    grounded: g.player.grounded,
    started: g.started,
    state: g.match.state,
    mode: g.mode?.key ?? null,
    map: g.selectedMap,
    target: g.airdrop?.landingTarget ? { x: g.airdrop.landingTarget.x, z: g.airdrop.landingTarget.z } : null,
  });
  const clean = () => { g.airdrop?.cancel?.(); };
  // The active map changes with the match, so ask for the Ashfall bounds explicitly.
  const bounds = g.level?.getMapBounds?.('ashfall') || { minX: -530, maxX: 750, minZ: -640, maxZ: 640 };
  out.bounds = bounds;

  // A drop zone on the Northstar runway plateau (the new world's flat airport).
  const ZONE = { x: 110, z: 257 };
  out.zone = ZONE;

  // ---- A. the insertion must not survive a match boundary -------------------
  clean();
  g.menu?.close?.();
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  out.inAircraft = snap();

  g.menu.action('leave');
  out.afterLeave = snap();

  g.startMatch('tdm', 'dockyard');
  step(0.5);
  out.afterTdm = snap();

<<<<<<< Updated upstream
  // A Battle Royale match after a TDM match must still get its own insertion.
  g.startMatch('br-solo', 'ashfall');
  step(0.5);
  out.afterSecondBr = snap();

=======
>>>>>>> Stashed changes
  // ---- B. leaving mid-free fall must not leak either ----------------------
  clean();
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  out.jumpError = null;
  try { g.airdrop.jump(); } catch (e) { out.jumpError = String(e?.message || e); }
  step(0.4);
  out.afterJump = snap();
  g.menu.action('leave');
  g.startMatch('tdm', 'dockyard');
  step(0.5);
  out.afterFreefallLeave = snap();

  // ---- C. the selected drop zone must not survive a match ------------------
  clean();
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  g.airdrop.setLandingTarget(ZONE.x, ZONE.z);
  out.targetSet = snap();
  g.menu.action('leave');
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  out.targetAfterNewMatch = snap();

  // ---- D. a full descent with a selected drop zone -------------------------
  // The realistic flow: the player marks a zone on the tactical map, the C-130 flies towards it
  // and the player jumps when the HUD distance readout gets small.
  clean();
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  g.airdrop.setLandingTarget(ZONE.x, ZONE.z);
  out.jumped = null;
  out.exitVy = null;
  const planeDist = () => {
    const p = g.airdrop.flightPhys?.position;
    return p ? Math.hypot(p.x - ZONE.x, p.z - ZONE.z) : Infinity;
  };
  step(150, 1 / 30, () => planeDist() < 120);
  out.aircraftDistanceToZone = +planeDist().toFixed(0);
  try {
    out.jumped = g.airdrop.jump();
    out.exitVy = +g.player.velocity.y.toFixed(2);
  } catch (e) { out.landingError = String(e?.message || e); }
  step(1 / 30);
  out.vyAfterOneFrame = +g.player.velocity.y.toFixed(2);
  step(90, 1 / 30, () => !g.airdrop?.active && g.airdrop?.phase === 'idle');
  out.landing = snap();
  out.landing.distanceToTarget = out.landing.target
    ? +Math.hypot(out.landing.x - out.landing.target.x, out.landing.z - out.landing.target.z).toFixed(1)
    : null;
  out.landing.fellOutOfWorld = out.landing.y < -20;
  out.landing.overWater = (() => {
    const s = g.level?.sampleGround?.(out.landing.x, out.landing.z);
    return s ? s.surface : null;
  })();

  // ---- E. the HUD banner must not label the alive count "DEPLOYED" ---------
  out.banner = (() => {
    const el = document.querySelector('.ad-plane-banner');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
  })();
<<<<<<< Updated upstream

  // ---- F. the "Airdrop Warzone" map needs its own insertion corridor ------
  // The map is 340 x 320 m; the built-in corridor was sized for the 1.2 km Ashfall island and
  // flew completely outside it, so a player who jumped out fell into the void and died.
  clean();
  g.startMatch('ffa', 'airdrop');
  step(0.5);
  const airdropBounds = g.level?.getMapBounds?.('airdrop')
    || { minX: -60, maxX: 280, minZ: -160, maxZ: 160 };
  out.airdropBounds = airdropBounds;
  out.airdropCorridor = g.airdrop.getFlightPath().map((p) => ({ x: Math.round(p.x), z: Math.round(p.z) }));
  out.airdropCorridorInside = out.airdropCorridor.every((p) => p.x >= airdropBounds.minX && p.x <= airdropBounds.maxX
    && p.z >= airdropBounds.minZ && p.z <= airdropBounds.maxZ);
  out.airdropLandingError = null;
  try { g.airdrop.jump(); } catch (e) { out.airdropLandingError = String(e?.message || e); }
  step(150, 1 / 30, () => !g.airdrop?.active && g.airdrop?.phase === 'idle');
  out.airdropLanding = snap();
  out.airdropLanding.fellOutOfWorld = out.airdropLanding.y < -20;
=======
>>>>>>> Stashed changes

  return out;
});

let fail = 0;
const check = (name, cond, detail) => { if (cond) console.log('PASS', name, detail ?? ''); else { fail++; console.log('FAIL', name, detail ?? ''); } };

check('jumping out of the aircraft does not throw',
  results.jumpError === null && results.afterJump?.phase === 'freefall',
  JSON.stringify({ error: results.jumpError, phase: results.afterJump?.phase }));

check('a Battle Royale match starts the insertion (player aboard the aircraft)',
  results.inAircraft?.active === true && results.inAircraft?.phase === 'aircraft' && results.inAircraft?.y > 80,
  JSON.stringify(results.inAircraft));

check('leaving the match ends the insertion',
  results.afterLeave?.active === false && results.afterLeave?.phase === 'idle',
  JSON.stringify(results.afterLeave));

check('a TDM match is not hijacked by a stale insertion',
  results.afterTdm?.active === false && results.afterTdm?.y < 10,
  JSON.stringify(results.afterTdm));

check('leaving mid-freefall also ends the insertion',
  results.afterFreefallLeave?.active === false && results.afterFreefallLeave?.y < 10,
  JSON.stringify(results.afterFreefallLeave));

check('the drop zone from the previous match does not survive',
  results.targetSet?.target !== null && results.targetAfterNewMatch?.target === null,
  JSON.stringify({ set: results.targetSet?.target, next: results.targetAfterNewMatch?.target }));

check('the player lands on solid ground, not in the void',
  results.landing?.fellOutOfWorld === false && results.landing?.y > -5
    && results.landing?.x > results.bounds.minX && results.landing?.x < results.bounds.maxX
    && results.landing?.z > results.bounds.minZ && results.landing?.z < results.bounds.maxZ,
  JSON.stringify({ landing: results.landing, bounds: results.bounds }));

check('the C-130 flies to the selected drop zone (<= 150 m)',
  results.aircraftDistanceToZone <= 150,
  JSON.stringify({ distance: results.aircraftDistanceToZone }));

check('the landing is near the selected drop zone (<= 45 m)',
  results.landing?.distanceToTarget !== null && results.landing?.distanceToTarget <= 45,
  JSON.stringify({ distance: results.landing?.distanceToTarget, landed: results.landing }));

check('leaving the aircraft does not also fire the ground jump',
  typeof results.exitVy === 'number' && results.exitVy <= 0 && results.vyAfterOneFrame <= 0,
  JSON.stringify({ exitVy: results.exitVy, nextFrameVy: results.vyAfterOneFrame }));

check('the HUD banner does not label the alive count "DEPLOYED"',
  results.banner !== null && !/DEPLOYED/.test(results.banner),
  JSON.stringify(results.banner));
<<<<<<< Updated upstream

check('the insertion corridor stays inside the Airdrop Warzone',
  results.airdropCorridorInside === true,
  JSON.stringify({ corridor: results.airdropCorridor, bounds: results.airdropBounds }));

check('a jump on the Airdrop Warzone lands on the map, not in the void',
  results.airdropLandingError === null && results.airdropLanding?.fellOutOfWorld === false
    && results.airdropLanding?.y > -5
    && results.airdropLanding?.x >= results.airdropBounds.minX && results.airdropLanding?.x <= results.airdropBounds.maxX
    && results.airdropLanding?.z >= results.airdropBounds.minZ && results.airdropLanding?.z <= results.airdropBounds.maxZ,
  JSON.stringify({ landing: results.airdropLanding, bounds: results.airdropBounds }));
=======
>>>>>>> Stashed changes

const realErrors = errors.filter((e) => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat|net::|Failed to load resource/i.test(e));
check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 6)));

check('no exceptions thrown during the insertion (jump / deploy / touchdown)',
  (results.frameErrors?.length ?? 0) === 0,
  JSON.stringify(results.frameErrors));

console.log(fail === 0 ? '\nALL AIRDROP TESTS PASS' : `\n${fail} FAILURES`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
