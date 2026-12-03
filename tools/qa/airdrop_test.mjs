// Regression tests for the Battle Royale insertion (C-130 / skydive / parachute) state machine.
//
// December 2026 audit of the merged "C-130 insertion, skydive/parachute flow" feature:
//
//  A. `Airdrop.cancel()` is only ever called from inside `Airdrop.update()` (when the player dies
//     mid-descent). Nothing cancels the insertion when a match is *left* or *ends* while the player
//     is still aboard the aircraft, so `airdrop.active` stays true across matches:
//       * `Game.spawnPlayer()` sees `!this.airdrop?.active === false` and skips `startDrop()`, so
//         the new match starts without an insertion ...
//       * ... but the game loop still calls `airdrop.update(dt)`, which is still in the 'aircraft'
//         phase. `_updateAircraft()` then writes the player's transform to the flying aircraft, and
//         Game.js suppresses the normal player controller while `ad.phase === 'aircraft'` — so the
//         player is stuck riding a C-130 in the middle of a match that never asked for one.
//
//  B. The selected tactical drop zone does not survive into the next match (`startDrop()` only
//     overwrites the target when one is passed, and `Game.spawnPlayer()` passes none).
//
//  C. The touchdown is not constrained to the island. The ocean has no collider, so a landing
//     outside the ground box drops the player into the void (fall-damage death below the map).
//
//  D. The drop zone the player selects on the tactical map is ignored: the exit keeps the
//     aircraft's horizontal speed through the whole free fall, so the landing ends up ~100 m
//     downrange of the marker.
//
// Run: node tools/qa/airdrop_test.mjs [url]   (needs a preview server; defaults to :5173)
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://127.0.0.1:5173/';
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
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });

const results = await page.evaluate(() => {
  const g = window.__game;
  const out = {};

  // No-render simulator that can stop early (mirrors tools/qa/fix_smoke.mjs).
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
    grounded: g.player.grounded,
    started: g.started,
    state: g.match.state,
    mode: g.mode?.key ?? null,
    map: g.selectedMap,
    target: g.airdrop?.landingTarget ? { x: g.airdrop.landingTarget.x, z: g.airdrop.landingTarget.z } : null,
  });

  // ---- A. the insertion must not survive a match boundary -------------------
  g.menu?.close?.();
  g.startMatch('br-solo', 'ashfall');
  step(0.4);
  out.inAircraft = snap();

  g.menu.action('leave');
  out.afterLeave = snap();

  g.startMatch('tdm', 'dockyard');
  step(0.5);
  out.afterTdm = snap();

  g.startMatch('br-solo', 'ashfall');
  step(0.5);
  out.afterSecondBr = snap();

  // Leaving mid-free fall must not leak either.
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

  // ---- B. the selected drop zone must not survive a match ------------------
  g.startMatch('br-solo', 'ashfall');
  step(0.3);
  g.airdrop.setLandingTarget(110, 16); // Northstar Airport
  out.targetSet = snap();
  g.menu.action('leave');
  g.startMatch('br-solo', 'ashfall');
  step(0.3);
  out.targetAfterNewMatch = snap();

  // ---- C/D. a full descent with a selected drop zone -----------------------
  g.airdrop.setLandingTarget(110, 16);
  let jumped = false;
  try { jumped = g.airdrop.jump(); } catch (e) { out.landingError = String(e?.message || e); }
  step(60, 1 / 30, () => !g.airdrop?.active && g.airdrop?.phase === 'idle');
  out.landing = snap();
  out.landing.jumped = jumped;
  out.landing.distanceToTarget = out.landing.target
    ? +Math.hypot(out.landing.x - out.landing.target.x, out.landing.z - out.landing.target.z).toFixed(1)
    : null;
  out.landing.fellOutOfWorld = out.landing.y < -20;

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

check('a Battle Royale match still gets its own insertion after a previous one',
  results.afterSecondBr?.active === true && results.afterSecondBr?.phase === 'aircraft' && results.afterSecondBr?.y > 80,
  JSON.stringify(results.afterSecondBr));

check('leaving mid-freefall also ends the insertion',
  results.afterFreefallLeave?.active === false && results.afterFreefallLeave?.y < 10,
  JSON.stringify(results.afterFreefallLeave));

check('the drop zone from the previous match does not survive',
  results.targetSet?.target !== null && results.targetAfterNewMatch?.target === null,
  JSON.stringify({ set: results.targetSet?.target, next: results.targetAfterNewMatch?.target }));

check('the player lands on the island, not in the void',
  results.landing?.fellOutOfWorld === false && results.landing?.y > -5
    && results.landing?.x > -70 && results.landing?.x < 290 && results.landing?.z > -170 && results.landing?.z < 170,
  JSON.stringify(results.landing));

check('the landing is near the selected drop zone (<= 45 m)',
  results.landing?.distanceToTarget !== null && results.landing?.distanceToTarget <= 45,
  JSON.stringify({ distance: results.landing?.distanceToTarget }));

const realErrors = errors.filter((e) => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat|net::|Failed to load resource/i.test(e));
check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 6)));

check('no exceptions thrown during the insertion (jump / deploy / touchdown)',
  (results.frameErrors?.length ?? 0) === 0,
  JSON.stringify(results.frameErrors));

console.log(fail === 0 ? '\nALL AIRDROP TESTS PASS' : `\n${fail} FAILURES`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
