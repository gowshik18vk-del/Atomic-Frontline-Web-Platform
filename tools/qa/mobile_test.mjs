/**
 * Mobile + Clash Squad QA.
 *
 * Guards the three regressions that made the phone build unplayable:
 *  1. the mobile render profile is actually applied (no AO/bloom/shadows, short draw distance);
 *  2. Battle Royale actor count is capped on phones;
 *  3. the Clash buy panel is reachable and tappable on a phone (touch layer must stand down) and the
 *     touch action grid has no overlapping buttons at portrait/landscape sizes.
 *
 * Run against a preview server:  node tools/qa/mobile_test.mjs http://127.0.0.1:5230/
 */
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://127.0.0.1:5230/';
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined);
const ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'];

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), headless: true, args: ARGS });

async function open(opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const isMobileCtx = !!(opts.isMobile || opts.userAgent?.includes('Mobile') || opts.userAgent?.includes('iPhone') || opts.userAgent?.includes('Android'));
  await page.addInitScript((mob) => {
    localStorage.setItem('atomicfrontline.guestMode', 'true');
    if (mob) {
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
    } else {
      window.atomicDesktop = { isDesktop: true };
    }
  }, isMobileCtx);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 240)));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  // Handle device selection modal if present (it appears once main.js finishes auth check)
  await page.waitForFunction(() => {
    const m = document.getElementById('deviceSelectModal');
    return !!(window.__game?.menu || (m && getComputedStyle(m).display !== 'none'));
  }, null, { timeout: 30000 });
  const modalVisible = await page.evaluate(() => {
    const m = document.getElementById('deviceSelectModal');
    return !!(m && getComputedStyle(m).display !== 'none');
  });
  if (modalVisible) {
    const isMobileUA = opts.userAgent?.includes('Mobile') || opts.userAgent?.includes('iPhone') || opts.userAgent?.includes('Android');
    const choice = isMobileUA ? 'mobile' : 'pc';
    await page.click(`[data-choice="${choice}"]`);
    await page.waitForFunction(() => !document.getElementById('deviceSelectModal'), null, { timeout: 10000 });
  }
  // Wait for game to initialize (menu + renderer exist) and loader to dismiss
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
  return { ctx, page, errors };
}

const rect = (el) => {
  const b = el.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height, top: b.top, bottom: b.bottom, left: b.left, right: b.right };
};
const overlaps = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) > 2
  && Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) > 2;
const inViewport = (r, vw, vh) => r.top >= -1 && r.left >= -1 && r.bottom <= vh + 1 && r.right <= vw + 1;

async function touchLayout(page, label) {
  const data = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#touchControls .touch-btn')]
      .filter((e) => e.offsetParent !== null);
    return {
      vw: innerWidth, vh: innerHeight,
      display: getComputedStyle(document.getElementById('touchControls')).display,
      buttons: els.map((e) => {
        const b = e.getBoundingClientRect();
        return { id: e.id, x: b.x, y: b.y, w: b.width, h: b.height, top: b.top, bottom: b.bottom, left: b.left, right: b.right };
      }),
    };
  });
  check(`${label}: touch layer visible`, data.display === 'block', `display=${data.display}`);
  const bad = [];
  for (let i = 0; i < data.buttons.length; i++) {
    if (!inViewport(data.buttons[i], data.vw, data.vh)) bad.push(`${data.buttons[i].id} out of viewport`);
    for (let j = i + 1; j < data.buttons.length; j++) {
      if (overlaps(data.buttons[i], data.buttons[j])) bad.push(`${data.buttons[i].id} ∩ ${data.buttons[j].id}`);
    }
  }
  check(`${label}: ${data.buttons.length} buttons inside viewport and non-overlapping`, bad.length === 0, bad.join(', '));
  return data;
}

