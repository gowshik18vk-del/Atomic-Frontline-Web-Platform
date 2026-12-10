import { computeUltraPricing } from './rates.js';

/**
 * Creates a real payment checkout via Razorpay (INR ₹500 / UPI / Cards) or Stripe (USD converted).
 * Requires RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET or STRIPE_SECRET_KEY in environment variables.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { provider = 'razorpay', currency = 'INR', userId = 'guest', returnUrl = '' } = req.body || {};
  const pricing = await computeUltraPricing();

  if (provider === 'stripe') {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      return res.status(503).json({
        error: 'Stripe is not configured on this server. Set STRIPE_SECRET_KEY in .env to process real USD payments.',
        pricing,
      });
    }
    const useInr = String(currency).toUpperCase() === 'INR';
    const unitAmount = useInr ? pricing.inrPaise : pricing.usdCents;
    const stripeCurrency = useInr ? 'inr' : 'usd';
    const origin = returnUrl || req.headers.origin || 'https://atomic-frontline.vercel.app';

    const params = new URLSearchParams({
      mode: 'payment',
      'line_items[0][price_data][currency]': stripeCurrency,
      'line_items[0][price_data][unit_amount]': String(unitAmount),
      'line_items[0][price_data][product_data][name]': pricing.title,
      'line_items[0][quantity]': '1',
      success_url: `${origin}/?ultra_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?ultra_cancelled=1`,
      'metadata[userId]': String(userId),
      'metadata[baseInr]': String(pricing.baseInr),
    });

    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: data?.error?.message || 'Stripe checkout failed' });
    return res.status(200).json({ provider: 'stripe', sessionId: data.id, checkoutUrl: data.url, pricing });
  }

  // Default: Razorpay (native ₹500 INR + UPI/Cards, or USD converted)
  const rzpId = process.env.RAZORPAY_KEY_ID;
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET;
  if (!rzpId || !rzpSecret) {
    return res.status(503).json({
      error: 'Razorpay is not configured on this server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env to process real ₹500 INR payments.',
      pricing,
    });
  }

  const useUsd = String(currency).toUpperCase() === 'USD';
  const amount = useUsd ? pricing.usdCents : pricing.inrPaise;
  const rzpCurrency = useUsd ? 'USD' : 'INR';
  const auth = Buffer.from(`${rzpId}:${rzpSecret}`).toString('base64');

  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount,
      currency: rzpCurrency,
      receipt: `af_ultra_${Date.now()}`,
      notes: { userId: String(userId), baseInr: String(pricing.baseInr), usdAmount: String(pricing.usdAmount) },
    }),
  });
  const order = await r.json();
  if (!r.ok) return res.status(r.status).json({ error: order?.error?.description || 'Razorpay order creation failed' });

  return res.status(200).json({
    provider: 'razorpay',
    keyId: rzpId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    pricing,
  });
}
