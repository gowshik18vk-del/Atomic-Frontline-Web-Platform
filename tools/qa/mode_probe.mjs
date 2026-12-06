// Focused probe: multiplayer party mode resolution + BR/Clash bot/round behaviour.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/modes';
mkdirSync(SHOTS, { recursive: true });
const results = [];
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  // ---------------------------------------------------------------- mode resolution
  // The relay sends 'br' or 'strike' (server/multiplayer.js:352,412). The client calls
  // startMatch(m.mode || 'br'). Resolve what mode the game ACTUALLY starts in.
  for (const [wire, expect] of [['br', 'br-solo'], ['strike', 'strike-squad']]) {
    const got = await page.evaluate(async ([wire]) => {
      const g = window.__game;
      g.menu.close();
      g.startMatch(wire, wire === 'strike' ? 'dockyard' : 'ashfall');
      await new Promise((r) => setTimeout(r, 2500));
      return {
        modeKey: g.mode?.key,
        modeName: g.mode?.name,
        isBR: !!g.mode?.battleRoyale,
        isClash: !!g.mode?.clashSquad,
        bots: g.bots?.length ?? null,
        actors: g.actors?.length ?? null,
        teamSize: g.mode?.teamSize,
        playerCount: g.mode?.players,
        state: g.match?.state,
      };
    }, [wire]);
    got.modeKey === expect
      ? pass(`wire mode "${wire}" resolves to ${expect}`, JSON.stringify(got))
      : fail(`wire mode "${wire}" should resolve to ${expect} but resolved to "${got.modeKey}" (${got.modeName})`,
        JSON.stringify(got));
    await page.screenshot({ path: `${SHOTS}/wire-${wire}.png` });
    await page.evaluate(() => { const g = window.__game; g.started = false; g.match.state = 'idle'; });
    await page.waitForTimeout(600);
  }

  // ---------------------------------------------------------------- BR solo bot-fill arithmetic
  const br = await page.evaluate(async () => {
    const g = window.__game;
    g.startMatch('br-solo', 'ashfall');
    await new Promise((r) => setTimeout(r, 3500));
    const teams = {};
    for (const a of g.actors) teams[a.team] = (teams[a.team] || 0) + 1;
    return {
      actors: g.actors.length, bots: g.bots.length,
      players: g.mode.players,
      teams: Object.keys(teams).length,
      teamSizes: Object.values(teams),
      playerTeam: g.player.team,
      mode: g.mode.key,
    };
  });
  // Derive from the mode definition: Battle Royale was expanded from 30 to 51 operators, and a
  // hard-coded 30 here made the probe red on a healthy build.
  br.actors === br.players && br.teams === br.players
    ? pass(`BR solo fills ${br.players} combatants in ${br.players} solo teams`, JSON.stringify(br))
    : fail(`BR solo fills ${br.players} combatants in ${br.players} solo teams`, JSON.stringify(br));
  await page.screenshot({ path: `${SHOTS}/br-solo.png` });

  // ---------------------------------------------------------------- BR squad team arithmetic
  const brs = await page.evaluate(async () => {
    const g = window.__game;
    g.startMatch('br-squad', 'ashfall');
    await new Promise((r) => setTimeout(r, 3500));
    const teams = {};
    for (const a of g.actors) teams[a.team] = (teams[a.team] || 0) + 1;
    return { actors: g.actors.length, bots: g.bots.length, players: g.mode.players, teamSizes: Object.values(teams), teams: Object.keys(teams).length };
  });
  const squadTeams = Math.ceil(brs.players / 4);
  brs.actors === brs.players && brs.teams === squadTeams
    ? pass(`BR squad fills exactly ${brs.players} combatants in ${squadTeams} squads`, JSON.stringify(brs))
    : fail(`BR squad fills exactly ${brs.players} combatants in ${squadTeams} squads`, JSON.stringify(brs));
  await page.screenshot({ path: `${SHOTS}/br-squad.png` });

  // ---------------------------------------------------------------- Clash Squad: rounds + bots
  const clash = await page.evaluate(async () => {
    const g = window.__game;
    g.startMatch('strike-squad', 'dockyard');
    await new Promise((r) => setTimeout(r, 3500));
    const teams = {};
    for (const a of g.actors) teams[a.team] = (teams[a.team] || 0) + 1;
    return {
      mode: g.mode.key, clashRound: g.match.clashRound, phase: g.match.clashPhase,
      coins: g.match.clashCoins, timer: g.match.clashTimer,
      actors: g.actors.length, bots: g.bots.length, teamSizes: Object.values(teams),
      score: g.mode.score,
    };
  });
  clash.actors === 8 && clash.teamSizes?.length === 2 && clash.teamSizes.every((s) => s === 4)
    ? pass('Clash Squad fills 4v4', JSON.stringify(clash))
    : fail('Clash Squad fills 4v4', JSON.stringify(clash));
  clash.clashRound === 1 && clash.phase === 'buy' && clash.coins === 500
    ? pass('Clash Squad starts at round 1 in buy phase with 500 coins', JSON.stringify(clash))
    : fail('Clash Squad starts at round 1 in buy phase with 500 coins', JSON.stringify(clash));
  await page.screenshot({ path: `${SHOTS}/clash-squad.png` });

  // Force a round end and check the round counter advances and the score resets.
  const round2 = await page.evaluate(async () => {
    const g = window.__game;
    // Wait for the buy phase to end so the round is actually LIVE.
    for (let i = 0; i < 100 && g.match.clashPhase !== 'live'; i++) await new Promise((r) => setTimeout(r, 200));
    const before = { round: g.match.clashRound, phase: g.match.clashPhase, score: [...g.mode.score] };
    // Capture WHY the match ends: wrap match.end() to record the call site.
    const origEnd = g.match.end.bind(g.match);
    let endCall = null;
    g.match.end = (...args) => {
      if (!endCall) {
        endCall = { args, stack: new Error('end-trace').stack.split('\n').slice(1, 8).join(' | ') };
      }
      return origEnd(...args);
    };
    // Kill the whole enemy team to trigger the round end.
    for (const a of g.actors) if (a.team === 1 && a.alive) { a.alive = false; a.health = 0; }
    // Wait for the round to actually advance. The break between rounds lasts 3 s of *game* time,
    // and the game clock runs slower than the wall clock when the frame rate is low, so a fixed
    // sleep used to sample the break phase and report three false failures.
    const t0 = performance.now();
    while (performance.now() - t0 < 60000
      && !(g.match.clashRound >= 2 && g.match.clashPhase === 'buy')) {
      await new Promise((r) => setTimeout(r, 200));
    }
    g.match.end = origEnd;
    return {
      before,
      after: { round: g.match.clashRound, phase: g.match.clashPhase, score: [...g.mode.score] },
      state: g.match.state,
      endCall,
    };
  });
  round2.after.round === 2
    ? pass('Clash Squad advances to round 2 after the enemy team is wiped', JSON.stringify(round2))
    : fail('Clash Squad advances to round 2 after the enemy team is wiped',
      `state=${round2.state} score=${JSON.stringify(round2.after.score)} endCall=${JSON.stringify(round2.endCall)}`);
  round2.after.score[0] === 1 && round2.after.score[1] === 0
    ? pass('Clash Squad scoreboard records the round win', JSON.stringify(round2.after.score))
    : fail('Clash Squad scoreboard records the round win', JSON.stringify(round2.after.score));

  // The HUD goal line reads `mode.round`; it must show the REAL round, not a hard-coded 1.
  const hudRound = await page.evaluate(() => {
    const g = window.__game;
    const goal = document.querySelector('#score .goal');
    return {
      modeRound: g.mode.round,
      clashRound: g.match.clashRound,
      hudText: goal?.textContent?.trim() || null,
    };
  });
  hudRound.modeRound === hudRound.clashRound && /ROUND\s+2/.test(hudRound.hudText || '')
    ? pass('Clash Squad HUD shows the real round number', JSON.stringify(hudRound))
    : fail('Clash Squad HUD shows the real round number', JSON.stringify(hudRound));

  // Buy phase must give coins and the shop must be visible.
  const shop = await page.evaluate(async () => {
    const g = window.__game;
    return {
      phase: g.match.clashPhase,
      coins: g.match.clashCoins,
      timer: g.match.clashTimer,
      shopVisible: !!document.querySelector('.clash-shop, [data-clash-shop], #clashShop') ||
        getComputedStyle(document.getElementById('clashShop') || document.body).display !== 'none',
    };
  });
  shop.phase === 'buy' ? pass('Clash Squad returns to a buy phase for the next round', JSON.stringify(shop))
    : fail('Clash Squad returns to a buy phase for the next round', JSON.stringify(shop));
  await page.screenshot({ path: `${SHOTS}/clash-round2.png` });

  if (errors.length === 0) pass('no console errors');
  else fail('no console errors', errors.slice(0, 5).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:'); for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d : ''}`); }
process.exit(failed.length ? 1 : 0);