/** The readouts must not sit under a thumb button or under each other. */
async function hudLayout(page, label) {
  const data = await page.evaluate(() => {
    const pick = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return { id, hidden: true };
      const r = el.getBoundingClientRect();
      return { id, hidden: false, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    return {
      vw: innerWidth, vh: innerHeight,
      blocks: ['health', 'ammo', 'minimap', 'quickSlots', 'score'].map(pick).filter(Boolean),
      fps: pick('fpsCounter'),
      buttons: [...document.querySelectorAll('#touchControls .touch-btn')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }),
    };
  });
  const bad = [];
  for (const b of data.blocks) {
    if (b.hidden) { bad.push(`${b.id} hidden`); continue; }
    if (!inViewport(b, data.vw, data.vh)) bad.push(`${b.id} out of viewport`);
    for (const btn of data.buttons) if (overlaps(b, btn)) bad.push(`${b.id} ∩ ${btn.id}`);
  }
  const get = (id) => data.blocks.find((b) => b.id === id);
  for (const [a, b] of [['health', 'ammo'], ['health', 'quickSlots'], ['ammo', 'quickSlots'], ['score', 'minimap'], ['score', 'quickSlots'], ['score', 'health'], ['minimap', 'quickSlots']]) {
    const ra = get(a), rb = get(b);
    if (ra && rb && !ra.hidden && !rb.hidden && overlaps(ra, rb)) bad.push(`${a} ∩ ${b}`);
  }
  check(`${label}: HUD readouts clear of the touch buttons`, bad.length === 0, bad.join(', '));
  check(`${label}: FPS readout off on phones`, data.fps?.hidden === true, JSON.stringify(data.fps));
}

