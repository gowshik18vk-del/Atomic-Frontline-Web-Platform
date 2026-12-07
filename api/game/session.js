import { randomUUID } from 'node:crypto';
import { sendJson, signHmacToken, verifyFirebaseBearer } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const caller = await verifyFirebaseBearer(req);
    const sessionId = randomUUID();
    const sessionToken = signHmacToken({ uid: caller.uid, email: caller.email, sessionId, role: 'play' }, 60 * 60 * 1000);
    return sendJson(res, 200, {
      authorized: true,
      uid: caller.uid,
      email: caller.email,
      sessionId,
      sessionToken,
    });
  } catch (err) {
    return sendJson(res, err?.status || 401, { error: err?.message || 'Authentication required.' });
  }
}
