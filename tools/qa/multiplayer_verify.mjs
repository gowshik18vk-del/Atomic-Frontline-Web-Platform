// End-to-end Playwright verification across ALL Multiplayer, Private Room, Random Match, UID Search, Mic & BR AI features:
// 1. Two Guest PC clients get real persistent UIDs + pre-generated 6-digit numeric Private Room codes
// 2. Real UID Search: missing UID explicitly shows NOT AVAILABLE; real UID finds online Friend -> Friend Request -> Accept
// 3. Part 1 (PRIVATE ROOM): [data-act="mp-private"], copy pre-generated numeric code, Friend joins, Live Room Chat + Battle Royale deploy + Mic WebRTC + BR AI cap
// 4. Lobby Dock Clash Squad: direct click [data-party-mode="strike-squad"] (verifying zero CSS overlap) -> Clash Squad 4v4
// 5. Part 2 (RANDOM MATCH): [data-act="mp-random"] -> [data-random-online] -> matches two online PCs together
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = process.argv[2] || 'http://127.0.0.1:4173/';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
  ],
});

const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
const p1 = await ctx1.newPage();
const p2 = await ctx2.newPage();

const errs1 = [], errs2 = [];
p1.on('console', (m) => { if (m.type() === 'error') errs1.push(m.text()); });
p1.on('pageerror', (e) => errs1.push(`pageerror: ${e.message}`));
p2.on('console', (m) => { if (m.type() === 'error') errs2.push(m.text()); });
p2.on('pageerror', (e) => errs2.push(`pageerror: ${e.message}`));

await Promise.all([
  p1.goto(url, { waitUntil: 'commit' }),
  p2.goto(url, { waitUntil: 'commit' }),
]);

await Promise.all([
  p1.waitForFunction(() => window.__game?.menu && window.__game?.multiplayer && !document.querySelector('#loading'), null, { timeout: 120000 }),
  p2.waitForFunction(() => window.__game?.menu && window.__game?.multiplayer && !document.querySelector('#loading'), null, { timeout: 120000 }),
]);

// 1. Sign in both PC clients as Guest Operators
await p1.fill('#guestCallsignInput', 'HOST_ALPHA');
await p1.click('[data-guest-login]');
await p2.fill('#guestCallsignInput', 'FRIEND_BETA');
await p2.click('[data-guest-login]');

await Promise.all([
  p1.waitForFunction(() => !!window.__game.multiplayer.id && window.__game.multiplayer.ws?.readyState === 1 && /^\d{6}$/.test(window.__game.multiplayer.currentPrivateRoom?.code || ''), null, { timeout: 15000 }),
  p2.waitForFunction(() => !!window.__game.multiplayer.id && window.__game.multiplayer.ws?.readyState === 1 && /^\d{6}$/.test(window.__game.multiplayer.currentPrivateRoom?.code || ''), null, { timeout: 15000 }),
]);

const p1Info = await p1.evaluate(() => ({
  id: window.__game.multiplayer.id,
  uid: window.__game.multiplayer.playerUid,
  privCode: window.__game.multiplayer.currentPrivateRoom?.code,
  partyCode: window.__game.multiplayer.currentParty?.code,
}));
const p2Info = await p2.evaluate(() => ({
  id: window.__game.multiplayer.id,
  uid: window.__game.multiplayer.playerUid,
  privCode: window.__game.multiplayer.currentPrivateRoom?.code,
}));
assert.match(p1Info.privCode, /^\d{6}$/, 'Pre-generated private room code must be 6 digits (only numbers)');
assert.match(p2Info.privCode, /^\d{6}$/, 'Friend pre-generated private room code must be 6 digits (only numbers)');
assert.notEqual(p1Info.privCode, p2Info.privCode, 'Each host gets a unique random numeric code');

// 2. Real UID Friend Search check: non-existent UID must return NOT AVAILABLE; real UID finds Friend
await p1.click('[data-act="social"]');
await p1.fill('#uidSearchInput', 'UID-99999999');
await p1.click('#btnSearchUid');
await p1.waitForSelector('#uidSearchResult', { timeout: 8000 });
const missingText = await p1.textContent('#uidSearchResult');
assert.ok(missingText.includes('NOT AVAILABLE'), `Missing UID must show NOT AVAILABLE (got ${missingText})`);

await p1.fill('#uidSearchInput', p2Info.uid);
await p1.click('#btnSearchUid');
await p1.waitForFunction(() => !!window.__game.multiplayer.lastSearchResult?.results?.length, null, { timeout: 8000 });
await p1.click('[data-send-friend-req]');
await p2.evaluate((uid) => window.__game.multiplayer.acceptFriendRequest(uid), p1Info.uid);
await p1.waitForFunction(() => window.__game.multiplayer.realFriends.length === 1, null, { timeout: 8000 });
await p1.click('[data-act="home"]');

