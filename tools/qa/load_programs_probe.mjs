import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';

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
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu, null, { timeout: 300000 });
await page.waitForTimeout(2000);

const out = await page.evaluate(() => {
  const R = window.__game.renderer;
  const rr = R.renderer;
  const groups = new Map();
  let meshes = 0;
  const mats = new Set();
  for (const scene of [R.scene, R.viewScene]) {
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      meshes++;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        const p = rr.properties.get(m)?.currentProgram;
        const key = p ? (p.cacheKey || 'nokey') : 'NO_PROGRAM';
        const g = groups.get(key) || { n: 0, mats: [], name: p?.name || '?' };
        g.n++;
        if (g.mats.length < 6) g.mats.push(`${m.name || m.type}${m.map ? '+' : ''}${m.normalMap ? 'n' : ''}${m.roughnessMap ? 'r' : ''}${m.transparent ? 't' : ''}${m.alphaTest ? 'a' : ''}`);
        g.name = p?.name || g.name;
        groups.set(key, g);
      }
    });
  }
  const rows = [...groups.entries()].map(([k, g]) => ({ key: k.slice(0, 24), name: g.name, meshes: g.n, materials: g.mats.join(', ') }))
    .sort((a, b) => b.meshes - a.meshes);
  const shaderLens = (rr.info.programs || []).map((p) => {
    const gl = rr.getContext();
    const sh = gl.getAttachedShaders(p.program) || [];
    return sh.reduce((s, x) => s + (gl.getShaderSource(x) || '').length, 0);
  }).sort((a, b) => b - a);
  return {
    programs: rr.info.programs.length,
    distinctMaterials: mats.size,
    meshes,
    programGroups: rows.length,
    rows: rows.slice(0, 18),
    shaderChars: { max: shaderLens[0], median: shaderLens[Math.floor(shaderLens.length / 2)], min: shaderLens[shaderLens.length - 1] },
    marks: window.__perf?.marks ?? null,
  };
});
console.log(JSON.stringify(out, null, 2));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
