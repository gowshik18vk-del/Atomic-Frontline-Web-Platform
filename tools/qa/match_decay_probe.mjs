// Does a match get slower purely by running? Samples FPS + GPU counters + scene composition every
// 12s for ~2 minutes with NO settings changes, to separate "FX accumulation" from "settings leak".
// Run: node tools/qa/match_decay_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/perf';
mkdirSync(OUT, { recursive: true });
const ROUNDS = Number(process.env.DECAY_ROUNDS || 10);

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch { /* ignore */ }
  const obs = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.duration >= 300) console.log(`[longtask] ${e.duration.toFixed(0)}ms @${(performance.now() / 1000).toFixed(1)}s`);
  });
  try { obs.observe({ entryTypes: ['longtask'] }); } catch { /* ignore */ }
});
const samples = [];
try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__game.selectedMap = 'dockyard'; window.__game.menu.action('tdm'); });
  await page.waitForTimeout(6000);

  for (let i = 0; i < ROUNDS; i++) {
    const s = await page.evaluate(async (ms) => {
      const g = window.__game, R = g.renderer, r = R.renderer;
      const counts = { mesh: 0, points: 0, sprite: 0, light: 0, line: 0 };
      const geoIds = new Set(), matIds = new Set();
      R.scene.traverse((o) => {
        if (o.isMesh) counts.mesh++;
        else if (o.isPoints) counts.points++;
        else if (o.isSprite) counts.sprite++;
        else if (o.isLight) counts.light++;
        else if (o.isLine) counts.line++;
        if (o.geometry) geoIds.add(o.geometry.uuid);
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mats) matIds.add(m.uuid);
      });
      const frames = [];
      const t0 = performance.now();
      let last = t0;
      await new Promise((resolve) => {
        const tick = (t) => { frames.push(t - last); last = t; if (t - t0 >= ms) resolve(); else requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      frames.sort((a, b) => a - b);
      const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
      return {
        fps: +(1000 / avg).toFixed(1), avgMs: +avg.toFixed(2),
        p90: +frames[Math.floor(frames.length * 0.9)].toFixed(1), worst: +frames.at(-1).toFixed(1),
        draws: r.info.render.calls, tris: r.info.render.triangles,
        textures: r.info.memory.textures, geometries: r.info.memory.geometries,
        programs: r.info.programs?.length ?? null,
        sceneMeshes: counts.mesh, points: counts.points, sprites: counts.sprite, lights: counts.light,
        uniqueGeos: geoIds.size, uniqueMats: matIds.size,
        decals: g.effects?.decals?.length ?? g.effects?.decalCount ?? null,
        casings: g.effects?.casings?.length ?? null,
        particles: g.effects?.particles?.length ?? null,
        tracers: g.effects?.tracers?.length ?? null,
        actors: g.actors?.length ?? null, bots: g.bots?.length ?? null,
        heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      };
    }, 5000);
    samples.push({ t: +(i * 12 + 6).toFixed(0), ...s });
    console.log(`t+${String(s.t).padStart(3)}s fps=${String(s.fps).padStart(5)} avg=${String(s.avgMs).padStart(6)} p90=${String(s.p90).padStart(6)} draws=${String(s.draws).padStart(4)} tris=${String(s.tris).padStart(7)} tex=${String(s.textures).padStart(4)} geo=${String(s.geometries).padStart(4)} prog=${String(s.programs).padStart(4)} sceneMesh=${String(s.sceneMeshes).padStart(5)} pts=${String(s.points).padStart(4)} sprites=${String(s.sprites).padStart(4)} uGeo=${String(s.uniqueGeos).padStart(5)} uMat=${String(s.uniqueMats).padStart(4)} decals=${s.decals} casings=${s.casings} heap=${s.heapMB}`);
  }
  await page.screenshot({ path: `${OUT}/decay-end.png` }).catch(() => {});
} catch (e) {
  console.log('FATAL', String(e?.message || e).slice(0, 300));
} finally {
  await browser.close();
}
writeFileSync(`${OUT}/decay-report.json`, JSON.stringify(samples, null, 2));
console.log('\nReport: tools/qa/shots/perf/decay-report.json');