// Speed up multi-tab headless rendering
await Promise.all([
  p1.evaluate(() => { window.__qaSkipRender = true; }),
  p2.evaluate(() => { window.__qaSkipRender = true; }),
]);

// 2b. Verify opening RANDOM MATCH and closing (×) returns straight to Home Lobby (never a blank screen!)
await p1.click('[data-act="mp-random"]');
await p1.waitForFunction(() => window.__game.multiplayer.panel.classList.contains('open') && !window.__game.menu.isOpen, null, { timeout: 5000 });
await p1.click('.mp-panel [data-close]');
await p1.waitForFunction(() => !window.__game.multiplayer.panel.classList.contains('open') && window.__game.menu.isOpen && window.__game.menu.page === 'home', null, { timeout: 5000 });

// 3. Part 1: PRIVATE ROOM via dedicated bottom dock button [data-act="mp-private"]
// Host opens dedicated 3D Private Room waiting view -> sees 3D character + numeric code; copies code & Friend pastes code & joins
await p1.click('[data-act="mp-private"]');
await p2.click('[data-act="mp-private"]');
await Promise.all([
  p1.waitForSelector('[data-pr-code]', { timeout: 8000 }),
  p2.waitForSelector('[data-pr-code]', { timeout: 8000 }),
]);
const shownPrivCode = (await p1.textContent('[data-pr-code]')).trim();
assert.equal(shownPrivCode, p1Info.privCode, 'Private Room waiting screen shows pre-generated 6-digit code');
assert.equal(await p1.evaluate(() => window.__game.lobby.visible), true, '3D Hangar character stays visible in Private Room');
await p1.click('#btnPrCopyCode');
await p1.waitForFunction(() => document.querySelector('#btnPrCopyCode')?.textContent?.includes('COPIED'), null, { timeout: 4000 });

await p2.fill('#prJoinInput', shownPrivCode);
await p2.click('#btnPrJoin');
await Promise.all([
  p1.waitForFunction(() => (window.__game.multiplayer.currentPrivateRoom?.members?.length || 0) === 2 && (window.__game.lobby?.characters?.length || 0) >= 2, null, { timeout: 10000 }),
  p2.waitForFunction(() => (window.__game.multiplayer.currentPrivateRoom?.members?.length || 0) === 2 && (window.__game.lobby?.characters?.length || 0) >= 2, null, { timeout: 10000 }),
]);

// Live Private Room Chat check inside the 3D Room view
await p1.fill('#prRoomChatInput', 'Drop Ashfall south!');
await p1.click('#btnPrRoomChatSend');
await p2.waitForFunction(() => (document.querySelector('#prRoomChatLog')?.textContent || '').includes('Drop Ashfall south!'), null, { timeout: 8000 });

// Launch Private Room Battle Royale together from the room waiting view
await p1.click('[data-pr-mode="br"]');
await p1.click('#btnPrStartMatch');
try {
  await Promise.all([
    p1.waitForFunction(() => window.__game.started && window.__game.mode.battleRoyale && window.__game.multiplayer.remote.size === 1, null, { timeout: 60000 }),
    p2.waitForFunction(() => window.__game.started && window.__game.mode.battleRoyale && window.__game.multiplayer.remote.size === 1, null, { timeout: 60000 }),
  ]);
} catch (err) {
  const s1 = await p1.evaluate(() => ({ started: window.__game.started, room: window.__game.multiplayer.room, remote: window.__game.multiplayer.remote.size, br: window.__game.mode?.battleRoyale }));
  const s2 = await p2.evaluate(() => ({ started: window.__game.started, room: window.__game.multiplayer.room, remote: window.__game.multiplayer.remote.size, br: window.__game.mode?.battleRoyale }));
  console.error('PR START DEBUG:', { s1, s2, errs1, errs2 });
  throw err;
}

// Verify WebRTC Voice Mic activates & pairs cleanly
const micState = await p1.evaluate(async () => {
  const ok = await window.__game.multiplayer.voice();
  return { ok, peers: window.__game.multiplayer.peers.size };
});
assert.equal(micState.ok, true, 'Voice mic must enable cleanly');
assert.equal(micState.peers, 1, 'Host must establish WebRTC audio peer to Friend');
await p2.waitForFunction(() => window.__game.multiplayer.peers.size === 1, null, { timeout: 10000 });

