import { readJsonBody, sendJson, signHmacToken, verifyFirebaseBearer } from '../_lib/auth.js';
import { BUILD_SLOTS } from './_catalog.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const caller = await verifyFirebaseBearer(req);
    const input = await readJsonBody(req);
    const slot = String(input?.slot || '').trim();
    const spec = BUILD_SLOTS[slot];
    if (!spec) {
      return sendJson(res, 404, { error: 'Requested build file is not available.' });
    }
    const ticket = signHmacToken({ role: 'download', uid: caller.uid, slot }, 15 * 60 * 1000);
    return sendJson(res, 200, {
      slot,
      fileName: spec.fileName,
      sizeBytes: spec.sizeBytes,
      downloadUrl: `/api/builds/download/${encodeURIComponent(slot)}?ticket=${encodeURIComponent(ticket)}`,
    });
  } catch (err) {
    return sendJson(res, err?.status || 401, { error: err?.message || 'Sign in required to download builds.' });
  }
}
