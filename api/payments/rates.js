// Live INR -> USD exchange rate endpoint for Atomic Frontline Ultra (₹500 INR / $5 USD base price).
const BASE_INR = 500;
const BASE_USD = 5;
const FALLBACK_INR_TO_USD = 0.01; // ₹500 = $5.00 fallback if offline
let cachedRate = { rate: FALLBACK_INR_TO_USD, fetchedAt: 0, source: 'fallback' };

export async function getInrToUsdRate() {
  const now = Date.now();
  if (now - cachedRate.fetchedAt < 3600_000 && cachedRate.source === 'live') {
    return cachedRate;
  }
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/INR', { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      const usd = Number(data?.rates?.USD);
      if (Number.isFinite(usd) && usd > 0.005 && usd < 0.05) {
        cachedRate = { rate: usd, fetchedAt: now, source: 'live' };
        return cachedRate;
      }
    }
  } catch {
    // Keep fallback rate when offline (e.g., standalone Electron PC mode)
  }
  return cachedRate;
}

export async function computeUltraPricing() {
  const fx = await getInrToUsdRate();
  return {
    product: 'atomic-frontline-ultra',
    title: 'Atomic Frontline Ultra — Full PC & 2GB Asset Pack',
    baseInr: BASE_INR,
    inrPaise: BASE_INR * 100,
    rateInrToUsd: fx.rate,
    usdAmount: BASE_USD,
    usdCents: BASE_USD * 100,
    rateSource: fx.source,
  };
}

export default async function handler(_req, res) {
  const pricing = await computeUltraPricing();
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).json(pricing);
}
