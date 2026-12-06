// Why does changing graphics quality mid-match freeze for tens of seconds and then collapse to ~9 FPS?
// Reproduces the exact player path (settings -> quality button -> applySettings) and profiles the
// collapsed state so the recurring stall is named, not guessed.
// Run: node tools/qa/quality_switch_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/perf';
mkdirSync(OUT, { recursive: true });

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
    for (const e of list.getEntries()) if (e.duration >= 150) console.log(`[longtask] ${e.duration.toFixed(0)}ms @${(performance.now() / 1000).toFixed(1)}s`);
  });
  try { obs.observe({ entryTypes: ['longtask'] }); } catch { /* ignore */ }
});
const client = await ctx.newCDPSession(page);
await client.send('Profiler.enable');
await client.send('Profiler.setSamplingInterval', { interval: 250 });
const report = { stages: [] };

const state = () => page.evaluate(() => {
  const g = window.__game, R = g.renderer, r = R.renderer, s = g.settings;
  return {
    quality: s.quality, upscaling: s.upscaling, adaptiveLevel: s.adaptiveLevel,
    qualityAuto: s.qualityAuto, adaptiveQuality: s.adaptiveQuality, dynamicRes: s.dynamicRes,
    smAutoUpdate: r.shadowMap.autoUpdate, smNeedsUpdate: r.shadowMap.needsUpdate,
    shadowSize: [...R.scene.children].length ? R.features?.shadow : null,
    programs: r.info.programs?.length ?? null,
    drawCalls: r.info.render.calls, triangles: r.info.render.triangles,
    textures: r.info.memory.textures, geometries: r.info.memory.geometries,
    internal: R.internalSize, features: { ao: R.features?.ao, godRays: R.features?.godRays, shadow: R.features?.shadow, unify: R.features?.unify, viewDist: R.features?.viewDist, smaa: R.features?.smaa },
    bench: R.bench ? { ...R.bench } : null,
  };
});

const fpsFor = (ms) => page.evaluate(async (sampleMs) => {
  const frames = [];
  const t0 = performance.now();
  let last = t0;
  await new Promise((resolve) => {
    const tick = (t) => { frames.push(t - last); last = t; if (t - t0 >= sampleMs) resolve(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  frames.sort((a, b) => a - b);
  const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  return { frames: frames.length, fps: +(1000 / avg).toFixed(1), avgMs: +avg.toFixed(2), p90: +frames[Math.floor(frames.length * 0.9)].toFixed(1), worst: +frames.at(-1).toFixed(1) };
}, ms);

const profileFor = async (label, ms) => {
  await client.send('Profiler.start');
  const stats = await fpsFor(ms);
  const { profile: p } = await client.send('Profiler.stop');
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const self = new Map();
  p.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (p.timeDeltas[i] || 0)));
  const hot = [...self.entries()].map(([id, us]) => {
    const f = byId.get(id)?.callFrame || {};
    return { ms: +(us / 1000).toFixed(1), fn: f.functionName || '(anon)', url: (f.url || '').replace(/^.*\//, '').slice(0, 60), line: (f.lineNumber ?? -1) + 1 };
  }).filter((x) => x.ms > 20 && !['(idle)', '(program)', '(garbage collector)'].includes(x.fn)).sort((a, b) => b.ms - a.ms).slice(0, 20);
  report.stages.push({ label, stats, hot, state: await state() });
  console.log(`\n=== ${label} === fps=${stats.fps} avg=${stats.avgMs}ms p90=${stats.p90} worst=${stats.worst}`);
  console.log('state:', JSON.stringify(report.stages.at(-1).state));
  console.log('TOP CPU:');
  for (const h of hot.slice(0, 14)) console.log(`  ${h.ms}ms ${h.fn} ${h.url}:${h.line}`);
};

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { window.__game.selectedMap = 'dockyard'; window.__game.menu.action('tdm'); });
  await page.waitForTimeout(8000);

  await profileFor('A: match before any change', 8000);

  // The exact player path: pick Low in settings.
  console.log('\n=== switching to Low (player path) ===');
  const t0 = Date.now();
  await page.evaluate(() => { const g = window.__game; g.settings.quality = 0; g.settings.upscaling = 'performance'; g.renderer.applySettings(); })
    .catch((e) => console.log('applySettings failed:', String(e).slice(0, 120)));
  console.log(`applySettings returned in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await page.waitForTimeout(3000);
  await profileFor('B: match after switching to Low', 10000);
  await profileFor('C: Low, settled (10s later)', 10000);

  // Back to auto (what the player would also try).
  console.log('\n=== restoring auto quality ===');
  await page.evaluate(() => { const g = window.__game; g.renderer.autoQuality(); g.renderer.applySettings(); });
  await page.waitForTimeout(3000);
  await profileFor('D: match after restoring auto', 10000);

  await page.screenshot({ path: `${OUT}/collapsed.png` }).catch(() => {});
} catch (e) {
  report.fatal = String(e?.message || e);
  console.log('FATAL', report.fatal);
} finally {
  await browser.close();
}
writeFileSync(`${OUT}/quality-switch-report.json`, JSON.stringify(report, null, 2));
console.log('\nReport: tools/qa/shots/perf/quality-switch-report.json');