// --------------------------------------------------------------------------- phone
{
  const { ctx, page, errors } = await open({
    viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 },
    deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: IPHONE_UA,
  });

  const profile = await page.evaluate(() => {
    const g = window.__game, f = g.renderer.features;
    return {
      device: g.renderer.device, gpu: g.renderer.gpuInfo, features: f,
      actorCap: g.actorBudget({ battleRoyale: true, players: 51 }, 1),
      canvas: { w: g.renderer.renderer.domElement.width, h: g.renderer.renderer.domElement.height, cssW: innerWidth, cssH: innerHeight },
    };
  });
  check('phone detected', profile.device?.phone === true && profile.gpu?.mobile === true,
    `phone=${profile.device?.phone} mobile=${profile.gpu?.mobile}`);
  check('mobile profile: tuned quality (Low AO half-res, bloom, 1024 shadow, SMAA) — crisp without heavy desktop cost',
    profile.features.ao === 'Low' && profile.features.aoHalf === true && profile.features.bloom === true
      && profile.features.shadow === 1024 && profile.features.smaa === true && profile.features.probe === 0,
    JSON.stringify({ ao: profile.features.ao, aoHalf: profile.features.aoHalf, bloom: profile.features.bloom, shadow: profile.features.shadow, smaa: profile.features.smaa, probe: profile.features.probe }));
  check('mobile profile: phone draw distance / foliage inside budget',
    profile.features.viewDist <= 1200 && profile.features.foliageDensity <= 0.4 && profile.features.terrainLodScale <= 0.8,
    `viewDist=${profile.features.viewDist} foliage=${profile.features.foliageDensity} lod=${profile.features.terrainLodScale}`);
  check('phone canvas crisp (>1x CSS) and capped below full 3x Retina',
    profile.canvas.w >= profile.canvas.cssW && profile.canvas.w <= Math.ceil(profile.canvas.cssW * 2.0),
    `${profile.canvas.w}x${profile.canvas.h} for ${profile.canvas.cssW}x${profile.canvas.cssH}`);
  check('BR actor budget capped on phone', profile.actorCap <= 13, `actors=${profile.actorCap}`);

  await page.evaluate(() => { const g = window.__game; g.menu?.close?.(); g.paused = false; g.startMatch('strike-squad', 'dockyard'); });
  await page.waitForTimeout(900);

  const buy = await page.evaluate(() => {
    const g = window.__game;
    const shop = document.getElementById('clashShop');
    const b = shop.getBoundingClientRect();
    return {
      phase: g.match.clashPhase, coins: g.match.clashCoins,
      shop: { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, scroll: shop.scrollHeight, client: shop.clientHeight },
      vw: innerWidth, vh: innerHeight,
      touch: getComputedStyle(document.getElementById('touchControls')).display,
      weapon: g.currentWeapon?.id,
      hit: (() => {
        const btn = document.querySelector('[data-clash-buy="mp5"]');
        const r = btn.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { inView: r.top >= 0 && r.bottom <= innerHeight, onButton: !!el?.closest?.('[data-clash-buy="mp5"]'), hit: el?.id || el?.className || el?.tagName };
      })(),
    };
  });
  check('phone: buy phase opens the shop', buy.phase === 'buy' && buy.coins > 0, `phase=${buy.phase} coins=${buy.coins}`);
  check('phone: shop fits the viewport', inViewport(buy.shop, buy.vw, buy.vh),
    `top=${buy.shop.top.toFixed(1)} bottom=${buy.shop.bottom.toFixed(1)} vh=${buy.vh}`);
  check('phone: touch controls hidden during buy', buy.touch === 'none', `display=${buy.touch}`);
  check('phone: buy button is the top-most element', buy.hit.onButton, `hit=${buy.hit.hit}`);

  const mp5 = await page.evaluate(() => {
    const b = document.querySelector('[data-clash-buy="mp5"]').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.touchscreen.tap(mp5.x, mp5.y);
  await page.waitForTimeout(300);
  const afterBuy = await page.evaluate(() => ({
    coins: window.__game.match.clashCoins,
    weapon: window.__game.currentWeapon?.id,
    phase: window.__game.match.clashPhase,
  }));
  check('phone: tapping a gun buys it', afterBuy.coins < buy.coins && afterBuy.weapon === 'mp5',
    `coins ${buy.coins}→${afterBuy.coins} weapon=${afterBuy.weapon}`);

  // Leave the buy phase: shop closes, touch controls come back.
  await page.evaluate(() => window.__game.match.startClashFight());
  await page.waitForTimeout(350);
  const live = await page.evaluate(() => ({
    shopHidden: document.getElementById('clashShop').hidden,
    touch: getComputedStyle(document.getElementById('touchControls')).display,
    forcedCursor: !!window.__game.input._cursorForced,
  }));
  check('phone: shop closes and touch controls return', live.shopHidden && live.touch === 'block',
    `hidden=${live.shopHidden} touch=${live.touch}`);
  check('phone: no synthetic cursor forced', live.forcedCursor === false, `forced=${live.forcedCursor}`);

  await touchLayout(page, 'phone portrait 390x844');
  await hudLayout(page, 'phone portrait 390x844');

  // Every new action button must be reachable and must emit the right key.
  const pressed = await page.evaluate(async () => {
    const g = window.__game;
    const log = [];
    const orig = g.input._press.bind(g.input);
    g.input._press = (c) => { log.push(c); return orig(c); };
    g.touchControls._tap('KeyF');
    g.touchControls._tap('KeyH');
    g.input._press = orig;
    return log;
  });
  check('phone: LOOT/MED buttons emit F/H', pressed.includes('KeyF') && pressed.includes('KeyH'), pressed.join(','));

  // Tactical map: opens from the touch button, hides the touch layer, closes cleanly.
  const mapBtn = await page.evaluate(() => {
    const b = document.getElementById('touchMap').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.touchscreen.tap(mapBtn.x, mapBtn.y);
  await page.waitForTimeout(250);
  const mapOpen = await page.evaluate(() => ({
    map: document.getElementById('tacticalMapModal').style.display,
    touch: getComputedStyle(document.getElementById('touchControls')).display,
  }));
  check('phone: MAP opens and suppresses touch', mapOpen.map === 'flex' && mapOpen.touch === 'none',
    `map=${mapOpen.map} touch=${mapOpen.touch}`);
  await page.evaluate(() => window.__game.hud.toggleTacticalMap(false));
  await page.waitForTimeout(250);
  const mapClosed = await page.evaluate(() => ({
    map: document.getElementById('tacticalMapModal').style.display,
    touch: getComputedStyle(document.getElementById('touchControls')).display,
  }));
  check('phone: closing MAP restores touch', mapClosed.map === 'none' && mapClosed.touch === 'block',
    `map=${mapClosed.map} touch=${mapClosed.touch}`);

  // Landscape reflow.
  await page.setViewportSize({ width: 740, height: 360 });
  await page.waitForTimeout(400);
  await touchLayout(page, 'phone landscape 740x360');
  await hudLayout(page, 'phone landscape 740x360');

  // Landscape buy phase — the orientation phones are actually played in. The compact 4x2 shop must
  // fit, own the pointer and still buy on a real tap. A round ends into a 3 s "break" before the buy
  // phase, so wait for the phase rather than a fixed delay.
  await page.evaluate(() => window.__game.match._endClashRound(0));
  await page.waitForFunction(() => window.__game.match.clashPhase === 'buy', null, { timeout: 12000 });
  await page.waitForTimeout(250);
  const lbuy = await page.evaluate(() => {
    const shop = document.getElementById('clashShop').getBoundingClientRect();
    const btn = document.querySelector('[data-clash-buy="mp5"]').getBoundingClientRect();
    const el = document.elementFromPoint(btn.left + btn.width / 2, btn.top + btn.height / 2);
    return {
      phase: window.__game.match.clashPhase,
      coins: window.__game.match.clashCoins,
      shop: { top: shop.top, bottom: shop.bottom, left: shop.left, right: shop.right },
      vw: innerWidth, vh: innerHeight,
      touch: getComputedStyle(document.getElementById('touchControls')).display,
      hit: !!el?.closest?.('[data-clash-buy="mp5"]'),
      center: { x: btn.left + btn.width / 2, y: btn.top + btn.height / 2 },
    };
  });
  check('phone landscape: buy shop fits, is on top and hides touch',
    lbuy.phase === 'buy' && inViewport(lbuy.shop, lbuy.vw, lbuy.vh) && lbuy.hit && lbuy.touch === 'none',
    `phase=${lbuy.phase} top=${lbuy.shop.top.toFixed(0)} bottom=${lbuy.shop.bottom.toFixed(0)} vh=${lbuy.vh} hit=${lbuy.hit} touch=${lbuy.touch}`);
  await page.touchscreen.tap(lbuy.center.x, lbuy.center.y);
  await page.waitForTimeout(300);
  const lbought = await page.evaluate(() => ({
    coins: window.__game.match.clashCoins,
    weapon: window.__game.currentWeapon?.id,
  }));
  check('phone landscape: tapping a gun buys it', lbought.coins < lbuy.coins && lbought.weapon === 'mp5',
    `coins ${lbuy.coins}→${lbought.coins} weapon=${lbought.weapon}`);
  await page.evaluate(() => window.__game.match.startClashFight());
  await page.waitForTimeout(350);

  // Freefall steering reads the analogue stick (it used to read `moveVector`, which does not exist).
  const steer = await page.evaluate(() => {
    const g = window.__game;
    const prev = { ...g.input.touchMove }, was = g.input.touchActive;
    g.input.touchActive = true;
    g.input.touchMove.x = 0.6;
    g.input.touchMove.y = -0.8;
    const s = g.airdrop._readSteer();
    g.input.touchMove.x = prev.x;
    g.input.touchMove.y = prev.y;
    g.input.touchActive = was;
    return s;
  });
  check('phone: freefall steering follows the stick', Math.abs(steer.x - 0.6) < 1e-6 && Math.abs(steer.z + 0.8) < 1e-6, JSON.stringify(steer));

  // Loot drawer must also sit above / replace the touch layer.
  await page.evaluate(() => {
    const g = window.__game;
    g.hud.showLootDrawer({ medkit: 1, bandage: 2, armor: 1 }, () => {});
  });
  await page.waitForTimeout(250);
  const loot = await page.evaluate(() => {
    const p = document.querySelector('#lootDrawer .ld-panel').getBoundingClientRect();
    return {
      touch: getComputedStyle(document.getElementById('touchControls')).display,
      panel: { top: p.top, bottom: p.bottom, left: p.left, right: p.right },
      vw: innerWidth, vh: innerHeight,
      hit: (() => { const el = document.elementFromPoint(p.left + p.width / 2, p.top + 40); return !!el?.closest?.('#lootDrawer'); })(),
    };
  });
  check('phone: loot drawer suppresses touch and is on top',
    loot.touch === 'none' && inViewport(loot.panel, loot.vw, loot.vh) && loot.hit,
    `touch=${loot.touch} top=${loot.panel.top.toFixed(0)} bottom=${loot.panel.bottom.toFixed(0)} hit=${loot.hit}`);
  await page.evaluate(() => window.__game.hud.closeLootDrawer());
  await page.waitForTimeout(200);
  const lootClosed = await page.evaluate(() => getComputedStyle(document.getElementById('touchControls')).display);
  check('phone: closing loot restores touch', lootClosed === 'block', `display=${lootClosed}`);

  check('phone: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// --------------------------------------------------------------------------- desktop
{
  const { ctx, page, errors } = await open({ viewport: { width: 1280, height: 800 } });
  const profile = await page.evaluate(() => {
    const g = window.__game;
    return {
      device: g.renderer.device, mobile: g.renderer.gpuInfo?.mobile,
      bloom: g.renderer.features.bloom, shadow: g.renderer.features.shadow,
      touchActive: g.input.touchActive,
      touchDisplay: getComputedStyle(document.getElementById('touchControls')).display,
    };
  });
  check('desktop not treated as mobile', profile.device?.mobile === false && profile.mobile === false,
    `mobile=${profile.device?.mobile}`);
  check('desktop keeps full quality', profile.bloom === true && profile.shadow > 0,
    `bloom=${profile.bloom} shadow=${profile.shadow}`);
  check('desktop hides touch controls', profile.touchDisplay === 'none' && profile.touchActive === false,
    `display=${profile.touchDisplay} touchActive=${profile.touchActive}`);

  await page.evaluate(() => { const g = window.__game; g.menu?.close?.(); g.paused = false; g.startMatch('strike-squad', 'dockyard'); });
  await page.waitForTimeout(700);

  const cursor = await page.evaluate(() => ({
    phase: window.__game.match.clashPhase,
    active: !!window.__game.virtualCursor?.active,
    forced: !!window.__game.input._cursorForced,
    shopHidden: document.getElementById('clashShop').hidden,
  }));
  check('desktop: buy phase auto-summons the cursor', cursor.phase === 'buy' && cursor.active && cursor.forced,
    `phase=${cursor.phase} active=${cursor.active} forced=${cursor.forced}`);

  const target = await page.evaluate(() => {
    const b = document.querySelector('[data-clash-buy="mp5"]').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, coins: window.__game.match.clashCoins };
  });
  await page.evaluate(({ x, y }) => window.__game.virtualCursor.moveTo(x, y), target);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(250);
  const bought = await page.evaluate(() => ({ coins: window.__game.match.clashCoins, weapon: window.__game.currentWeapon?.id }));
  check('desktop: clicking through the virtual cursor buys', bought.coins < target.coins && bought.weapon === 'mp5',
    `coins ${target.coins}→${bought.coins} weapon=${bought.weapon}`);

  await page.evaluate(() => window.__game.match.startClashFight());
  await page.waitForTimeout(350);
  const after = await page.evaluate(() => ({
    active: !!window.__game.virtualCursor?.active,
    forced: !!window.__game.input._cursorForced,
    shopHidden: document.getElementById('clashShop').hidden,
  }));
  check('desktop: cursor released when the shop closes', after.active === false && after.forced === false && after.shopHidden,
    `active=${after.active} forced=${after.forced}`);

  check('desktop: no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();

console.log(`\n${failures.length ? `${failures.length} FAILURE(S)` : 'ALL CHECKS PASSED'}`);
if (failures.length) { for (const f of failures) console.log(`  - ${f}`); process.exit(1); }
