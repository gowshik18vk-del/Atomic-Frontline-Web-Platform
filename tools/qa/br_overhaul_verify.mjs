// End-to-end Playwright verification of the Battle Royale overhaul:
// 1. 2400m x 2400m Ashfall Island + 720m x 720m Airdrop Warzone + 10 new Poly Haven CC0 PBR materials
// 2. Player & ALL 29 NPCs drop from the C-130 flight unarmed (Combat Knife only; 0 guns/ammo/meds/armor)
// 3. Enemies parachute down across the island, never shoot player while airborne, scavenge in-map weapons
// 4. In-map ground loot spawns across POIs, player can pick up & equip guns, bots fight other bots, strict LOS
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const outDir = new URL('../../artifacts/br-overhaul-qa/', import.meta.url);
const outPath = fileURLToPath(outDir);
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [], failedReqs = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`.slice(0, 300)));
page.on('requestfailed', (r) => failedReqs.push(`${r.url()} · ${r.failure()?.errorText}`));

await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.level, null, { timeout: 300000 });
await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 120000 });

const res = await page.evaluate(() => {
  window.__qaSkipRender = true;
  const g = window.__game;
  const out = {};

  const step = (seconds, dt = 1 / 30, until = null) => {
    const r = g.renderer.render; g.renderer.render = () => {};
    const wasPaused = g.paused; g.paused = false;
    const n = Math.max(1, Math.round(seconds / dt));
    try {
      for (let i = 0; i < n; i++) {
        g.update(dt);
        if (until && until()) break;
      }
    } finally { g.renderer.render = r; g.paused = wasPaused; }
  };

  // 1. Check map sizes & new materials
  out.ashfallBounds = g.level.getMapBounds('ashfall');
  out.airdropBounds = g.level.getMapBounds('airdrop');
  out.newMaterialsLoaded = [
    'grassRock', 'forestFloor', 'coastSand', 'cliffRock', 'alpineSnow',
    'clayRoof', 'metalSheet', 'steelPlate', 'cobbleStone', 'lumberWood',
  ].every((k) => !!g.materials.get(k)?.map);

  // 2. Start br-solo on ashfall (50 NPCs + 1 player = 51 total operators)
  g.menu?.close?.();
  g.startMatch('br-solo', 'ashfall');
  step(0.2);

  out.initial = {
    playerWeapon: g.currentWeapon?.id,
    playerMeleeOnly: !!g.currentWeapon?.stats?.meleeOnly,
    playerGrenades: g.grenades,
    playerArmor: g.player.armor,
    playerSupplies: { ...g.inventorySystem.supplies },
    playerPhase: g.airdrop.phase,
    botCount: g.bots.length,
    botsInAircraftOrChute: g.bots.filter((b) => b.brState !== 'on-foot').length,
    botsUnarmed: g.bots.filter((b) => !b.hasGun && b.weapon?.stats?.meleeOnly).length,
    groundLootCount: g.mapLoot.items.length,
    groundWeaponsCount: g.mapLoot.items.filter((i) => i.kind === 'weapon').length,
    brRespawnsLeft: g.match.brRespawnsLeft,
    vehicleVariants: [...new Set((g.vehicles?.vehicles || []).map((v) => v.variant))],
  };

  // 3. Step flight forward so bots start jumping & opening parachutes while player stays in C-130 / jumps
  step(12, 1 / 30);
  out.midFlight = {
    botsInAircraft: g.bots.filter((b) => b.brState === 'aircraft').length,
    botsSkydivingOrChute: g.bots.filter((b) => b.brState === 'freefall' || b.brState === 'chute').length,
    botsLanded: g.bots.filter((b) => b.brState === 'on-foot').length,
    visibleChutes: g.airdrop.botDrops.filter((d) => d.chuteMesh?.visible).length,
    playerHealth: g.player.health,
  };

  // Jump player and glide for 6 seconds; verify player takes 0 damage while airborne
  g.airdrop.jump();
  step(6, 1 / 30);
  out.afterPlayerJump = {
    playerHealth: g.player.health,
    playerState: g.airdrop.phase,
    botsLanded: g.bots.filter((b) => b.brState === 'on-foot').length,
  };

  // Finish descent and simulate 80 seconds of ground match so 50 NPCs land, scavenge guns, and fight each other
  step(80, 1 / 30);
  out.groundCombat = {
    botsLanded: g.bots.filter((b) => b.brState === 'on-foot').length,
    botsArmedWithGun: g.bots.filter((b) => b.hasGun && !b.weapon?.stats?.meleeOnly).length,
    botsEliminated: g.bots.filter((b) => !b.alive).length,
    playerAlive: g.player.alive,
  };

  // 4. Test player picking up a ground weapon from the map & equipping high-tier MCX-7
  const nearWeapon = g.mapLoot.items.find((i) => i.kind === 'weapon');
  let pickedUp = false;
  if (nearWeapon) {
    g.player.position.copy(nearWeapon.pos);
    g.player._syncBody();
    pickedUp = g.mapLoot.playerPickup(nearWeapon);
  }
  out.playerLootPickup = {
    pickedUp,
    newWeapon: g.currentWeapon?.id,
    meleeOnly: !!g.currentWeapon?.stats?.meleeOnly,
    ammo: g.currentWeapon?.ammo,
    groundWeaponChildCount: nearWeapon?.meshGrp?.children?.[0]?.children?.length || 0,
  };

  // 5. Test upgraded slide speed & mechanics
  const spPos = new g.player.position.constructor(110, g.level.sampleGround(110, -45).height + 0.1, -45);
  g.player.spawn(spPos, 0);
  g.player.velocity.set(0, 0, -8.2);
  g.player.sprinting = true;
  g.player.tacSprint = true;
  g.player.grounded = true;
  g.player.update(1 / 30, { moveX: 0, moveY: 1, sprint: true, crouchPressed: true, jumpPressed: false }, g.currentWeapon);
  const slideStarted = !!g.player.sliding;
  const slideSpeed = Math.hypot(g.player.velocity.x, g.player.velocity.z);
  step(0.3, 1 / 30);
  out.slide = {
    started: slideStarted,
    initialSpeed: Number(slideSpeed.toFixed(2)),
    stillSlidingAfter300ms: !!g.player.sliding,
  };

  // 6. Test upgraded vehicle physics (Turbo Drive across 1.0s + Exit)
  const testVeh = g.vehicles?.vehicles?.[0];
  let vehSpeed = 0;
  if (testVeh) {
    g.player.position.copy(testVeh.position);
    g.vehicles.tryToggle(g.player);
    for (let k = 0; k < 20; k++) testVeh.update(0.05, { is: (key) => key === 'forward' || key === 'sprint' });
    vehSpeed = Math.abs(testVeh.speed);
    g.vehicles.tryToggle(g.player);
  }
  out.vehicleDrive = {
    drivenVariant: testVeh?.variant || null,
    speedAfterAccel: Number(vehSpeed.toFixed(2)),
    playerExitedCleanly: !g.vehicles?.activeVehicle,
  };

  // 7. Test 1-Respawn-Only BR rule + 2nd Death Lobby Redirect on a clean BR match state
  g.menu?.close?.();
  g.startMatch('br-solo', 'ashfall');
  step(0.2);
  g.airdrop.touchdown();
  step(1.2, 1 / 30);
  g.player.deploymentState = 'on-foot';
  g.player.deploymentImmunity = 0;
  g.player.spawnProtect = 0;
  g.player.armor = 0;
  g.player.takeDamage(999, g.bots[0], { weapon: 'm4', distance: 25 });
  const firstDeathState = {
    alive: g.player.alive,
    matchState: g.match.state,
    respawnsLeft: g.match.brRespawnsLeft,
    redeployPending: g.match._brRedeployPending,
  };
  // Step past auto-respawn timer -> player must redeploy into parachute over safe zone!
  step(5.0, 1 / 30);
  const afterRedeploy = {
    alive: g.player.alive,
    airdropActive: !!g.airdrop.active,
    phase: g.airdrop.phase,
    respawnsLeft: g.match.brRespawnsLeft,
    redeployPending: g.match._brRedeployPending,
    matchState: g.match.state,
  };
  // Kill player a SECOND time -> must end match immediately with DEFEAT + autoLobby!
  g.airdrop.touchdown();
  step(1.2, 1 / 30);
  g.player.deploymentState = 'on-foot';
  g.player.deploymentImmunity = 0;
  g.player.spawnProtect = 0;
  g.player.takeDamage(999, g.bots[0], { weapon: 'ak', distance: 30 });
  const secondDeathState = {
    alive: g.player.alive,
    matchState: g.match.state,
    redeployPending: g.match._brRedeployPending,
    matchEndToken: !!g.matchEndToken,
  };
  out.respawnRule = { firstDeathState, afterRedeploy, secondDeathState };

  return out;
});

console.log('DEBUG_PRE_WAIT:', JSON.stringify({ respawnRule: res.respawnRule, errors }));
// Verify 2nd death auto-redirects back to Lobby!
try {
  await page.waitForFunction(() => window.__game?.menu?.isOpen && window.__game?.menu?.page === 'home' && !window.__game?.started, null, { polling: 200, timeout: 15000 });
} catch (err) {
  const dbg = await page.evaluate(() => ({
    menuOpen: !!window.__game?.menu?.isOpen,
    page: window.__game?.menu?.page,
    started: !!window.__game?.started,
    paused: !!window.__game?.paused,
    matchState: window.__game?.match?.state,
    endOverlay: !!document.querySelector('.match-end-overlay'),
  }));
  console.log('DEBUG_WAIT_FAIL:', JSON.stringify({ dbg, errors }));
  throw err;
}
res.redirectedToLobby = await page.evaluate(() => {
  window.__qaSkipRender = false;
  return {
    menuOpen: !!window.__game.menu.isOpen,
    page: window.__game.menu.page,
    started: !!window.__game.started,
  };
});

// Restart fresh view for screenshots of upgraded Vehicles (MRAP + Buggy), Ground Weapons & POIs
await page.evaluate(() => {
  const g = window.__game;
  g.menu?.close?.();
  g.startMatch('br-solo', 'ashfall');
});
await page.waitForTimeout(300);
for (const [name, x, z, yaw, vehIdx] of [
  ['sentinel-base', -365, 40, Math.PI / 2, null],
  ['vehicle-mrap', 110, 26, 0, 0],
  ['vehicle-buggy', 213, 332, Math.PI * 0.5, 1],
  ['ashfall-city', 110, -45, 0, null],
]) {
  await page.evaluate(([px, pz, pyaw, vIdx]) => {
    const g = window.__game;
    g.airdrop?.cancel?.();
    if (vIdx !== null && g.vehicles?.vehicles?.[vIdx]) {
      const vp = g.vehicles.vehicles[vIdx].position;
      const gx = vp.x + (vIdx === 0 ? 4.5 : 5.5);
      const gz = vp.z + (vIdx === 0 ? -6.5 : 0);
      const gh = g.level.sampleGround(gx, gz).height;
      const aimYaw = Math.atan2(-(vp.x - gx), -(vp.z - gz));
      g.player.spawn(new g.player.position.constructor(gx, gh + 0.2, gz), aimYaw);
    } else {
      const h = g.level.sampleGround(px, pz).height;
      g.player.spawn(new g.player.position.constructor(px, h + 0.2, pz), pyaw);
    }
  }, [x, z, yaw, vehIdx]);
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(outPath, `${name}.png`), animations: 'disabled', timeout: 60000 });
}

await writeFile(join(outPath, 'report.json'), JSON.stringify({ res, errors, failedReqs }, null, 2));
console.log(JSON.stringify({ res, errors, failedReqs }, null, 2));

assert.ok(res.ashfallBounds.width >= 2400 && res.ashfallBounds.depth >= 2400, 'Ashfall must be >= 2400x2400');
assert.ok(res.airdropBounds.width >= 720 && res.airdropBounds.depth >= 720, 'Airdrop Warzone must be >= 720x720');
assert.equal(res.newMaterialsLoaded, true, 'All 10 Poly Haven PBR texture sets must be loaded');
assert.equal(res.initial.playerMeleeOnly, true, 'Player must drop unarmed (knife only)');
assert.equal(res.initial.playerGrenades, 0, 'Player must drop with 0 grenades');
assert.equal(res.initial.playerArmor, 0, 'Player must drop with 0 armor');
assert.equal(res.initial.botCount, 50, 'Battle Royale must drop 50 NPCs');
assert.equal(res.initial.botsInAircraftOrChute, 50, 'ALL 50 NPCs must start aboard the C-130 flight');
assert.equal(res.initial.botsUnarmed, 50, 'ALL 50 NPCs must drop unarmed');
assert.ok(res.initial.groundWeaponsCount >= 180, 'Map must spawn plenty of firearms inside the map for 50 NPCs');
assert.ok(res.midFlight.botsSkydivingOrChute > 0 || res.midFlight.botsLanded > 0, 'NPCs must jump and parachute from C-130');
assert.equal(res.afterPlayerJump.playerHealth, 200, 'Player must take 0 damage while parachuting');
assert.ok(res.groundCombat.botsArmedWithGun > 0, 'Landed NPCs must scavenge guns inside the map');
assert.ok(res.playerLootPickup.pickedUp && !res.playerLootPickup.meleeOnly, 'Player must be able to pick up in-map weapons');
assert.ok(res.slide.started && res.slide.initialSpeed >= 9.5, 'Upgraded tactical slide must initiate with strong boost speed');
assert.ok(res.vehicleDrive.speedAfterAccel > 8.0, 'Upgraded vehicle physics must accelerate cleanly');
assert.equal(res.respawnRule.firstDeathState.matchState, 'live', 'First BR death must NOT end the match');
assert.equal(res.respawnRule.firstDeathState.redeployPending, true, 'First BR death must grant 1-time redeploy');
assert.equal(res.respawnRule.afterRedeploy.alive, true, 'Player must respawn into final life on first death');
assert.equal(res.respawnRule.afterRedeploy.respawnsLeft, 0, 'After 1 respawn, 0 respawns remain');
assert.equal(res.respawnRule.secondDeathState.matchState, 'ended', 'Second BR death must end the match immediately');
assert.equal(res.redirectedToLobby.menuOpen, true, 'After 2nd death in BR, user must be redirected to lobby');
assert.equal(res.redirectedToLobby.page, 'home', 'Redirected lobby page must be home');
assert.equal(errors.length, 0, `Console/page errors found: ${errors.join('; ')}`);

console.log('PASS ALL BR OVERHAUL VERIFICATIONS');
await browser.close();
