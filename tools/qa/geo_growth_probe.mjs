// Names the leaker: which scene objects own geometries that did not exist at match start?
// Run: node tools/qa/geo_growth_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/perf';
mkdirSync(OUT, { recursive: true });
const WAIT_S = Number(process.env.GROWTH_WAIT_S || 100);

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
page.on('pageerror', (e) => console.log('pageerror:', String(e.message).slice(0, 200)));

// Snapshot: for every geometry uuid, the chain of object names that use it + root tag.
const snapshot = () => page.evaluate(() => {
  const map = {};
  const rootOf = (o) => {
    let r = o;
    while (r.parent && r.parent.type !== 'Scene') r = r.parent;
    return r;
  };
  window.__game.renderer.scene.traverse((o) => {
    const g = o.geometry;
    if (!g) return;
    const root = rootOf(o);
    const tag = root.name || root.type + ':' + String(root.children[0]?.name || '?').slice(0, 30);
    (map[g.uuid] ??= { tag, users: [] }).users.push(`${o.name || o.type}`);
  });
  return map;
});

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__game.selectedMap = 'dockyard'; window.__game.menu.action('tdm'); });
  await page.waitForTimeout(8000);
  const before = await snapshot();
  console.log(`baseline geometries in scene: ${Object.keys(before).length}`);
  await page.waitForTimeout(WAIT_S * 1000);
  const after = await snapshot();
  const fresh = Object.entries(after).filter(([uuid]) => !before[uuid]);
  console.log(`after ${WAIT_S}s: ${Object.keys(after).length} geometries, +${fresh.length} new`);
  const byTag = {};
  for (const [, info] of fresh) byTag[info.tag] = (byTag[info.tag] || 0) + 1;
  console.log('NEW GEOMETRIES BY ROOT:');
  for (const [tag, n] of Object.entries(byTag).sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${String(n).padStart(4)}  ${tag}`);
  const byUser = {};
  for (const [, info] of fresh) for (const u of info.users) {
    const key = u.replace(/\d+/g, '#');
    byUser[key] = (byUser[key] || 0) + 1;
  }
  console.log('NEW GEOMETRY USERS (deduped):');
  for (const [u, n] of Object.entries(byUser).sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${String(n).padStart(4)}  ${u}`);
  const gone = Object.keys(before).filter((uuid) => !after[uuid]).length;
  console.log(`geometries removed since baseline: ${gone}`);
  writeFileSync(`${OUT}/geo-growth.json`, JSON.stringify({ baseline: Object.keys(before).length, after: Object.keys(after).length, newByTag: byTag, newByUser: byUser, removed: gone }, null, 2));
} catch (e) {
  console.log('FATAL', String(e?.message || e).slice(0, 300));
} finally {
  await browser.close();
}
