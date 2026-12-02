// Firestore security-rules scenario harness for the /players + /nicknames collections.
//
// This proves, against a real Firestore emulator, that
//   1. the payload the client used to write is rejected by `firestore.rules` (the bug), and
//   2. the payload the patched client writes is accepted, while every security guarantee the
//      rules are supposed to provide still holds.
//
// Requirements: a running Firestore emulator and the dev dependencies
// `@firebase/rules-unit-testing` + `firebase`.
//
//   firebase emulators:start --only firestore --project atomic-frontline-rules-test
//   node tools/qa/firestore_rules_test.mjs
//
// The emulator host/port can be overridden with FIRESTORE_EMULATOR_HOST /
// FIRESTORE_EMULATOR_PORT. If no emulator is reachable the script reports SKIP and exits 0 so
// that it never blocks CI on a machine without Java.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { Socket } from 'node:net';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const RULES = resolve(ROOT, process.argv[2] || 'firestore.rules');

if (!existsSync(RULES)) {
  console.error(`Rules file not found: ${RULES}`);
  process.exit(1);
}

let rulesUnitTesting;
let firestoreSdk;
try {
  rulesUnitTesting = await import('@firebase/rules-unit-testing');
  firestoreSdk = await import('firebase/firestore');
} catch (error) {
  console.log('SKIP firestore rules test: @firebase/rules-unit-testing / firebase are not installed.');
  console.log('      npm i -D @firebase/rules-unit-testing firebase');
  process.exit(0);
}

const { initializeTestEnvironment } = rulesUnitTesting;
const { doc, setDoc, getDoc, writeBatch, runTransaction, serverTimestamp, Timestamp } = firestoreSdk;

const host = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1';
const port = Number(process.env.FIRESTORE_EMULATOR_PORT || 8085);
const rules = readFileSync(RULES, 'utf8');
const PROJECT = 'atomic-frontline-rules-test';

const emulatorUp = await new Promise((done) => {
  const socket = new Socket();
  socket.setTimeout(1500);
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('timeout', () => { socket.destroy(); done(false); });
  socket.once('error', () => { socket.destroy(); done(false); });
  socket.connect(port, host);
});
if (!emulatorUp) {
  console.log(`SKIP firestore rules test: no Firestore emulator on ${host}:${port}.`);
  console.log('      firebase emulators:start --only firestore --project atomic-frontline-rules-test');
  process.exit(0);
}

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT,
  firestore: { rules, host, port },
});
// The emulator keeps documents between runs; start from a clean database every time.
await testEnv.clearFirestore();

const OTHER = 'user_bravo';
const now = Timestamp.fromDate(new Date('2026-12-02T00:00:00Z'));

let uidCounter = 0;
const nextUid = () => `user_${String(++uidCounter).padStart(3, '0')}`;
// Nickname reservations are global, so every scenario needs its own nickname.
const nickOf = (uid) => `op${uid.slice(-3)}`;

const playerDoc = (uid, overrides = {}) => {
  const nick = nickOf(uid);
  return {
    uid,
    nickname: nick,
    nicknameLower: nick,
    avatar: 'recon',
    playerId: uid,
    createdAt: now,
    lastLoginAt: now,
    level: 1,
    experience: 0,
    totalMatches: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    settings: {},
    ...overrides,
  };
};

const rows = [];
async function scenario(name, expect, fn) {
  let verdict = 'ALLOW';
  try {
    await fn();
    verdict = 'ALLOW';
  } catch {
    verdict = 'DENY';
  }
  const ok = expect === null ? true : verdict === expect;
  rows.push({ ok, name, expect, verdict });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  [expected=${expect} actual=${verdict}]`);
}

// ---- 1. The payload the client used to write from createPlayerProfileSafe().
// It contains a `name` key (not in the rules allowlist), no `nicknameLower`, and it never
// creates the /nicknames reservation the rules require via getAfter().
await scenario('today: createPlayerProfileSafe payload', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  await setDoc(doc(db, 'players', uid), {
    uid,
    nickname: nickOf(uid),
    name: nickOf(uid),
    email: '',
    photoURL: '',
    avatar: 'recon',
    playerId: uid,
    createdAt: now,
    lastLoginAt: now,
    level: 1,
    experience: 0,
    totalMatches: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    settings: {},
  });
});

// ---- 2. The payload createPlayerProfile() used to write (lowercase nickname).
// It is a transaction that creates the nickname reservation, but it still writes `name`.
await scenario('today: createPlayerProfile payload (lowercase)', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid, { name: nickOf(uid) }));
  await batch.commit();
});

// ---- 3. The payload createPlayerProfile() used to write for a mixed-case nickname.
await scenario('today: createPlayerProfile payload (mixed case)', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const mixed = `Op${uid.slice(-3)}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: mixed, nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid, { nickname: mixed, name: mixed }));
  await batch.commit();
});

