import { inspectAdminSession, inspectHmacToken, readJsonBody, sendJson, signHmacToken, verifyFirebaseBearer } from '../_lib/auth.js';
import { ULTRA_BUILD_SLOTS } from './_catalog.js';

/**
 * Issues a short-lived download ticket for a paid Ultra build.
 * Requires BOTH a signed-in Firebase user and a valid Ultra license bound to that user.
 *
 * Admins can download without buying: either their UID is listed in ULTRA_ADMIN_UIDS, or they
 * present a valid local admin session (x-admin-session) for the same account.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const caller = await verifyFirebaseBearer(req);
    const input = await readJsonBody(req);
    const slot = String(input?.slot || '').trim();
    const spec = ULTRA_BUILD_SLOTS[slot];
    if (!spec) {
      return sendJson(res, 404, { error: 'Requested Ultra build is not available.' });
    }

    const adminUids = String(process.env.ULTRA_ADMIN_UIDS || '')
      .split(',')
      .map((uid) => uid.trim())
      .filter(Boolean);
    const adminSession = inspectAdminSession(req.headers?.['x-admin-session']);
    const isAdmin = adminUids.includes(caller.uid) || (!!adminSession && adminSession.uid === caller.uid);

    if (!isAdmin) {
      const license = String(input?.ultraLicense || '').trim();
      const inspected = license ? inspectHmacToken(license) : { ok: false, reason: 'missing_license', data: null };
      const data = inspected.ok ? inspected.data : null;
      if (!data || data.tier !== 'ultra' || data.sub !== caller.uid) {
        return sendJson(res, 402, {
          error: 'Atomic Frontline Ultra requires a paid license for this account.',
          requiresUltra: true,
          reason: inspected.reason || 'license_mismatch',
        });
      }
    }

    const ticket = signHmacToken({ role: 'download', uid: caller.uid, slot, ultra: true }, 15 * 60 * 1000);
    return sendJson(res, 200, {
      slot,
      fileName: spec.fileName,
      sizeBytes: spec.sizeBytes,
      admin: isAdmin,
      downloadUrl: `/api/ultra/download/${encodeURIComponent(slot)}?ticket=${encodeURIComponent(ticket)}`,
    });
  } catch (err) {
    return sendJson(res, err?.status || 401, { error: err?.message || 'Sign in required to download Atomic Frontline Ultra.' });
  }
}
