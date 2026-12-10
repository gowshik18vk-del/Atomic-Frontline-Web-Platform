// Atomic Frontline Ultra - ?500 INR / $5 USD Real Payment & Ultra Pack Modal

const STORAGE_KEY = 'atomicfrontline.ultra.license';

export function hasUltraLicense() {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

export function saveUltraLicense(token) {
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch { /* ignore */ }
}

export async function fetchUltraPricing() {
  try {
    const res = await fetch('/api/payments/rates');
    if (res.ok) return await res.json();
  } catch { /* offline fallback below */ }
  try {
    const fx = await fetch('https://open.er-api.com/v6/latest/INR');
    if (fx.ok) {
      const d = await fx.json();
      const rate = Number(d?.rates?.USD) || 0.0118;
      return { baseInr: 500, rateInrToUsd: rate, usdAmount: 5.00, rateSource: 'live-client' };
    }
  } catch { /* offline fallback */ }
  return { baseInr: 500, rateInrToUsd: 0.01, usdAmount: 5.00, rateSource: 'offline-fallback' };
}

function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

export function openUltraStoreModal(onUnlocked, userId = 'guest') {
  const existing = document.getElementById('af-ultra-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'af-ultra-modal';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(7,10,15,0.82);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;font-family:Rajdhani,sans-serif;color:#eef2f7;';

  const unlocked = hasUltraLicense();
  overlay.innerHTML = `
    <div style="width:min(480px,92vw);background:#121722;border:1px solid rgba(255,158,68,0.45);border-radius:12px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <span style="font-size:12px;letter-spacing:2px;color:#ff9e44;font-weight:700;">ATOMIC FRONTLINE ULTRA</span>
        <button id="af-ultra-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">✕</button>
      </div>
      <h2 style="margin:0 0 8px;font-size:24px;font-weight:700;">Ultra Weapon &amp; 2GB Asset Pack</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#94a3b8;line-height:1.45;">
        Unlocks Ultra 2.0x DPR &amp; SMAA Ultra rendering, Rapier3D dynamic debris &amp; ricochet ballistics, DE-50 Apex, VX-45 Vector, SP-12 Combat, and M82-X .50 BMG.
      </p>
      <div id="af-ultra-price" style="background:#0b0f17;border:1px solid #232c3d;border-radius:8px;padding:14px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div style="font-size:12px;color:#94a3b8;">PRICE (INR → USD LIVE)</div>
          <div style="font-size:26px;font-weight:700;color:#fff;">₹500 <span id="af-usd-eq" style="font-size:16px;color:#38bdf8;">($5.00 USD)</span></div>
        </div>
        <div id="af-rate-src" style="font-size:11px;color:#64748b;text-align:right;">Fetching rate…</div>
      </div>
      <div id="af-ultra-status" style="font-size:13px;color:#fbbf24;margin-bottom:12px;min-height:18px;">
        ${unlocked ? '? Ultra Pack Unlocked on this PC.' : ''}
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button id="af-pay-rzp" style="flex:1;min-width:170px;padding:12px;border:none;border-radius:8px;background:linear-gradient(135deg,#ff9e44,#e05a2b);color:#0b0f17;font-weight:700;font-size:15px;cursor:pointer;">
          Pay ₹500 (Razorpay / UPI)
        </button>
        <button id="af-pay-stripe" style="flex:1;min-width:170px;padding:12px;border:1px solid #38bdf8;border-radius:8px;background:rgba(56,189,248,0.12);color:#38bdf8;font-weight:700;font-size:15px;cursor:pointer;">
          Pay in USD (Stripe Card)
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const statusEl = overlay.querySelector('#af-ultra-status');
  overlay.querySelector('#af-ultra-close').onclick = () => overlay.remove();
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

  fetchUltraPricing().then((p) => {
    const usdEl = overlay.querySelector('#af-usd-eq');
    const srcEl = overlay.querySelector('#af-rate-src');
    if (usdEl) usdEl.textContent = `(~ $${p.usdAmount.toFixed(2)} USD)`;
    if (srcEl) srcEl.textContent = `1 INR = $${p.rateInrToUsd.toFixed(4)} (${p.rateSource})`;
  });

  const startPay = async (provider, currency) => {
    statusEl.textContent = `Initializing ${provider.toUpperCase()} checkout…`;
    try {
      const res = await fetch('/api/payments/create-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, currency, userId, returnUrl: location.origin }),
      });
      const data = await res.json();
      if (!res.ok) {
        statusEl.textContent = data.error || 'Payment gateway unavailable.';
        return;
      }
      if (provider === 'stripe' && data.checkoutUrl) {
        location.href = data.checkoutUrl;
        return;
      }
      if (provider === 'razorpay') {
        const ok = await loadRazorpaySdk();
        if (!ok) { statusEl.textContent = 'Failed to load Razorpay SDK.'; return; }
        const rzp = new window.Razorpay({
          key: data.keyId,
          amount: data.amount,
          currency: data.currency,
          name: 'Atomic Frontline Ultra',
          description: 'Full Game & Ultra Asset Pack (?500 / $5)',
          order_id: data.orderId,
          handler: async (resp) => {
            statusEl.textContent = 'Verifying payment signature…';
            const vr = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ provider: 'razorpay', userId, ...resp }),
            });
            const vd = await vr.json();
            if (vr.ok && vd.unlocked) {
              saveUltraLicense(vd.licenseToken);
              statusEl.textContent = '✓ Payment verified! Atomic Frontline Ultra unlocked.';
              onUnlocked?.(vd.licenseToken);
            } else {
              statusEl.textContent = vd.error || 'Verification failed.';
            }
          },
        });
        rzp.open();
      }
    } catch (err) {
      statusEl.textContent = `Checkout error: ${err?.message || err}`;
    }
  };

  overlay.querySelector('#af-pay-rzp').onclick = () => startPay('razorpay', 'INR');
  overlay.querySelector('#af-pay-stripe').onclick = () => startPay('stripe', 'USD');
}
