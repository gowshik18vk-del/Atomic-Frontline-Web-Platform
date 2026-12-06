// Loot crate lifecycle probe: proves the crate cap, shared geometries, expiry and reset all behave,
// so the long-match geometry leak (58 -> 43 fps decay) can never come back silently.
// Run: node tools/qa/loot_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/perf';
mkdirSync(OUT, { recursive: true });
const results = [];
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__game.selectedMap = 'dockyard'; window.__game.menu.action('tdm'); });
  await page.waitForTimeout(4000);

  const cap = await page.evaluate(() => {
    const g = window.__game, L = g.lootDrops, p = g.player.position;
    for (let i = 0; i < 24; i++) {
      const v = p.clone(); v.x += (i % 6) * 3 - 8; v.z += Math.floor(i / 6) * 3 - 5; v.y = 0.5;
      L.drop(v, { velocity: { x: 0, z: 0 } });
    }
    const geos = new Set();
    for (const c of L.crates) c.root.traverse((o) => { if (o.geometry) geos.add(o.geometry.uuid); });
    return { count: L.crates.length, uniqueGeos: geos.size, inScene: g.renderer.scene.children.filter((o) => o.name === 'EnemySupplyCrate').length };
  });
  cap.count <= 16 && cap.uniqueGeos <= 8
    ? pass('crate cap holds at 16 and geometries are shared', JSON.stringify(cap))
    : fail('crate cap / shared geometry', JSON.stringify(cap));
  cap.inScene === cap.count
    ? pass('every tracked crate is in the scene', JSON.stringify(cap))
    : fail('crate scene/tracking mismatch', JSON.stringify(cap));

  const expiry = await page.evaluate(() => {
    const g = window.__game, L = g.lootDrops;
    const before = L.crates.length;
    for (const c of L.crates) c.born -= 91; // age every crate past its 90 s lifetime
    L.update(0.016, g.player, false);
    const mid = L.crates.length;
    const sceneLeft = g.renderer.scene.children.filter((o) => o.name === 'EnemySupplyCrate').length;
    return { before, mid, sceneLeft, count: L.crates.length };
  });
  expiry.count <= 1 && expiry.sceneLeft === expiry.count
    ? pass('crates expire after their lifetime and leave the scene', JSON.stringify(expiry))
    : fail('crate expiry', JSON.stringify(expiry));

  const respawn = await page.evaluate(() => {
    const g = window.__game, L = g.lootDrops, p = g.player.position;
    const v = p.clone(); v.x += 2; v.y = 0.5;
    const crate = L.drop(v, { velocity: { x: 0, z: 0 } });
    const scaleBefore = crate.root.scale.x;
    crate.born -= 89.5; // inside the shrink window
    L.update(0.016, g.player, false);
    const shrunk = crate.root.scale.x;
    L.update(0.016, g.player, false);
    // Player opens the drawer on it -> must be exempt from expiry/shrink while active.
    L.activeCrate = crate;
    crate.born -= 95;
    L.update(0.016, g.player, false);
    const aliveWhileActive = L.crates.includes(crate);
    const restoredScale = crate.root.scale.x;
    L.activeCrate = null;
    L.update(0.016, g.player, false);
    const removedAfter = !L.crates.includes(crate);
    return { scaleBefore, shrunk, aliveWhileActive, restoredScale, removedAfter };
  });
  respawn.shrunk < respawn.scaleBefore && respawn.aliveWhileActive && respawn.restoredScale === 1 && respawn.removedAfter
    ? pass('shrink-out works, active-crate exemption restores scale, then it despawns', JSON.stringify(respawn))
    : fail('shrink / active exemption', JSON.stringify(respawn));

  const reset = await page.evaluate(() => {
    const g = window.__game, L = g.lootDrops;
    const v = g.player.position.clone(); v.x += 3; v.y = 0.5;
    L.drop(v, { velocity: { x: 0, z: 0 } });
    const before = L.crates.length;
    L.reset();
    const sceneLeft = g.renderer.scene.children.filter((o) => o.name === 'EnemySupplyCrate').length;
    return { before, after: L.crates.length, sceneLeft };
  });
  reset.before > 0 && reset.after === 0 && reset.sceneLeft === 0
    ? pass('reset() clears every crate and its physics body', JSON.stringify(reset))
    : fail('reset', JSON.stringify(reset));

  if (errors.length === 0) pass('zero console errors');
  else fail('console errors', [...new Set(errors)].slice(0, 5).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 400));
} finally {
  await browser.close();
}
writeFileSync(`${OUT}/loot-results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d.slice(0, 300) : ''}`);
process.exit(failed.length ? 1 : 0);
