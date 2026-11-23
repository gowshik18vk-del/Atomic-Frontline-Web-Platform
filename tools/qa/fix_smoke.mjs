// Regression smoke test for the bug-fix pass. Boots the real game in headless Chrome and exercises the
// previously-broken paths: Gun Game start, Duel wave corruption, bandage negative heal, third-person weapon
// switch, and the zone first-ring radius. Run: node tools/qa/fix_smoke.mjs  (needs `vite preview` on :5173).
import { chromium } from 'playwright';

const URL = 'http://127.0.0.1:5173/';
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
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer && window.__game?.match, null, { timeout: 180000 });

// Install a no-render simulator (mirrors tools/qa/suites/lib.js Q.sim).
await page.evaluate(() => {
  window.__sim = (seconds, dt = 1 / 30, cb) => {
    const g = window.__game; const r = g.renderer.render; g.renderer.render = () => {};
    const wasPaused = g.paused; g.paused = false;
    const n = Math.max(1, Math.round(seconds / dt));
    try { for (let i = 0; i < n; i++) { cb?.(i * dt); g.update(dt); } } finally { g.renderer.render = r; g.paused = wasPaused; }
  };
});

const results = await page.evaluate(() => {
  const g = window.__game, sim = window.__sim, out = {};
  const tryTest = (name, fn) => { try { out[name] = fn(); } catch (e) { out[name] = { error: String(e && e.message || e) }; } };

  // 1. Gun Game must start without throwing (old code passed the Game instance as the weapon id).
  tryTest('gungame', () => {
    g.menu?.close?.();
    g.startMatch('gungame', 'dockyard');
    sim(0.5);
    return { state: g.match.state, started: g.started, weapon: g.currentWeapon?.id, tier0: g.inventory[0]?.id };
  });

  // 2. Duel on Dockyard must stay 1v1 even after the rival dies (waves were spawning 7 bots).
  tryTest('duel', () => {
    g.startMatch('duel', 'dockyard');
    const before = g.bots.length;
    for (const b of g.bots) { b.alive = false; } // simulate killing the rival
    sim(6); // past the 4s wave cooldown
    return { before, after: g.bots.length, waveState: g.spawnManager?.waveState };
  });

  // 3. Bandage must never reduce health (regen during the channel used to make the heal negative).
  tryTest('bandage', () => {
    g.startMatch('tdm', 'dockyard');
    const p = g.player;
    p.health = 140; p.lastDamageTime = -99; p.alive = true; // regen active
    g.inventorySystem.supplies.bandage = 3;
    const started = g.inventorySystem.startUse('bandage');
    sim(2.6); // channel 2s + regen pushing health above 150
    return { started, health: Math.round(p.health), damaged: p.health < 140 };
  });

  // 4. Third-person weapon switch must complete (holster callback never ticked outside first person).
  tryTest('tps_switch', () => {
    g.startMatch('tdm', 'dockyard');
    g.setPerspective('second');
    const inv1 = g.inventory[1]?.id;
    g.switchSlot(1);
    sim(0.6);
    return { slot: g.slot, current: g.currentWeapon?.id, inv1, holstering: g.viewmodel.holstering };
  });

  // 5. Zone first ring must target 110m (was a 160->160 no-op).
  tryTest('zone', () => {
    g.startMatch('tdm', 'airdrop');
    const z = g.zoneCircle;
    return { active: z.active, currentRadius: z.currentRadius, targetRadius: z.targetRadius, phase: z.phase };
  });

  return out;
});

let fail = 0;
const check = (name, cond, detail) => { if (cond) console.log('PASS', name, detail ?? ''); else { fail++; console.log('FAIL', name, detail ?? ''); } };

check('gungame starts live', results.gungame?.state === 'live' && results.gungame?.started === true && !!results.gungame?.weapon, JSON.stringify(results.gungame));
check('duel stays 1v1 (no wave bots)', results.duel?.before === 1 && results.duel?.after === 1, JSON.stringify(results.duel));
// Regen pushes health to ~190 during the channel; the bandage must leave it there (> 150), not cap it down to 150.
check('bandage does not damage', results.bandage?.started === true && results.bandage?.damaged === false && results.bandage?.health > 150, JSON.stringify(results.bandage));
check('third-person switch completes', results.tps_switch?.slot === 1 && results.tps_switch?.current === results.tps_switch?.inv1 && results.tps_switch?.holstering === false, JSON.stringify(results.tps_switch));
check('zone first ring targets 110m', results.zone?.active === true && results.zone?.targetRadius === 110 && results.zone?.currentRadius === 160, JSON.stringify(results.zone));

// Console errors: ignore benign favicon / audio-autoplay / WebGL perf warnings, flag real ones.
const realErrors = errors.filter(e => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat/i.test(e));
check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 8)));

console.log(fail === 0 ? '\nALL FIX SMOKE TESTS PASS' : `\n${fail} FAILURES`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);