// Verify BR AI fair targeting cap
const attackerCapCheck = await p1.evaluate(() => {
  const g = window.__game;
  g.airdrop.cancel?.();
  g.player.deploymentState = 'on-foot';
  g.player.position.set(0, 12, 0);
  const nearBots = g.bots.slice(0, 6);
  nearBots.forEach((b, i) => {
    b.team = 10 + i; b.brState = 'on-foot'; b.deploymentState = 'on-foot'; b.hasGun = true;
    const ang = (i / 6) * Math.PI * 2;
    b.position.set(Math.cos(ang) * 28, 12, Math.sin(ang) * 28);
    b.agent?.teleport?.(b.position);
    b.memory.set(g.player, { seen: 2, react: 0.2, spotted: true, spottedAt: g.time - 1, visible: true, lastPos: g.player.position.clone(), lastTime: g.time, vel: g.player.position.clone().multiplyScalar(0) });
  });
  for (const b of nearBots) b.selectTarget();
  return nearBots.filter((b) => b.target === g.player).length;
});
assert.ok(attackerCapCheck <= 2 && attackerCapCheck >= 1, `Simultaneous BR attackers on player capped <= 2 (got ${attackerCapCheck})`);

// 4. Leave to Home Lobby & click CLASH SQUAD pill directly (verifying ZERO CSS button overlap!)
await Promise.all([
  p1.evaluate(() => window.__game.menu.action('leave')),
  p2.evaluate(() => window.__game.menu.action('leave')),
]);
await p1.waitForSelector('[data-party-mode="strike-squad"]', { timeout: 10000 });
await p1.click('[data-party-mode="strike-squad"]');
await p1.waitForFunction(() => ['strike-squad', 'strike'].includes(window.__game.multiplayer.currentParty?.mode), null, { timeout: 8000 });

// Join Squad Code & deploy Clash Squad together
await p2.click('[data-toggle-drawer="squad"]');
await p2.fill('#inputPartyCode', p1Info.partyCode);
await p2.click('#btnJoinPartyCode');
await Promise.all([
  p1.waitForFunction(() => (window.__game.multiplayer.currentParty?.members?.length || 0) === 2, null, { timeout: 10000 }),
  p2.waitForFunction(() => (window.__game.multiplayer.currentParty?.members?.length || 0) === 2, null, { timeout: 10000 }),
]);
await p1.click('[data-party-start-btn]');
await Promise.all([
  p1.waitForFunction(() => window.__game.started && window.__game.mode.clashSquad && window.__game.multiplayer.remote.size === 1, null, { timeout: 30000 }),
  p2.waitForFunction(() => window.__game.started && window.__game.mode.clashSquad && window.__game.multiplayer.remote.size === 1, null, { timeout: 30000 }),
]);

// 5. Part 2: RANDOM MATCH from Home Lobby ([data-act="mp-random"])
await Promise.all([
  p1.evaluate(() => window.__game.menu.action('leave')),
  p2.evaluate(() => window.__game.menu.action('leave')),
]);
await p1.click('[data-act="mp-random"]');
await p2.click('[data-act="mp-random"]');
await p1.click('[data-mp-pane="random"] [data-set-mode="tdm"]');
await p2.click('[data-mp-pane="random"] [data-set-mode="tdm"]');
await p1.click('[data-random-online]');
await p2.click('[data-random-online]');

await Promise.all([
  p1.waitForFunction(() => window.__game.started && window.__game.multiplayer.room.startsWith('PUB_TDM_') && window.__game.multiplayer.remote.size === 1, null, { timeout: 30000 }),
  p2.waitForFunction(() => window.__game.started && window.__game.multiplayer.room.startsWith('PUB_TDM_') && window.__game.multiplayer.remote.size === 1, null, { timeout: 30000 }),
]);

// 6. Test explicit CREATE PRIVATE MATCH from Social automatically opens the 3D Private Room waiting view with 6-digit numeric code
await Promise.all([
  p1.evaluate(() => window.__game.menu.action('leave')),
  p2.evaluate(() => window.__game.menu.action('leave')),
]);
await p1.click('[data-act="social"]');
await p1.click('[data-room-create]');
await p1.waitForFunction(() => window.__game.menu.page === 'private-room' && window.__game.lobby.visible && /^\d{6}$/.test(window.__game.multiplayer.currentPrivateRoom?.code || ''), null, { timeout: 10000 });
const autoOpenedCode = (await p1.textContent('[data-pr-code]')).trim();
assert.match(autoOpenedCode, /^\d{6}$/, 'Created room must redirect straight into 3D Private Room waiting view with 6-digit code');

assert.equal(errs1.length, 0, `Host errors: ${errs1.join(' | ')}`);
assert.equal(errs2.length, 0, `Friend errors: ${errs2.join(' | ')}`);

console.log(JSON.stringify({
  ok: true,
  p1PrivCode: p1Info.privCode,
  autoOpenedCode,
  uidSearchMissingOk: true,
  uidFriendAdded: true,
  roomChatSynced: true,
  micState,
  attackerCapCheck,
  clashSquadOk: true,
  randomMatchOk: true,
}, null, 2));
console.log('PASS ALL MULTIPLAYER, PRIVATE ROOM, UID, CHAT, MIC & RANDOM MATCH VERIFICATIONS');

await browser.close();
