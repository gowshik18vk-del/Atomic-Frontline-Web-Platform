import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const outDir = new URL('../../artifacts/ashfall-qa/', import.meta.url);
const outPath = fileURLToPath(outDir);
const url = process.env.AF_URL || 'http://127.0.0.1:5173/';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], warnings = [];
page.on('console', (m) => (m.type() === 'error' ? errors : m.type() === 'warning' ? warnings : []).push(m.text().slice(0, 400)));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.stack || e.message}`.slice(0, 800)));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} · ${r.failure()?.errorText}`));

await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.level, null, { timeout: 300000 });
await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 90000 });
const hasMapChooser = await page.locator('[data-choose-map="ashfall"]').count();
let lobby;
if (!hasMapChooser) {
  await page.locator('[data-act-guest="play"]').click();
  await page.waitForSelector('[data-choose-map="ashfall"]', { timeout: 15000 });
}
await page.locator('[data-choose-map="ashfall"]').evaluate((button) => button.click());
lobby = await page.evaluate(() => ({
  selectedMap: window.__game.selectedMap,
  label: document.querySelector('.ff-mode-title')?.textContent,
  mapButtons: [...document.querySelectorAll('[data-choose-map]')].map((b) => `${b.dataset.chooseMap}:${b.textContent.trim().replace(/\s+/g, ' ')}`),
}));
await page.locator('.ff-start-btn').evaluate((button) => button.click());
await page.waitForFunction(() => window.__game?.started, null, { timeout: 30000 });

const started = await page.evaluate(() => {
  const g = window.__game;
  g.airdrop.active = true;
  g.airdrop.parachuteDeployed = true;
  return {
    selectedMap: g.selectedMap,
    activeMap: g.level.activeMap,
    mapGroupVisible: g.level.mapGroups.ashfall.visible,
    brSpawns: { red: g.level.spawns.ashfall[0].length, blue: g.level.spawns.ashfall[1].length, ffa: g.level.spawns.ashfall.ffa.length },
    colliderCount: g.physics.nColliders,
    ashfallMeshes: g.level.mapGroups.ashfall.children.length,
    ashfallProps: g.level.mapGroups.ashfall.children.filter((o) => o.isBatchedMesh).length,
    collisionProbe: (() => {
      const origin = new g.player.position.constructor(38, 1.5, -50);
      const hit = g.physics.raycast(origin, new g.player.position.constructor(0, 0, -1), 50);
      return hit ? { hit: true, distance: Number(hit.distance.toFixed(2)), surface: hit.data.surface } : { hit: false };
    })(),
    webgl: g.renderer.renderer.capabilities.isWebGL2,
  };
});
await page.waitForTimeout(800);

const positions = [
  ['transit-exchange', 110, -45, 0],
  ['civic-center', 110, -51, 0],
  ['memorial-hospital', 48, -52, Math.PI / 2],
  ['freight-terminal', 177, -43, 0],
  ['overpass-riverfront', 153, 41, Math.PI],
];
for (const [name, x, z, yaw] of positions) {
  await page.evaluate(([px, pz, pyaw]) => {
    const g = window.__game;
    g.level.setMap('ashfall');
    g.player.spawn(new g.player.position.constructor(px, 0, pz), pyaw);
  }, [x, z, yaw]);
  await page.waitForTimeout(850);
  await page.screenshot({ path: join(outPath, `${name}.png`) });
}

const metrics = await page.evaluate(async () => {
  let frames = 0;
  const start = performance.now();
  await new Promise((resolve) => {
    const tick = () => { frames++; if (frames < 180) requestAnimationFrame(tick); else resolve(); };
    requestAnimationFrame(tick);
  });
  const g = window.__game;
  return {
    fps180: Math.round(frames * 1000 / (performance.now() - start)),
    renderer: { calls: g.renderer.renderer.info.render.calls, triangles: g.renderer.renderer.info.render.triangles },
    memory: performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize, totalJSHeapSize: performance.memory.totalJSHeapSize } : null,
    activeMap: g.level.activeMap,
    playerPosition: g.player.position.toArray(),
  };
});
const report = { url, lobby, started, metrics, errors, warnings: warnings.slice(0, 20), screenshots: positions.map(([name]) => name + '.png') };
await writeFile(join(outPath, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
