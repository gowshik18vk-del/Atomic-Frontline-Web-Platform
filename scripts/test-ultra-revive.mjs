/**
 * Headless logic check for the Ultra Clash Squad downed / revival system.
 * Run with: node scripts/test-ultra-revive.mjs
 */
import { UltraReviveSystem, REVIVE } from '../src/ultra/UltraRevive.js';

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  PASS  ${name}`);
  else { console.log(`  FAIL  ${name} ${extra}`); failures++; }
}

function makeActor(name, team, x = 0, z = 0) {
  return {
    name, team, alive: true, downed: false, downedTimer: 0, reviveProgress: 0,
    health: 200, maxHealth: 200, armor: 0, spawnProtect: 0, time: 0,
    position: { x, y: 0, z, distanceTo(o) { return Math.hypot(this.x - o.x, this.z - o.z); } },
    velocity: { set() {} },
    agent: null,
    stats: { kills: 0, deaths: 0, score: 0 },
  };
}

function makeGame() {
  const events = [];
  const game = {
    mode: { clashSquad: true, teams: true },
    time: 0,
    events,
    hud: {
      setDowned: (v) => events.push(['hud.downed', v]),
      banner: (a, b) => events.push(['hud.banner', a, b]),
      score: (a, b) => events.push(['hud.score', a, b]),
      killfeed: (...a) => events.push(['hud.killfeed', ...a]),
      prompt: () => {},
    },
    audio: { ui: () => {} },
    match: {
      onKnock: (v, k, i) => events.push(['match.onKnock', v.name, k?.name]),
      onKnockResolved: (v, k, i) => events.push(['match.onKnockResolved', v.name, i?.type]),
      onKill: (v, k, i) => events.push(['match.onKill', v.name, k?.name]),
    },
    onActorKilled: (v, k, i) => events.push(['game.onActorKilled', v.name, k?.name, i?.type]),
  };
  game.player = makeActor('You', 0);
  return game;
}

console.log('\n=== Ultra Clash Squad revival system ===\n');

// ---------------------------------------------------------------- knockdown
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const enemy = makeActor('Enemy', 1, 5, 0);
  const handled = sys.knockDown(game.player, enemy, { weapon: 'm4' });
  check('lethal hit is converted into a knockdown', handled === true);
  check('player is flagged downed', game.player.downed === true);
  check('player is still alive (round continues)', game.player.alive === true);
  check('player health is zeroed', game.player.health === 0);
  check('bleed-out clock starts at 30s', sys.timeLeft(game.player) === 30);
  check('kill feed gets a knock entry', game.events.some((e) => e[0] === 'match.onKnock'));
  check('no kill is scored on knockdown', !game.events.some((e) => e[0] === 'match.onKill'));
  check('HUD downed overlay is shown', game.events.some((e) => e[0] === 'hud.downed' && e[1] === true));
}

// ------------------------------------------------------- NPC revive (2s channel)
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const enemy = makeActor('Enemy', 1, 5, 0);
  const mate = makeActor('Squadmate', 0, 1, 0);
  sys.knockDown(game.player, enemy, {});
  game.events.length = 0;

  // Move the mate into range and channel for 1.5s: not enough yet.
  mate.position.x = 1.5;
  sys.channelRevive(mate, game.player, 1.5);
  check('revive is incomplete after 1.5s', game.player.downed === true);
  check('revive progress is tracked', sys.progressOf(game.player) > 0.7);

  // Complete the 2 second channel.
  sys.channelRevive(mate, game.player, 0.6);
  check('revive completes after 2s', game.player.downed === false);
  check('revived operator is alive again', game.player.alive === true);
  check('revived operator gets health', game.player.health === REVIVE.HEALTH);
  check('revived operator gets armour', game.player.armor === REVIVE.ARMOR);
  check('revived operator gets spawn protection', game.player.spawnProtect >= REVIVE.PROTECT);
  check('no death was recorded on a successful revive', !game.events.some((e) => e[0] === 'game.onActorKilled'));
}

// ------------------------------------------------------ enemy cannot revive
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const enemy = makeActor('Enemy', 1, 1, 0);
  sys.knockDown(game.player, enemy, {});
  const ok = sys.channelRevive(enemy, game.player, 5);
  check('an enemy cannot revive the player', ok === false && game.player.downed === true);
}

// ------------------------------------------------------- rescuer walks away
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const mate = makeActor('Squadmate', 0, 1, 0);
  sys.knockDown(game.player, makeActor('Enemy', 1, 5, 0), {});
  sys.channelRevive(mate, game.player, 1.0);
  mate.position.x = 30;
  sys.update(0.1);
  check('walking out of range cancels the channel', sys.progressOf(game.player) === 0);
}

// -------------------------------------------------------------- bleed out
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  sys.knockDown(game.player, makeActor('Enemy', 1, 5, 0), {});
  for (let i = 0; i < 31; i++) sys.update(1);
  check('bleed-out eliminates the player', game.player.alive === false);
  check('bleed-out is reported as a death', game.events.some((e) => e[0] === 'game.onActorKilled'));
  check('bleed-out type is recorded', game.events.some((e) => e[0] === 'game.onActorKilled' && e[3] === 'bleedout'));
  check('the downed set is cleared', sys.downed.size === 0);
}

// --------------------------------------------------- finish kill on a downed actor
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const enemy = makeActor('Enemy', 1, 5, 0);
  sys.knockDown(game.player, enemy, {});
  sys.finish(game.player, enemy, {});
  check('a finish kill eliminates the player immediately', game.player.alive === false && game.player.downed === false);
}

// -------------------------------------------------------- NPC finds + revives
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  const mate = makeActor('Squadmate', 0, 4, 0);
  const foe = makeActor('Enemy', 1, 20, 0);
  sys.knockDown(game.player, foe, {});
  const target = sys.findReviveTarget(mate);
  check('an NPC finds the downed player', target === game.player);
  const enemyTarget = sys.findReviveTarget(foe);
  check('an enemy never picks the player up', enemyTarget === null);
}

// ---------------------------------------------------------- non-clash modes
{
  const game = makeGame();
  game.mode = { clashSquad: false, teams: true };
  const sys = new UltraReviveSystem(game);
  const handled = sys.knockDown(game.player, makeActor('Enemy', 1), {});
  check('other modes keep the old instant-death rule', handled === false);
}

// --------------------------------------------------------------- match reset
{
  const game = makeGame();
  const sys = new UltraReviveSystem(game);
  sys.knockDown(game.player, makeActor('Enemy', 1), {});
  sys.reset();
  check('reset clears the downed state', sys.downed.size === 0 && game.player.downed === false);
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
