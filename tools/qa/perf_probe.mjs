// Performance probe: measures real frame times, draw calls, long tasks and CPU hotspots in the
// lobby and in a live match, so lag is fixed from evidence instead of guesses.
// Run: node tools/qa/perf_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/perf';
mkdirSync(OUT, { recursive: true });
const SAMPLE_MS = Number(process.env.PERF_SAMPLE_MS || 9000);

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
const stallLog = [];
// Measure like a real player: Renderer.autoQuality() skips applying its tier when navigator.webdriver
// is true, which would otherwise benchmark High + upscaling off on an integrated GPU.
await page.addInitScript(() => {
  try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch { /* ignore */ }
  // Stream long tasks to the harness: if the renderer dies mid-match the data is already outside the page.
  try {
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration >= 150) console.log(`[longtask] ${e.duration.toFixed(0)}ms @${(performance.now() / 1000).toFixed(1)}s`);
      }
    });
    obs.observe({ entryTypes: ['longtask'] });
  } catch { /* longtask unsupported */ }
});
page.on('console', (m) => {
  const t = m.text();
  if (t.startsWith('[longtask]')) { stallLog.push(t); console.log(t); }
});
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));
const client = await ctx.newCDPSession(page);
await client.send('Profiler.enable');
await client.send('Profiler.setSamplingInterval', { interval: 500 });

const report = { gpu: null, settings: null, stages: [], errors };