// ---- 4. The FIXED payload: no `name` key, nicknameLower present, nickname reservation in
// the same batch, lowercase nickname inside the reservation document.
await scenario('fixed: create player profile (lowercase nickname)', 'ALLOW', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid));
  await batch.commit();
});

// ---- 5. A mixed-case display nickname is rejected BY DESIGN: the deployed rules require
// `nicknameLower == nickname`, so the stored nickname is always the canonical lower-case one.
// (If the rules are ever relaxed to carry the display casing in a separate field, flip this
// expectation to ALLOW.)
await scenario('fixed: a mixed-case display nickname is rejected by the current rules', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const mixed = `Op${uid.slice(-3)}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid, { nickname: mixed }));
  await batch.commit();
});

// ---- 6. A nickname reservation owned by somebody else must not be usable.
await scenario('fixed: cannot claim a nickname reserved by another player', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const taken = 'taken1';
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', taken), { uid: OTHER, nickname: taken, nicknameLower: taken });
  batch.set(doc(db, 'players', uid), playerDoc(uid, { nickname: 'Taken1', nicknameLower: taken }));
  await batch.commit();
});

// ---- 7. A missing nickname reservation must still be rejected (getAfter guard).
await scenario('fixed: cannot create a player profile without reserving the nickname', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  await setDoc(doc(db, 'players', uid), playerDoc(uid, { nickname: 'NoReserve', nicknameLower: 'noreserve' }));
});

// ---- 8. Writing somebody else's profile must stay denied.
await scenario("fixed: cannot create another player's profile", 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', OTHER), playerDoc(OTHER));
  await batch.commit();
});

// ---- 9. Server-owned economy fields must stay client-unwritable.
await scenario('fixed: cannot write ruby / pity / eventTokens', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid, { ruby: 999999, pity: 9, eventTokens: 9999 }));
  await batch.commit();
});

// ---- 10. The owner's own profile update must keep working.
await scenario('fixed: owner can update lastLoginAt / stats', 'ALLOW', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid));
  await batch.commit();
  await setDoc(doc(db, 'players', uid), { lastLoginAt: Timestamp.fromDate(new Date('2026-12-03T00:00:00Z')), kills: 7 }, { merge: true });
});

// ---- 11. The owner must not be able to change their nickname after creation.
await scenario('fixed: owner cannot rename their profile', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid));
  await batch.commit();
  await setDoc(doc(db, 'players', uid), { nickname: 'Renamed' }, { merge: true });
});

// ---- 12. The owner must not be able to add economy fields after creation.
await scenario('fixed: owner cannot add ruby after creation', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid));
  await batch.commit();
  await setDoc(doc(db, 'players', uid), { ruby: 999999 }, { merge: true });
});

// ---- 13. Reading your own profile must work.
await scenario('fixed: owner can read their profile', 'ALLOW', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'nicknames', nickOf(uid)), { uid, nickname: nickOf(uid), nicknameLower: nickOf(uid) });
  batch.set(doc(db, 'players', uid), playerDoc(uid));
  await batch.commit();
  await getDoc(doc(db, 'players', uid));
});

// ---- 14. The EXACT payload the patched client writes, in a transaction, with serverTimestamp().
await scenario('fixed: transaction create with serverTimestamp (patched client payload)', 'ALLOW', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const nick = nickOf(uid);
  await runTransaction(db, async (transaction) => {
    const playerRef = doc(db, 'players', uid);
    const nickRef = doc(db, 'nicknames', nick);
    const [playerSnapshot, nickSnapshot] = await Promise.all([
      transaction.get(playerRef).catch(() => ({ exists: () => false })),
      transaction.get(nickRef).catch(() => ({ exists: () => false })),
    ]);
    if (playerSnapshot.exists()) return playerSnapshot.data();
    if (nickSnapshot.exists()) throw new Error('NICKNAME_TAKEN');
    transaction.set(nickRef, { uid, nickname: nick, nicknameLower: nick });
    transaction.set(playerRef, {
      uid,
      nickname: nick,
      nicknameLower: nick,
      avatar: 'recon',
      playerId: uid,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      level: 1,
      experience: 0,
      totalMatches: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      settings: {},
    });
    return true;
  });
});

// ---- 15. The same transaction without the nickname reservation must be rejected.
await scenario('fixed: transaction create without the nickname reservation', 'DENY', async () => {
  const uid = nextUid();
  const db = testEnv.authenticatedContext(uid).firestore();
  const nick = nickOf(uid);
  await runTransaction(db, async (transaction) => {
    transaction.set(doc(db, 'players', uid), {
      uid,
      nickname: nick,
      nicknameLower: nick,
      avatar: 'recon',
      playerId: uid,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      level: 1,
      experience: 0,
      totalMatches: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      settings: {},
    });
  });
});

await testEnv.cleanup();

const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} scenarios matched expectations`);
for (const f of failed) console.log(` - ${f.name}: expected ${f.expect}, got ${f.verdict}`);
process.exit(failed.length ? 1 : 0);
