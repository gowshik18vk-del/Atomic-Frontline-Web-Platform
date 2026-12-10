import crypto from 'node:crypto';
import { signHmacToken } from '../_lib/auth.js';

/**
 * Verifies a completed Razorpay signature or Stripe Checkout Session and issues a signed Ultra license token.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { provider = 'razorpay', userId = 'guest' } = req.body || {};

  if (provider === 'stripe') {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const { sessionId } = req.body || {};
    if (!stripeKey || !sessionId) return res.status(400).json({ error: 'Missing Stripe sessionId or key' });

    const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${stripeKey}` },
    });
    const session = await r.json();
    if (!r.ok || session.payment_status !== 'paid') {
      return res.status(402).json({ error: 'Payment not completed', status: session.payment_status || 'unpaid' });
    }
    const licenseToken = signHmacToken({ sub: userId, tier: 'ultra', provider: 'stripe', ref: session.id, iat: Date.now() }, 365 * 24 * 3600_000);
    return res.status(200).json({ unlocked: true, tier: 'ultra', licenseToken });
  }

  // Razorpay HMAC-SHA256 verification
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!rzpSecret || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ error: 'Missing Razorpay verification fields or secret' });
  }

  const expected = crypto
    .createHmac('sha256', rzpSecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(razorpay_signature), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Invalid Razorpay payment signature' });
  }

  const licenseToken = signHmacToken({
    sub: userId, tier: 'ultra', provider: 'razorpay', ref: razorpay_payment_id, iat: Date.now(),
  }, 365 * 24 * 3600_000);
  return res.status(200).json({ unlocked: true, tier: 'ultra', licenseToken });
}