async function snapshot() {
  return page.evaluate(() => {
    const g = window.__game, R = g.renderer, r = R.renderer;
    return {
      quality: g.settings.quality,
      upscaling: g.settings.upscaling,
      renderScale: g.settings.renderScale,
      adaptiveLevel: g.settings.adaptiveLevel,
      pixelRatio: r.getPixelRatio(),
      internal: R.internalSize, output: R.outputSize,
      features: { ao: R.features?.ao, godRays: R.features?.godRays, shadow: R.features?.shadow, smaa: R.features?.smaa, viewDist: R.features?.viewDist },
      drawCalls: r.info.render.calls,
      triangles: r.info.render.triangles,
      geometries: r.info.memory.geometries,
      textures: r.info.memory.textures,
      programs: r.info.programs?.length ?? null,
      jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  });
}

// Samples frame times for SAMPLE_MS while optionally recording a CPU profile.
async function sample(label, { profile = false } = {}) {
  const before = await snapshot();
  if (profile) await client.send('Profiler.start');
  const stats = await page.evaluate(async (ms) => {
    const frames = [];
    const longTasks = [];
    let obs;
    try {
      obs = new PerformanceObserver((list) => { for (const e of list.getEntries()) longTasks.push(+e.duration.toFixed(1)); });
      obs.observe({ entryTypes: ['longtask'] });
    } catch { /* longtask unsupported */ }
    const t0 = performance.now();
    let last = t0;
    await new Promise((resolve) => {
      const tick = (t) => {
        frames.push(t - last);
        last = t;
        if (t - t0 >= ms) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    obs?.disconnect();
    frames.sort((a, b) => a - b);
    const pct = (p) => +frames[Math.min(frames.length - 1, Math.floor(frames.length * p))].toFixed(2);
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    return {
      frames: frames.length,
      fpsAvg: +(1000 / avg).toFixed(1),
      frameAvgMs: +avg.toFixed(2),
      p50: pct(0.5), p90: pct(0.9), p99: pct(0.99), worst: +frames.at(-1).toFixed(2),
      over33ms: frames.filter((f) => f > 33.3).length,
      over50ms: frames.filter((f) => f > 50).length,
      over100ms: frames.filter((f) => f > 100).length,
      longTasks: longTasks.sort((a, b) => b - a).slice(0, 10),
      longTaskTotalMs: +longTasks.reduce((a, b) => a + b, 0).toFixed(1),
    };
  }, SAMPLE_MS);
  let hot = null;
  if (profile) {
    const { profile: p } = await client.send('Profiler.stop');
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    const self = new Map();
    p.samples.forEach((id, i) => {
      const d = p.timeDeltas[i] || 0;
      self.set(id, (self.get(id) || 0) + d);
    });
    hot = [...self.entries()]
      .map(([id, us]) => {
        const n = byId.get(id);
        const f = n?.callFrame || {};
        return {
          ms: +(us / 1000).toFixed(1),
          fn: f.functionName || '(anonymous)',
          file: (f.url || '').replace(/^.*\/src\//, 'src/').split('?')[0],
          line: (f.lineNumber ?? -1) + 1,
        };
      })
      .filter((x) => x.ms > 5 && x.fn !== '(idle)' && x.fn !== '(program)')
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 25);
  }
  const after = await snapshot();
  const entry = { label, stats, before, after, hot };
  report.stages.push(entry);
  console.log(`\n=== ${label} ===`);
  console.log(`fps=${stats.fpsAvg} avg=${stats.frameAvgMs}ms p50=${stats.p50} p90=${stats.p90} p99=${stats.p99} worst=${stats.worst}`);
  console.log(`>33ms:${stats.over33ms} >50ms:${stats.over50ms} >100ms:${stats.over100ms} longTasks=${stats.longTasks.length} (${stats.longTaskTotalMs}ms)`);
  console.log(`quality=${after.quality} upscaling=${after.upscaling} scale=${after.renderScale} pr=${after.pixelRatio} draws=${after.drawCalls} tris=${after.triangles}`);
  if (hot) { console.log('TOP CPU (self ms):'); for (const h of hot.slice(0, 12)) console.log(`  ${h.ms}ms ${h.fn} ${h.file}:${h.line}`); }
  return entry;
}

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  report.gpu = await page.evaluate(() => {
    const r = window.__game.renderer.renderer;
    const gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : 'unknown',
      gpuInfo: window.__game.renderer.gpuInfo,
    };
  });
  report.settings = await snapshot();
  console.log('GPU', JSON.stringify(report.gpu.renderer));
  console.log('BOOT SETTINGS', JSON.stringify(report.settings));

  // ---------------------------------------------------------- lobby, as the user gets it
  await sample('lobby-default', { profile: true });

  // ---------------------------------------------------------- live match (TDM, dockyard)
  // Match start is where players report the worst hitching: measure the stall itself, not just the
  // steady-state FPS afterwards. Long tasks stream out via console so they survive a renderer death.
  console.log('\n=== match-start ===');
  await page.evaluate(() => {
    const g = window.__game;
    console.log('[longtask] MATCH START requested');
    g.selectedMap = 'dockyard';
    g.menu.action('tdm');
  });
  await page.waitForTimeout(20000);
  const alive = await page.evaluate(() => ({ started: window.__game?.started, quality: window.__game?.settings?.quality, upscaling: window.__game?.settings?.upscaling }))
    .catch((e) => ({ dead: String(e).slice(0, 120) }));
  console.log('after match start:', JSON.stringify(alive));
  report.matchStart = { alive, stalls: stallLog.slice() };

  if (!alive.dead) {
    await sample('match-default', { profile: true });

    // ---------------------------------------------------------- same match, forced Low + FSR Performance
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.quality = 0;
      g.settings.upscaling = 'performance';
      g.renderer.applySettings();
    });
    await page.waitForTimeout(1500);
    await sample('match-low');

    // ---------------------------------------------------------- back to auto quality
    await page.evaluate(() => { const g = window.__game; g.renderer.autoQuality(); g.renderer.applySettings(); });
    await page.waitForTimeout(1500);
    await sample('match-auto');

    await page.screenshot({ path: `${OUT}/match.png` }).catch(() => {});
  }
} catch (e) {
  report.fatal = String(e?.message || e);
  console.log('FATAL', report.fatal);
} finally {
  await browser.close();
}

report.errors = [...new Set(errors)];
writeFileSync(`${OUT}/perf-report.json`, JSON.stringify(report, null, 2));
console.log(`\nReport written to ${OUT}/perf-report.json; console errors: ${report.errors.length}`);
