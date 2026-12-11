/**
 * Local smoke test for the paid Atomic Frontline Ultra API routes.
 * Run with: node scripts/test-ultra-api.mjs
 *
 * Boots the real dev server (server/multiplayer.js) on a spare port and checks that:
 *  - /api/ultra/pricing returns the fixed ₹500 / $5 price.
 *  - /api/ultra/ticket refuses an unauthenticated caller.
 *  - /api/ultra/download/:slot refuses a request without a paid ticket (402).
 *  - The free /api/builds/local route still works (standard build untouched).
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8099;
const BASE = `http://127.0.0.1:${PORT}`;

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  PASS  ${name}`);
  else { console.log(`  FAIL  ${name} ${extra}`); failures++; }
}

const child = spawn(process.execPath, ['server/multiplayer.js'], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE}/api/builds/local`);
      if (res.ok) return true;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  return false;
}

console.log('\n=== Paid Ultra API routes ===\n');

const up = await waitForServer();
if (!up) {
  console.log('  FAIL  dev server did not start');
  child.kill();
  process.exit(1);
}

// ------------------------------------------------------------------- pricing
{
  const res = await fetch(`${BASE}/api/ultra/pricing`);
  const data = await res.json().catch(() => ({}));
  check('GET /api/ultra/pricing returns 200', res.status === 200, `got ${res.status}`);
  check('pricing base is ₹500', data.baseInr === 500, `got ${data.baseInr}`);
  check('pricing USD is $5', data.usdAmount === 5, `got ${data.usdAmount}`);
}

// -------------------------------------------------------------------- ticket
{
  const res = await fetch(`${BASE}/api/ultra/ticket`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slot: 'pc-ultra-installer' }),
  });
  check('POST /api/ultra/ticket without auth returns 401', res.status === 401, `got ${res.status}`);
}

// ------------------------------------------------------------------ download
{
  const res = await fetch(`${BASE}/api/ultra/download/pc-ultra-installer`);
  check('GET /api/ultra/download without a ticket returns 402', res.status === 402, `got ${res.status}`);
  const data = await res.json().catch(() => ({}));
  check('the 402 body explains the paid requirement', /ticket/i.test(data.error || ''), JSON.stringify(data));
}
{
  const res = await fetch(`${BASE}/api/ultra/download/not-a-slot?ticket=x.y`);
  check('an unknown Ultra slot returns 404', res.status === 404, `got ${res.status}`);
}
{
  const res = await fetch(`${BASE}/api/ultra/download/pc-ultra-installer?ticket=forged.payload`);
  check('a forged ticket returns 402', res.status === 402, `got ${res.status}`);
}

// ------------------------------------------------- the free build flow is intact
{
  const res = await fetch(`${BASE}/api/builds/local`);
  const data = await res.json().catch(() => ({}));
  check('GET /api/builds/local still returns 200', res.status === 200, `got ${res.status}`);
  check('the free build slots are still listed', !!data.builds, JSON.stringify(data).slice(0, 120));
}
{
  const res = await fetch(`${BASE}/api/builds/download/android`);
  check('the free download endpoint still exists (not 404)', res.status !== 404, `got ${res.status}`);
}

child.kill();
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}\n`);
process.exit(failures === 0 ? 0 : 1);
