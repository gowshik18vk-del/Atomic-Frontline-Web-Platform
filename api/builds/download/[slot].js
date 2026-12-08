import { getHmacSecretInfo, inspectHmacToken, sendJson, verifyFirebaseBearer } from '../../_lib/auth.js';
import { BUILD_SLOTS, resolveReleaseAsset } from '../_catalog.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const rawSlot = req.query?.slot || decodeURIComponent(parsedUrl.pathname.split('/').filter(Boolean).pop() || '');
  const slot = Array.isArray(rawSlot) ? rawSlot[0] : String(rawSlot || '');
  const spec = BUILD_SLOTS[slot];
  if (!spec) {
    return sendJson(res, 404, { error: 'Build file not available.' });
  }

  const rawTicket =
    req.query?.ticket ??
    parsedUrl.searchParams.get('ticket') ??
    req.headers?.['x-download-ticket'] ??
    '';
  const ticket = Array.isArray(rawTicket) ? String(rawTicket[0] || '').trim() : String(rawTicket || '').trim();
  const inspected = ticket ? inspectHmacToken(ticket) : { ok: false, reason: 'missing_ticket', data: null };
  const ticketData = inspected.ok ? inspected.data : null;

  if (!ticketData || ticketData.role !== 'download' || ticketData.slot !== slot) {
    try {
      await verifyFirebaseBearer(req);
    } catch (err) {
      const reason = !inspected.ok
        ? inspected.reason
        : ticketData?.role !== 'download'
          ? 'wrong_role'
          : 'slot_mismatch';
      const { source } = getHmacSecretInfo();
      console.warn('[builds/download] auth rejected', {
        method: req.method,
        slot,
        reason,
        secretSource: source,
        hasQueryTicket: Boolean(req.query?.ticket),
        hasUrlTicket: Boolean(parsedUrl.searchParams.get('ticket')),
      });
      res.setHeader('x-auth-reason', `${reason}:${source === 'EPHEMERAL_SECRET' ? 'ephemeral' : 'configured'}`);
      return sendJson(res, err?.status || 401, { error: 'Authentication required to download game builds.' });
    }
  }

  try {
    const { asset, token } = await resolveReleaseAsset(spec);
    const sizeBytes = Number(asset.size) || spec.sizeBytes;
    const safeName = spec.fileName.replace(/"/g, '');

    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.setHeader('content-type', spec.contentType);
      res.setHeader('content-length', String(sizeBytes));
      res.setHeader('content-disposition', `attachment; filename="${safeName}"`);
      res.setHeader('cache-control', 'no-store');
      return res.end();
    }

    const redirectRes = await fetch(asset.url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: 'application/octet-stream',
        'User-Agent': 'AtomicFrontline-Vercel-Builds',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const cdnUrl = redirectRes.headers.get('location');
    if ((redirectRes.status === 301 || redirectRes.status === 302) && cdnUrl) {
      res.statusCode = 302;
      res.setHeader('location', cdnUrl);
      res.setHeader('cache-control', 'no-store');
      return res.end();
    }

    if (redirectRes.ok && redirectRes.url) {
      res.statusCode = 302;
      res.setHeader('location', redirectRes.url);
      res.setHeader('cache-control', 'no-store');
      return res.end();
    }

    return sendJson(res, 502, { error: `Unable to initiate CDN download (${redirectRes.status}).` });
  } catch (err) {
    return sendJson(res, err?.status || 502, { error: err?.message || 'Unable to serve build download.' });
  }
}
