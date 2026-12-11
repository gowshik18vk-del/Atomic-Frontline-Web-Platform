import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ADMIN_CODE_SALT = 'atomic-frontline-admin-v1:';
const DEFAULT_ADMIN_CODE_HASH = 'b4e5359e6bc03c9587aaa3d100ba22d92664c1fde934e83df278a75cbbfa419b';
const FALLBACK_FIREBASE_WEB_KEY = 'AIzaSyAqbFQ3Msq_r0JETX6QZ_orArhiJblxDfk';
const EPHEMERAL_SECRET = randomBytes(32).toString('hex');

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body || '{}');
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16_384) {
      throw Object.assign(new Error('Request payload too large.'), { status: 413 });
    }
  }
  return JSON.parse(raw || '{}');
}

export async function verifyFirebaseBearer(req) {
  const authHeader = String(req.headers?.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw Object.assign(new Error('Authentication required. Please sign in first.'), { status: 401 });
  }
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 12_000) {
    throw Object.assign(new Error('Invalid authentication token.'), { status: 400 });
  }

  const apiKey =
    process.env.VITE_FIREBASE_API_KEY ||
    process.env.FIREBASE_API_KEY ||
    FALLBACK_FIREBASE_WEB_KEY;

  const idHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com';

  const lookup = await fetch(`${idHost}/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  const authData = await lookup.json().catch(() => ({}));
  const user = authData?.users?.[0];
  if (!lookup.ok || !user?.localId) {
    throw Object.assign(new Error('Sign-in expired. Please sign in again.'), { status: 401 });
  }
  return { uid: user.localId, email: user.email || '' };
}

export function verifyAdminPasscode(submittedCode) {
  const cleanCode = String(submittedCode || '').trim();
  if (!cleanCode || cleanCode.length > 64) return false;
  const expectedHex = process.env.ADMIN_ACCESS_CODE
    ? createHash('sha256').update(ADMIN_CODE_SALT + process.env.ADMIN_ACCESS_CODE).digest('hex')
    : DEFAULT_ADMIN_CODE_HASH;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = createHash('sha256').update(ADMIN_CODE_SALT + cleanCode).digest();
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export function getHmacSecretInfo() {
  if (process.env.DOWNLOAD_TICKET_SECRET) {
    return { secret: process.env.DOWNLOAD_TICKET_SECRET, source: 'DOWNLOAD_TICKET_SECRET' };
  }
  if (process.env.LOCAL_ADMIN_SECRET) {
    return { secret: process.env.LOCAL_ADMIN_SECRET, source: 'LOCAL_ADMIN_SECRET' };
  }
  if (process.env.ADMIN_SESSION_SECRET) {
    return { secret: process.env.ADMIN_SESSION_SECRET, source: 'ADMIN_SESSION_SECRET' };
  }
  if (process.env.GITHUB_RELEASE_TOKEN) {
    const derived = createHash('sha256')
      .update(`atomic-frontline-hmac-v1:${process.env.GITHUB_RELEASE_TOKEN}`)
      .digest('hex');
    return { secret: derived, source: 'GITHUB_RELEASE_TOKEN' };
  }
  return { secret: EPHEMERAL_SECRET, source: 'EPHEMERAL_SECRET' };
}

export function signHmacToken(payloadObj, ttlMs) {
  const { secret } = getHmacSecretInfo();
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ ...payloadObj, exp })).toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function inspectHmacToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { ok: false, reason: token ? 'malformed_token' : 'missing_token', data: null };
  }
  const [payload, sig] = token.split('.');
  if (!payload || !sig) {
    return { ok: false, reason: 'malformed_token', data: null };
  }
  const { secret } = getHmacSecretInfo();
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'signature_mismatch', data: null };
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.exp || Date.now() > data.exp) {
      return { ok: false, reason: 'expired', data: null };
    }
    return { ok: true, reason: 'ok', data };
  } catch {
    return { ok: false, reason: 'invalid_payload', data: null };
  }
}

export function verifyHmacToken(token) {
  const res = inspectHmacToken(token);
  return res.ok ? res.data : null;
}

/**
 * Verify a local admin session token (the one the dev/desktop server issues from
 * /api/admin/verify-code). It is signed with LOCAL_ADMIN_SECRET, which is separate from the
 * download-ticket secret, so it needs its own verifier.
 */
export function inspectAdminSession(token) {
  const secret = process.env.LOCAL_ADMIN_SECRET;
  if (!secret || !token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data?.role !== 'admin' || !data?.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}
