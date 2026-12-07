import { readJsonBody, sendJson, signHmacToken, verifyAdminPasscode, verifyFirebaseBearer } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const caller = await verifyFirebaseBearer(req);
    const body = await readJsonBody(req);
    if (!verifyAdminPasscode(body?.code)) {
      return sendJson(res, 403, { error: 'Invalid admin access code.' });
    }
    const sessionToken = signHmacToken({ uid: caller.uid, email: caller.email, role: 'admin' }, 8 * 60 * 60 * 1000);
    return sendJson(res, 200, {
      authorized: true,
      uid: caller.uid,
      email: caller.email,
      sessionToken,
    });
  } catch (err) {
    return sendJson(res, err?.status || 500, { error: err?.message || 'Admin verification failed.' });
  }
}
