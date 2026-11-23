// Unit-test the multiplayer snapshot interpolation in isolation (no browser, no server).
// Mirrors Multiplayer._sampleRemote exactly: server-timestamp timeline + running-minimum clock offset.
//
// Run:  node tools/qa/interp_test.mjs

const INTERP_DELAY = 110;
const MAX_ESTIMATE_DELAY = 1000;

function shortestArc(dy) {
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  return dy;
}

// state: { snapshots:[{t(local arrive), ts(server), x,z,yaw}], clockOffset }
function sampleRemote(r) {
  const s = r.snapshots;
  if (s.length < 2) return null;
  const newest = s[s.length - 1];
  if (newest.ts) {
    const age = Date.now() - newest.ts;
    if (age >= 0 && age <= MAX_ESTIMATE_DELAY) {
      r.clockOffset = r.clockOffset == null ? age : Math.min(r.clockOffset, age);
    }
  }
  const serverNow = Date.now() - (r.clockOffset ?? 0);
  const renderT = serverNow - INTERP_DELAY;
  let a = s[0], b = s[1];
  for (let i = s.length - 1; i > 0; i--) {
    if (s[i - 1].ts <= renderT) { a = s[i - 1]; b = s[i]; break; }
  }
  const span = b.ts - a.ts;
  const k = span > 0 ? Math.min(1, Math.max(0, (renderT - a.ts) / span)) : 1;
  return {
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
    yaw: a.yaw + shortestArc(b.yaw - a.yaw) * k,
  };
}

let fail = 0;
function check(name, cond, detail) {
  if (!cond) { fail++; console.log('FAIL', name, detail ?? ''); }
  else console.log('PASS', name, detail ?? '');
}

// The server stamps packets with its own clock, which here is the local clock (same machine).
// `jitter` adds extra transit time to individual packets.
function build(steps, opts = {}) {
  const { speed = 3, jitter = null, drop = null } = opts;
  const snaps = [];
  const n = steps;
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    if (drop != null && i === drop) continue;
    const ts = now - (n - 1 - i) * 33.33;
    const delay = jitter ? jitter[i % jitter.length] : 0;
    snaps.push({ t: ts + delay, ts, x: speed * ((now - ts) / 1000), z: 0, yaw: 0 });
  }
  return { snapshots: snaps, clockOffset: null };
}

// 1. steady motion renders at the delayed server time
let r = build(40);
let s1 = sampleRemote(r);
const expectX = 3 * (INTERP_DELAY / 1000);
check('steady motion renders at (now - INTERP_DELAY)', Math.abs(s1.x - expectX) < 0.02,
  `got ${s1.x.toFixed(3)} expected ${expectX.toFixed(3)}`);

// 2. arrival jitter must not shift the rendered position
r = build(40, { jitter: [0, 12, -8, 5, 20] });
const s2 = sampleRemote(r);
check('arrival jitter does not shift the rendered position', Math.abs(s2.x - expectX) < 0.02,
  `got ${s2.x.toFixed(3)} expected ${expectX.toFixed(3)}`);

// 3. a dropped packet must not teleport the player
r = build(40, { drop: 38 });
const s3 = sampleRemote(r);
check('a dropped packet does not teleport', Math.abs(s3.x - expectX) < 0.05,
  `got ${s3.x.toFixed(3)} expected ~${expectX.toFixed(3)}`);

// 4. yaw interpolation takes the short way around the circle
const nowMs = Date.now();
const yawR = {
  snapshots: [
    { t: nowMs - 150, ts: nowMs - 150, x: 0, z: 0, yaw: 3.0 },
    { t: nowMs, ts: nowMs, x: 0, z: 0, yaw: -3.0 },
  ],
  clockOffset: 0,
};
const s4 = sampleRemote(yawR);
check('yaw takes the shortest arc', s4.yaw > 3.0 && s4.yaw < 3.3, `yaw=${s4.yaw.toFixed(3)}`);

// 5. a single snapshot must not crash
check('single snapshot returns null (no interpolation)',
  sampleRemote({ snapshots: [{ t: 0, ts: 0, x: 1, z: 1, yaw: 0 }], clockOffset: null }) === null);

// 6. the rendered position trails the truth by the delay
r = build(40);
const s6 = sampleRemote(r);
check('rendered position trails the truth by the delay', s6.x > 0.2 && s6.x < 0.5,
  `x=${s6.x.toFixed(3)} (expect ~${expectX.toFixed(3)})`);

// 7. regression: a stale newest packet must not inflate the clock offset
const stale = build(40);
stale.snapshots[stale.snapshots.length - 1].ts -= 5000;
stale.snapshots[stale.snapshots.length - 2].ts -= 5000;
sampleRemote(stale);
check('a stale packet does not inflate the clock offset', stale.clockOffset === null || stale.clockOffset <= 1000,
  `clockOffset=${stale.clockOffset}`);

// 8. a fresh packet establishes a clock offset
r = build(40);
sampleRemote(r);
check('a fresh packet establishes a clock offset', r.clockOffset !== null && r.clockOffset >= 0,
  `clockOffset=${r.clockOffset}`);

// 9. regression: a server clock far ahead of the local clock must not break the render point
const skewed = build(40);
skewed.snapshots.forEach(s => { s.ts += 600000; });
const s9 = sampleRemote(skewed);
check('a skewed server clock does not produce a bogus offset',
  skewed.clockOffset === null || skewed.clockOffset <= 1000, `clockOffset=${skewed.clockOffset}`);
check('a skewed server clock still yields a finite position', Number.isFinite(s9?.x), `x=${s9?.x}`);

console.log(fail === 0 ? '\nALL INTERPOLATION TESTS PASS' : `\n${fail} FAILURES`);
process.exit(fail === 0 ? 0 : 1);
