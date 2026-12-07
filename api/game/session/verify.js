import { sendJson, verifyFirebaseBearer } from '../../_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const caller = await verifyFirebaseBearer(req);
    return sendJson(res, 200, { valid: true, uid: caller.uid, email: caller.email });
  } catch (err) {
    return sendJson(res, err?.status || 401, { valid: false, error: err?.message || 'Session expired.' });
  }
}
