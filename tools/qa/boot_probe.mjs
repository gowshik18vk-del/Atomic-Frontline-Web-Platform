import { chromium } from 'playwright';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
page.on('pageerror', e => errs.push('pageerror: ' + (e.stack || e.message).slice(0, 500)));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForTimeout(25000);
const state = await page.evaluate(() => ({
  hasGame: !!window.__game,
  hasRenderer: !!window.__game?.renderer,
  hasMenu: !!window.__game?.menu,
  hasMatch: !!window.__game?.match,
  loadingPresent: !!document.getElementById('loading'),
  stage: document.getElementById('loaderStageText')?.textContent || null,
  detail: document.getElementById('loaderStageDetail')?.textContent || null,
}));
console.log('STATE', JSON.stringify(state, null, 2));
console.log('ERRORS', JSON.stringify(errs.slice(0, 12), null, 2));
await browser.close();