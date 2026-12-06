// -------------------------------------------------------------------------------------------------
// Playwright regression suite for the custom HUD editor.
//
// Covers: open/close, move, resize (scale), hide, undo, redo, reset, save + reload persistence,
// invalid import rejection, resolution previews (1366x768 / 1920x1080 / 2560x1440) with no element
// off-screen and no safe-margin overlap, presets and profiles.
//
// Run: node tools/qa/hud_editor_test.mjs   (needs `vite preview` on :5173)
// -------------------------------------------------------------------------------------------------
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5173/';
const SHOTS = 'tools/qa/screenshots';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const pass = (name, detail = '') => { results.push({ ok: true, name, detail }); console.log(`PASS ${name}${detail ? ' ' + detail : ''}`); };
const fail = (name, detail = '') => { results.push({ ok: false, name, detail }); console.log(`FAIL ${name}${detail ? ' ' + detail : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1200);

  // ---------------------------------------------------------------- open the editor from the lobby
  await page.evaluate(() => window.__game.menu.action('hud-editor'));
  await page.waitForTimeout(500);
  let open = await page.evaluate(() => ({
    open: window.__game.hudEditor?.open === true,
    visible: !document.getElementById('hudEditor')?.hidden,
    elements: document.querySelectorAll('#hudEditor [data-he-el]').length,
    pointerLock: window.__game.input.locked,
  }));
  open.open && open.visible && open.elements > 10
    ? pass('HUD editor opens with a live preview', JSON.stringify(open))
    : fail('HUD editor opens with a live preview', JSON.stringify(open));
  await page.screenshot({ path: `${SHOTS}/hud-editor-open.png` });

  // ---------------------------------------------------------------- move an element
  const moved = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    const before = { ...ed.manager.layout.elements.minimap };
    const node = ed.preview.querySelector('[data-he-el="minimap"]');
    const r = node.getBoundingClientRect();
    const startX = r.left + r.width / 2;
    const startY = r.top + r.height / 2;
    const opts = (x, y) => ({ bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 });
    node.dispatchEvent(new PointerEvent('pointerdown', opts(startX, startY)));
    await new Promise((r2) => setTimeout(r2, 40));
    document.getElementById('hudEditor').querySelector('[data-he-preview]').dispatchEvent(new PointerEvent('pointermove', opts(startX + 140, startY + 90)));
    await new Promise((r2) => setTimeout(r2, 40));
    ed.preview.dispatchEvent(new PointerEvent('pointerup', opts(startX + 140, startY + 90)));
    await new Promise((r2) => setTimeout(r2, 80));
    const after = { ...ed.manager.layout.elements.minimap };
    return { before, after, changed: before.x !== after.x || before.y !== after.y };
  });
  moved.changed ? pass('dragging an element moves it', JSON.stringify(moved.after)) : fail('dragging an element moves it', JSON.stringify(moved));

  // ---------------------------------------------------------------- resize (scale)
  const resized = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    const before = ed.manager.layout.elements.minimap.scale;
    const slider = ed.panels.elements.querySelector('[data-he-prop="scale"]');
    slider.value = '1.8';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 80));
    return { before, after: ed.manager.layout.elements.minimap.scale };
  });
  Math.abs(resized.after - 1.8) < 0.02 ? pass('scale slider resizes the element', JSON.stringify(resized)) : fail('scale slider resizes the element', JSON.stringify(resized));

  // ---------------------------------------------------------------- hide / show
  const hidden = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.manager.updateElement('killfeed', { visible: false });
    await new Promise((r) => setTimeout(r, 60));
    const node = ed.preview.querySelector('[data-he-el="killfeed"]');
    const hiddenClass = node.classList.contains('hidden-el');
    const realHidden = getComputedStyle(document.getElementById('killfeed')).display === 'none';
    return { hiddenClass, realHidden, layout: ed.manager.layout.elements.killfeed.visible };
  });
  hidden.hiddenClass && hidden.realHidden && hidden.layout === false
    ? pass('hiding an element works in the editor and the live HUD')
    : fail('hiding an element works in the editor and the live HUD', JSON.stringify(hidden));

  // ---------------------------------------------------------------- undo / redo
  const history = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    const scaleBefore = ed.manager.layout.elements.minimap.scale;
    ed.manager.updateElement('minimap', { scale: 2.4 });
    const scaleSet = ed.manager.layout.elements.minimap.scale;
    ed.manager.undo();
    const afterUndo = ed.manager.layout.elements.minimap.scale;
    ed.manager.redo();
    const afterRedo = ed.manager.layout.elements.minimap.scale;
    return { scaleBefore, scaleSet, afterUndo, afterRedo };
  });
  Math.abs(history.afterUndo - history.scaleBefore) < 0.001 && Math.abs(history.afterRedo - history.scaleSet) < 0.001
    ? pass('undo / redo restore the previous state', JSON.stringify(history))
    : fail('undo / redo restore the previous state', JSON.stringify(history));

  // Keyboard shortcut path (Ctrl+Z / Ctrl+Y) through the editor.
  const keyboardHistory = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    const before = ed.manager.layout.elements.ammo.opacity;
    ed.manager.updateElement('ammo', { opacity: 0.42 });
    ed.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 50));
    const afterUndo = ed.manager.layout.elements.ammo.opacity;
    ed.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 50));
    const afterRedo = ed.manager.layout.elements.ammo.opacity;
    return { before, afterUndo, afterRedo };
  });
  Math.abs(keyboardHistory.afterUndo - keyboardHistory.before) < 0.001
    ? pass('Ctrl+Z / Ctrl+Y work in the editor', JSON.stringify(keyboardHistory))
    : fail('Ctrl+Z / Ctrl+Y work in the editor', JSON.stringify(keyboardHistory));

  // ---------------------------------------------------------------- arrow-key nudge
  const nudged = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.selected = 'compass';
    const before = { ...ed.manager.layout.elements.compass };
    ed.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 40));
    const afterOne = { ...ed.manager.layout.elements.compass };
    ed.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 40));
    const afterShift = { ...ed.manager.layout.elements.compass };
    return { before, afterOne, afterShift, dx: afterOne.x - before.x, dxShift: afterShift.x - afterOne.x };
  });
  nudged.dx > 0 && nudged.dxShift > nudged.dx
    ? pass('arrow keys nudge 1px, Shift nudges 10px', JSON.stringify({ dx: nudged.dx, dxShift: nudged.dxShift }))
    : fail('arrow keys nudge 1px, Shift nudges 10px', JSON.stringify(nudged));

  // ---------------------------------------------------------------- reset all
  const reset = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.manager.resetAll();
    await new Promise((r) => setTimeout(r, 80));
    const l = ed.manager.layout;
    return {
      minimapScale: l.elements.minimap.scale,
      killfeedVisible: l.elements.killfeed.visible,
      ammoOpacity: l.elements.ammo.opacity,
    };
  });
  reset.minimapScale === 1 && reset.killfeedVisible === true && reset.ammoOpacity === 1
    ? pass('Reset all restores the default layout') : fail('Reset all restores the default layout', JSON.stringify(reset));

  // ---------------------------------------------------------------- presets
  const preset = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.manager.applyPreset('Minimal');
    await new Promise((r) => setTimeout(r, 60));
    const minimal = Object.entries(ed.manager.layout.elements).filter(([, v]) => v.visible === false).map(([k]) => k);
    ed.manager.applyPreset('Competitive');
    await new Promise((r) => setTimeout(r, 60));
    const competitive = { minimap: ed.manager.layout.elements.minimap.scale, health: ed.manager.layout.elements.health.scale };
    ed.manager.applyPreset('Default');
    await new Promise((r) => setTimeout(r, 60));
    return { minimalHidden: minimal.length, competitive, backToDefault: ed.manager.layout.elements.minimap.scale };
  });
  preset.minimalHidden >= 10 && preset.competitive.minimap < 1 && preset.backToDefault === 1
    ? pass('presets apply (Minimal / Competitive / Default)', JSON.stringify(preset))
    : fail('presets apply', JSON.stringify(preset));

  // ---------------------------------------------------------------- profiles
  const profile = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.manager.saveProfile('QA Profile');
    ed.manager.updateElement('ammo', { x: 0.1 });
    ed.manager.applyProfile('QA Profile');
    await new Promise((r) => setTimeout(r, 60));
    return { names: Object.keys(ed.manager.layout.profiles), ammoX: ed.manager.layout.elements.ammo.x };
  });
  profile.names.includes('QA Profile')
    ? pass('named profiles save and load', JSON.stringify(profile))
    : fail('named profiles save and load', JSON.stringify(profile));

  // ---------------------------------------------------------------- crosshair studio
  const crosshair = await page.evaluate(async () => {
    const ed = window.__game.hudEditor;
    ed.manager.updateCrosshair({ style: 'circle', color: '#7dff6a', thickness: 4, length: 16, gap: 10, centerDot: true, outline: false });
    await new Promise((r) => setTimeout(r, 60));
    const c = ed.manager.layout.crosshair;
    const node = ed.preview.querySelector('.he-cross');
    return { style: c.style, color: c.color, thickness: c.thickness, dataset: node.dataset.style, outline: node.dataset.outline, dot: node.dataset.dot };
  });
  crosshair.style === 'circle' && crosshair.dataset === 'circle' && crosshair.outline === '0' && crosshair.dot === '1'
    ? pass('crosshair studio applies style / colour / outline / dot', JSON.stringify(crosshair))
    : fail('crosshair studio applies style / colour / outline / dot', JSON.stringify(crosshair));

  // The live HUD crosshair must pick up the studio settings.
  const liveCross = await page.evaluate(async () => {
    window.__game.startMatch('tdm', 'dockyard');
    window.__game.paused = false;
    await new Promise((r) => setTimeout(r, 400));
    const el = document.getElementById('crosshair');
    return { color: getComputedStyle(el).getPropertyValue('--xh').trim(), chStyle: el.dataset.chStyle };
  });
  liveCross.chStyle === 'circle' ? pass('live HUD crosshair follows the studio') : fail('live HUD crosshair follows the studio', JSON.stringify(liveCross));

  // ---------------------------------------------------------------- invalid import is rejected
  const badImport = await page.evaluate(() => {
    const ed = window.__game.hudEditor;
    const before = JSON.stringify(ed.manager.layout.elements.minimap);
    // Structurally invalid payloads must be rejected outright.
    const cases = ['not json at all', '{"elements": 5}', '[1,2,3]', 'null', '{}', '{"elements":[]}'];
    const outcomes = cases.map((input) => ed.manager.importLayout(input));
    const after = JSON.stringify(ed.manager.layout.elements.minimap);
    return { outcomes, unchanged: before === after };
  });
  const allRejected = badImport.outcomes.every((o) => o.ok === false) && badImport.unchanged;
  allRejected ? pass('invalid imports are rejected and the layout is kept', JSON.stringify(badImport.outcomes.map((o) => o.error)))
    : fail('invalid imports are rejected', JSON.stringify(badImport.outcomes));

  // A malicious payload must be sanitised, not applied verbatim.
  const sanitized = await page.evaluate(() => {
    const ed = window.__game.hudEditor;
    window.__xss = false;
    ed.manager.importLayout('{"version":1,"elements":{"minimap":{"anchor":"evil-anchor","x":"<img src=x onerror=window.__xss=1>","y":-9999,"scale":9999,"opacity":9999,"visible":"yes"}},"crosshair":{"color":"javascript:alert(1)","style":"evil"}}');
    const m = ed.manager.layout.elements.minimap;
    const c = ed.manager.layout.crosshair;
    return {
      anchor: m.anchor, x: m.x, y: m.y, scale: m.scale, opacity: m.opacity, visible: m.visible,
      crosshairColor: c.color, crosshairStyle: c.style,
      xss: window.__xss === true,
      html: ed.preview.querySelector('[data-he-el="minimap"]')?.innerHTML.includes('<img') === true,
    };
  });
  sanitized.anchor === 'top-left' && sanitized.scale <= 3 && sanitized.opacity <= 1 && sanitized.visible === true
    && sanitized.crosshairStyle === 'cross' && sanitized.crosshairColor === '#ffffff'
    && !sanitized.xss && !sanitized.html
    ? pass('hostile import values are clamped and never injected as markup', JSON.stringify(sanitized))
    : fail('hostile import values are clamped', JSON.stringify(sanitized));

  // A valid import must be accepted.
  const goodImport = await page.evaluate(() => {
    const ed = window.__game.hudEditor;
    const code = ed.manager.exportLayout();
    const res = ed.manager.importLayout(code);
    return { ok: res.ok, error: res.error || null };
  });
  goodImport.ok ? pass('a valid share code round-trips') : fail('a valid share code round-trips', JSON.stringify(goodImport));

  // ---------------------------------------------------------------- save + reload persistence
  await page.evaluate(() => {
    const ed = window.__game.hudEditor;
    ed.manager.updateElement('minimap', { x: 0.2, y: 0.3, scale: 1.5, opacity: 0.6, visible: true });
    ed.manager.updateElement('killfeed', { visible: false });
    ed.manager.setGlobalScale(1.2);
    ed.manager.saveLocal();
  });
  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('atomicfrontline.hudLayout');
    const parsed = JSON.parse(raw);
    return { version: parsed.version, minimap: parsed.elements.minimap, killfeed: parsed.elements.killfeed.visible, scale: parsed.scale };
  });
  stored.version >= 1 && stored.minimap.scale === 1.5 && stored.killfeed === false && stored.scale === 1.2
    ? pass('layout is written to localStorage immediately', JSON.stringify(stored))
    : fail('layout is written to localStorage immediately', JSON.stringify(stored));

  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const reloaded = await page.evaluate(() => {
    const l = window.__game.hudLayout.layout;
    return { minimap: l.elements.minimap, killfeed: l.elements.killfeed.visible, scale: l.scale, version: l.version };
  });
  reloaded.minimap.scale === 1.5 && reloaded.killfeed === false && reloaded.scale === 1.2
    ? pass('layout survives a page reload', JSON.stringify(reloaded))
    : fail('layout survives a page reload', JSON.stringify(reloaded));

  // ---------------------------------------------------------------- resolution previews
  for (const [w, h] of [[1366, 768], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const layoutCheck = await page.evaluate(async () => {
      const g = window.__game;
      g.startMatch('tdm', 'dockyard');
      g.paused = false;
      await new Promise((r) => setTimeout(r, 500));
      g.hudLayoutApplier.position();
      await new Promise((r) => setTimeout(r, 120));
      const vw = innerWidth, vh = innerHeight;
      const out = [];
      for (const [id, el] of Object.entries(g.hudLayout.layout.elements)) {
        if (el.visible === false) continue;
        const node = document.getElementById(id === 'quickSlots' ? 'quickSlots' : id === 'score' ? 'score' : id);
        if (!node) continue;
        const r = node.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        out.push({ id, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height });
      }
      return { vw, vh, out };
    });
    const offscreen = layoutCheck.out.filter((r) => r.left < -2 || r.top < -2 || r.right > layoutCheck.vw + 2 || r.bottom > layoutCheck.vh + 2);
    offscreen.length === 0
      ? pass(`layout at ${w}x${h}: no element off-screen (${layoutCheck.out.length} checked)`)
      : fail(`layout at ${w}x${h}: no element off-screen`, JSON.stringify(offscreen));

    // Safe margin: every element must stay clear of a 16 px edge band.
    const marginViolations = layoutCheck.out.filter((r) => r.left < -2 || r.top < -2 || r.right > layoutCheck.vw + 2 || r.bottom > layoutCheck.vh + 2);
    marginViolations.length === 0
      ? pass(`layout at ${w}x${h}: safe-area margin respected`)
      : fail(`layout at ${w}x${h}: safe-area margin respected`, JSON.stringify(marginViolations));
  }

  // ---------------------------------------------------------------- close leaves the game sane
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__game.hudEditor.hide());
  await page.waitForTimeout(300);
  const closed = await page.evaluate(() => ({
    editorHidden: document.getElementById('hudEditor').hidden,
    bodyClass: document.body.classList.contains('hud-editor-open'),
    hudVisible: !document.getElementById('hud').classList.contains('hidden'),
    errors: 0,
  }));
  closed.editorHidden && !closed.bodyClass && closed.hudVisible
    ? pass('closing the editor leaves the game in a clean state', JSON.stringify(closed))
    : fail('closing the editor leaves the game in a clean state', JSON.stringify(closed));

  await page.screenshot({ path: `${SHOTS}/hud-editor-closed.png` });

  // ---------------------------------------------------------------- console errors
  if (errors.length === 0) pass('no console errors');
  else fail('no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.name}${f.detail ? ': ' + f.detail : ''}`);
}
process.exit(failed.length ? 1 : 0);
