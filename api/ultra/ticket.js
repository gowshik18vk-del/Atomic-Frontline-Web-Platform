import { inspectHmacToken, readJsonBody, sendJson, signHmacToken, verifyFirebaseBearer } from '../_lib/auth.js';
import { ULTRA_BUILD_SLOTS } from './_catalog.js';

/**
 * Issues a short-lived download ticket for a paid Ultra build.
 * Requires BOTH a signed-in Firebase user and a valid Ultra license bound to that user.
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

    const ticket = signHmacToken({ role: 'download', uid: caller.uid, slot, ultra: true }, 15 * 60 * 1000);
    return sendJson(res, 200, {
      slot,
      fileName: spec.fileName,
      sizeBytes: spec.sizeBytes,
      downloadUrl: `/api/ultra/download/${encodeURIComponent(slot)}?ticket=${encodeURIComponent(ticket)}`,
    });
  } catch (err) {
    return sendJson(res, err?.status || 401, { error: err?.message || 'Sign in required to download Atomic Frontline Ultra.' });
  }
}
