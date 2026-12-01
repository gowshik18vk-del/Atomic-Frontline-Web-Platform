// Broad UI/match error sweep: every menu page, every mode start, pause/leave, post-match.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/sweep';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion']});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
const failed = [];
const badResponses = [];
const steps = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push({ step: currentStep, text: m.text().slice(0, 500) }); });
page.on('pageerror', (e) => errors.push({ step: currentStep, text: 'pageerror: ' + (e.stack || e.message).slice(0, 900) }));
page.on('requestfailed', (r) => failed.push({ step: currentStep, url: r.url().slice(0, 220), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) badResponses.push({ step: currentStep, url: r.url().slice(0, 220), status: r.status() }); });

let currentStep = 'boot';
await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(2000);
await page.evaluate(() => { const g = window.__game; try { g.renderer.autoQuality?.(); } catch {} g.menu.action('home'); });
await page.waitForTimeout(800);

const info = async () => page.evaluate(() => {
  const g = window.__game;
  return {
    menuOpen: g.menu?.isOpen, menuPage: g.menu?.page,
    started: g.started, paused: g.paused, matchState: g.match?.state,
    endCard: !!document.querySelector('.match-end-overlay'),
    cam: g.renderer?.camera?.position?.toArray?.().map((v) => +v.toFixed(1)),
    lobbyVisible: g.lobby?.group?.visible,
  };
});

async function step(name, fn, shot = true) {
  currentStep = name;
  await fn();
  await page.waitForTimeout(900);
  if (shot) await page.screenshot({ path: `${OUT}/${name}.png` });
  steps.push({ name, ...(await info()) });
}

await step('menu-home', async () => {});
await step('menu-settings', () => page.evaluate(() => window.__game.menu.action('settings')));
await step('menu-controls', () => page.evaluate(() => window.__game.menu.action('controls')));
await step('menu-gunsmith', () => page.evaluate(() => window.__game.menu.action('gunsmith')));
await step('menu-events', () => page.evaluate(() => window.__game.menu.action('events')));
await step('menu-social', () => page.evaluate(() => window.__game.menu.action('social')));
await step('menu-credits', () => page.evaluate(() => window.__game.menu.action('credits')));
await step('menu-home-2', () => page.evaluate(() => window.__game.menu.action('home')));

async function startMode(mode, map) {
  await step(`start-${mode}`, async () => {
    await page.evaluate(([mode, map]) => {
      const g = window.__game;
      g.selectedMap = map;
      g.menu.action(mode);
    }, [mode, map]);
    await page.waitForTimeout(1800);
    await page.mouse.move(640, 400);
    await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
    await page.waitForTimeout(400);
  });
}

await startMode('tdm', 'dockyard');
await startMode('strike-squad', 'dockyard');
await startMode('ffa', 'airdrop');

// Pause menu open/close, then leave to lobby.
await step('pause-open', async () => {
  await page.evaluate(() => { const g = window.__game; g.paused = true; g.input.unlock(); g.menu.open(true); });
});
await step('pause-leave', async () => {
  await page.evaluate(() => window.__game.menu.action('leave'));
  await page.waitForTimeout(800);
});

// Fresh match then force the end card and return to lobby.
currentStep = 'post-match';
await page.evaluate(() => { const g = window.__game; g.selectedMap = 'dockyard'; g.menu.action('tdm'); });
await page.waitForTimeout(2200);
await page.evaluate(() => window.__game.match.end('VICTORY'));
await page.waitForTimeout(3800);
await page.screenshot({ path: `${OUT}/postmatch-card.png` });
const card = await page.evaluate(() => {
  const el = document.querySelector('.match-end-overlay');
  const btn = el?.querySelector('[data-act="home"]');
  const r = btn?.getBoundingClientRect();
  const top = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
  return { present: !!el, buttonRect: r ? [r.x, r.y, r.width, r.height] : null, topElement: top?.className || top?.id || top?.tagName };
});
await page.evaluate(() => document.querySelector('.match-end-overlay [data-act="home"]')?.click());
await page.waitForTimeout(1400);
await page.screenshot({ path: `${OUT}/postmatch-lobby.png` });
const afterLobby = await info();

const result = {
  steps,
  card,
  afterLobby,
  errorCount: errors.length,
  errors,
  failed: failed.filter((f) => !/atomic-frontline-loading\.mp4/.test(f.url)),
  badResponses,
};
writeFileSync(`${OUT}/sweep.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
