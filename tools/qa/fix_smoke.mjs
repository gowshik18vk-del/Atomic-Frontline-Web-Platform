// Regression smoke test for the bug-fix pass. Boots the real game in headless Chrome and exercises the
// previously-broken paths: Gun Game start, Duel wave corruption, bandage negative heal, first-person weapon
// switch, and the zone first-ring radius. Run: node tools/qa/fix_smoke.mjs (needs `vite preview` on :5173).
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

  // 4. Weapon switching must complete in the only supported (first-person) view.
  tryTest('fp_switch', () => {
    g.startMatch('tdm', 'dockyard');
    const inv1 = g.inventory[1]?.id;
    g.switchSlot(1);
    sim(0.6);
    return { slot: g.slot, current: g.currentWeapon?.id, inv1, holstering: g.viewmodel.holstering };
  });

  // 5. Movement input must move the capsule, and holding Shift must produce a clear speed increase.
  tryTest('movement', () => {
    g.startMatch('tdm', 'dockyard');
    const p = g.player;
    const start = p.position.clone();
    g.bots.forEach((b) => { b.alive = false; });
    let walkSpeed = 0;
    g.input.press('KeyW');
    sim(0.8, 1 / 30, () => { walkSpeed = Math.max(walkSpeed, Math.hypot(p.velocity.x, p.velocity.z)); });
    g.input.release('KeyW');
    const walkDistance = p.position.distanceTo(start);

    g.startMatch('tdm', 'dockyard');
    g.bots.forEach((b) => { b.alive = false; });
    let sprintSpeed = 0;
    g.input.press('KeyW'); g.input.press('ShiftLeft');
    sim(0.8, 1 / 30, () => { sprintSpeed = Math.max(sprintSpeed, Math.hypot(p.velocity.x, p.velocity.z)); });
    g.input.release('KeyW'); g.input.release('ShiftLeft');
    g.level.setMap('airdrop');
    const airdropIsolation = g.physics.mapColliders.every((e) => (e.collider.collisionGroups() !== 0) === (e.mapKey === 'airdrop'));
    g.level.setMap('dockyard');
    return { walkSpeed, sprintSpeed, walkDistance, airdropIsolation };
  });

  // Arrow keys share the same actions as WASD, without depending on the current view.
  tryTest('arrow_bindings', () => {
    g.input.press('ArrowUp');
    const forward = g.input.is('forward');
    g.input.release('ArrowUp');
    g.input.press('ArrowLeft');
    const left = g.input.is('left');
    g.input.release('ArrowLeft');
    return { forward, left };
  });

  // Dockyard is continuous TDM rather than round-based; verify movement also resumes after its respawn flow.
  tryTest('respawn_movement', () => {
    g.startMatch('tdm', 'dockyard');
    const p = g.player;
    g.bots.forEach((b) => { b.alive = false; });
    p.alive = false;
    g.respawnTimer = 0.01;
    g.input.press('Space');
    sim(1 / 30);
    g.input.release('Space');
    const respawned = p.alive;
    const start = p.position.clone();
    g.input.press('KeyW');
    sim(0.5);
    g.input.release('KeyW');
    return { respawned, moved: p.position.distanceTo(start) > 0.5 };
  });

  // 7. Zone first ring must actually shrink (it was a 160->160 no-op). The radius is map-dependent:
  //    Dockyard starts at 160 m, the Airdrop Warzone at 340 m, so assert the ratio, not a hard-coded 110.
  tryTest('zone', () => {
    g.startMatch('tdm', 'airdrop');
    const z = g.zoneCircle;
    return { active: z.active, currentRadius: z.currentRadius, targetRadius: z.targetRadius, phase: z.phase };
  });

  // 8. Grenade physics: a gentle toss must come to rest on the ground (no infinite micro-bounce / spin), stay
  //    finite, and still explode when the fuse burns out.
  tryTest('grenade', () => {
    g.startMatch('tdm', 'dockyard');
    const p = g.player;
    const from = p.position.clone(); from.y += 1.2;
    g.throwGrenade(p, from, null, 5.0); // long fuse so settling can be observed before detonation
    const gr = g.grenadeObjs[g.grenadeObjs.length - 1];
    gr.vel.set(0.3, 5, 0.3); gr.mesh.position.copy(from); // controlled gentle toss near the spawn
    sim(2.6);
    const pos = gr.mesh.position;
    const finite = Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z);
    const settled = gr.grounded === true;
    const speed = gr.vel.length();
    sim(3.0); // past the 5 s fuse
    return { settled, finite, speed: +speed.toFixed(3), exploded: g.grenadeObjs.length === 0 };
  });

  return out;
});

let fail = 0;
const check = (name, cond, detail) => { if (cond) console.log('PASS', name, detail ?? ''); else { fail++; console.log('FAIL', name, detail ?? ''); } };

check('gungame starts live', results.gungame?.state === 'live' && results.gungame?.started === true && !!results.gungame?.weapon, JSON.stringify(results.gungame));
check('duel stays 1v1 (no wave bots)', results.duel?.before === 1 && results.duel?.after === 1, JSON.stringify(results.duel));
// Regen pushes health to ~190 during the channel; the bandage must leave it there (> 150), not cap it down to 150.
check('bandage does not damage', results.bandage?.started === true && results.bandage?.damaged === false && results.bandage?.health > 150, JSON.stringify(results.bandage));
check('first-person weapon switch completes', results.fp_switch?.slot === 1 && results.fp_switch?.current === results.fp_switch?.inv1 && results.fp_switch?.holstering === false, JSON.stringify(results.fp_switch));
check('WASD movement and sprint speed', results.movement?.walkDistance > 0.5 && results.movement?.sprintSpeed > results.movement?.walkSpeed * 1.08, JSON.stringify(results.movement));
check('map collision switches with selected map', results.movement?.airdropIsolation === true, JSON.stringify(results.movement));
check('arrow keys map to movement', results.arrow_bindings?.forward === true && results.arrow_bindings?.left === true, JSON.stringify(results.arrow_bindings));
check('movement resumes after Dockyard respawn', results.respawn_movement?.respawned === true && results.respawn_movement?.moved === true, JSON.stringify(results.respawn_movement));
check('zone first ring shrinks', results.zone?.active === true && results.zone?.targetRadius > 0 && results.zone.targetRadius < results.zone.currentRadius * 0.8, JSON.stringify(results.zone));
check('grenade settles, stays finite, explodes', results.grenade?.finite === true && results.grenade?.settled === true && results.grenade?.speed < 0.6 && results.grenade?.exploded === true, JSON.stringify(results.grenade));

// Console errors: ignore benign favicon / audio-autoplay / WebGL perf warnings, flag real ones.
const realErrors = errors.filter(e => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat/i.test(e));
check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 8)));

console.log(fail === 0 ? '\nALL FIX SMOKE TESTS PASS' : `\n${fail} FAILURES`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
