// Isolated sprint test: is sprintSpeed actually lower than walkSpeed?
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });

const result = await page.evaluate(() => {
  const g = window.__game;
  const sim = (seconds, dt = 1 / 30, cb) => {
    const r = g.renderer.render; g.renderer.render = () => {};
    const wasPaused = g.paused; g.paused = false;
    const n = Math.max(1, Math.round(seconds / dt));
    try { for (let i = 0; i < n; i++) { cb?.(i * dt); g.update(dt); } } finally { g.renderer.render = r; g.paused = wasPaused; }
  };

  const measure = (pressKeys) => {
    g.startMatch('tdm', 'dockyard');
    const p = g.player;
    g.bots.forEach((b) => { b.alive = false; });
    // Wait for grounded
    sim(0.2);
    let maxSpeed = 0;
    pressKeys.forEach(k => g.input.press(k));
    sim(1.0, 1 / 30, () => { maxSpeed = Math.max(maxSpeed, Math.hypot(p.velocity.x, p.velocity.z)); });
    pressKeys.forEach(k => g.input.release(k));
    const grounded = p.grounded;
    const sprinting = p.sprinting;
    return { maxSpeed: +maxSpeed.toFixed(2), grounded, sprinting };
  };

  return {
    walk: measure(['KeyW']),
    sprint: measure(['KeyW', 'ShiftLeft']),
    MOVE: { walk: 4.6, sprint: 6.8 },
  };
});

console.log('RESULT', JSON.stringify(result, null, 2));
const walkOK = result.walk.maxSpeed > 2;
const sprintOK = result.sprint.maxSpeed > result.walk.maxSpeed * 1.08;
console.log('Walk > 2 m/s:', walkOK, '| Sprint > Walk:', sprintOK);
console.log(sprintOK ? '\nSPRINT WORKS CORRECTLY' : '\nSPRINT BUG: sprint is not faster than walk');
await browser.close();
process.exit(sprintOK ? 0 : 1);