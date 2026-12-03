// Minimal boot diagnostic: loads the page and reports console + page errors.
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 400)}`));
page.on('pageerror', (e) => logs.push(`PAGEERROR ${String(e.stack || e.message).slice(0, 900)}`));
page.on('requestfailed', (r) => logs.push(`REQFAIL ${r.url()} ${r.failure()?.errorText}`));

await page.goto(process.argv[2] || 'http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForTimeout(45000);

const state = await page.evaluate(() => ({
  hasGame: !!window.__game,
  hasMenu: !!window.__game?.menu,
  hasRenderer: !!window.__game?.renderer,
  loading: !!document.getElementById('loading'),
  loadingText: document.getElementById('loading')?.innerText?.slice(0, 400) || '',
  bodyText: document.body.innerText.slice(0, 300),
}));
console.log('STATE', JSON.stringify(state, null, 2));
console.log('--- logs ---');
for (const l of logs.filter((x) => !/GL_INVALID|WebGL-0x/.test(x)).slice(0, 30)) console.log(l);
await browser.close();
