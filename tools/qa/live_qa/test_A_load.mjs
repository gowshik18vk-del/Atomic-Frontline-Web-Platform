import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT_DIR = 'tools/qa/live_qa/screenshots';
mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: [
      '--use-angle=d3d11',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion',
    ],
  });

  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: 'tools/qa/live_qa/videos', size: { width: 1280, height: 720 } }
  });
  const page = await ctx.newPage();

  const consoleLogs = [];
  const consoleErrors = [];
  const consoleWarnings = [];
  const pageErrors = [];

  page.on('console', msg => {
    const entry = `[${msg.type()}] ${msg.text()}`;
    consoleLogs.push(entry);
    if (msg.type() === 'error') consoleErrors.push(msg.text());
    if (msg.type() === 'warning') consoleWarnings.push(msg.text());
  });

  page.on('pageerror', err => {
    pageErrors.push(err.message + '\n' + (err.stack || ''));
  });

  console.log('--- TEST A: LOAD & 3 HARD REFRESHES ---');
  const targetUrl = 'https://atomic-frontline.vercel.app/';

  const loadRuns = [];

  for (let i = 1; i <= 4; i++) {
    const isRefresh = i > 1;
    console.log(`\nRun ${i}: ${isRefresh ? 'Hard Refresh #' + (i - 1) : 'Initial Load'}`);
    const runErrors = [];
    const runWarns = [];
    const runHandler = msg => {
      if (msg.type() === 'error') runErrors.push(msg.text());
      if (msg.type() === 'warning') runWarns.push(msg.text());
    };
    page.on('console', runHandler);

    const startTime = Date.now();
    let reach100Time = null;
    let lobbyOpenTime = null;

    if (!isRefresh) {
      await page.goto(targetUrl, { waitUntil: 'commit' });
    } else {
      await page.reload({ waitUntil: 'commit' });
    }

    // Monitor loading bar
    let reached100 = false;
    let lobbyReached = false;
    let tipFound = null;

    for (let t = 0; t < 60; t++) {
      const state = await page.evaluate(() => {
        const loadingEl = document.getElementById('loading');
        const fillEl = document.querySelector('.ff-loading-fill, .loading-fill, #loadingProgress');
        const textEl = document.querySelector('.ff-loading-tip, .loading-tip, #loadingTip, .loading-text');
        const hasGame = !!window.__game;
        const page = window.__game?.menu?.page;
        return {
          loadingVisible: loadingEl ? window.getComputedStyle(loadingEl).display !== 'none' : false,
          fillWidth: fillEl ? fillEl.style.width || fillEl.innerText : null,
          tipText: textEl ? textEl.innerText : null,
          hasGame,
          page,
          rawHTML: loadingEl ? loadingEl.innerHTML.slice(0, 300) : ''
        };
      });

      if (state.tipText && !tipFound) tipFound = state.tipText;

      if (!state.loadingVisible && (state.hasGame || state.page)) {
        if (!reached100) reach100Time = Date.now() - startTime;
        reached100 = true;
        lobbyReached = true;
        lobbyOpenTime = Date.now() - startTime;
        break;
      }
      await page.waitForTimeout(500);
    }

    await page.waitForTimeout(2000);
    const screenshotPath = `${OUT_DIR}/load_run_${i}.png`;
    await page.screenshot({ path: screenshotPath, fullPage: true });

    loadRuns.push({
      run: i,
      isRefresh,
      reached100,
      lobbyReached,
      loadDurationMs: lobbyOpenTime,
      tipText: tipFound,
      screenshot: screenshotPath,
      errors: [...runErrors],
      warnings: [...runWarns]
    });

    page.off('console', runHandler);
    console.log(`Run ${i} completed. Lobby reached: ${lobbyReached}, Duration: ${lobbyOpenTime}ms, Errors: ${runErrors.length}`);
  }

  // Check guest deploy if in login screen
  const isLoginPage = await page.evaluate(() => window.__game?.menu?.page === 'login');
  if (isLoginPage) {
    console.log('Login page detected, activating guest...');
    await page.evaluate(() => window.__game.menu.activateGuest('QA_TESTER_PRO'));
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${OUT_DIR}/load_guest_lobby.png`, fullPage: true });
  }

  await ctx.close();
  await browser.close();

  const report = {
    loadRuns,
    allErrors: consoleErrors,
    allWarnings: consoleWarnings,
    pageErrors
  };

  writeFileSync('tools/qa/live_qa/load_test_results.json', JSON.stringify(report, null, 2));
  console.log('Test A finished. Results written to tools/qa/live_qa/load_test_results.json');
}

run().catch(err => {
  console.error('Test A failed:', err);
  process.exit(1);
});
