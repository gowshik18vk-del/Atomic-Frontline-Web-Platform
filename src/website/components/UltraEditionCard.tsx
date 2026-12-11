import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, CreditCard, Download, Lock, ShieldCheck, Zap } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AdminAuthState } from '../types';
import {
  ULTRA_BUILDS,
  createUltraCheckout,
  fetchUltraPricing,
  getUltraLicense,
  licenseMatchesUser,
  requestUltraDownload,
  triggerBrowserDownload,
  verifyUltraPayment,
  type UltraPricing,
} from '../services/ultraService';

interface UltraEditionCardProps {
  user: User | null;
  onOpenAuth: (reason?: string) => void;
  /** Admin auth lets the owner download the build before it goes on sale. */
  adminAuth?: AdminAuthState | null;
  /** When true the buy buttons are replaced by a "Coming Soon" button. */
  comingSoon?: boolean;
}

function loadRazorpaySdk(): Promise<boolean> {
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export const UltraEditionCard: React.FC<UltraEditionCardProps> = ({
  user,
  onOpenAuth,
  adminAuth = null,
  comingSoon = true,
}) => {
  const [pricing, setPricing] = useState<UltraPricing | null>(null);
  const [license, setLicense] = useState<string | null>(() => getUltraLicense());
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const unlocked = licenseMatchesUser(license, user?.uid);
  const isAdmin = !!adminAuth?.isAdmin;
  const canDownload = unlocked || isAdmin;
  const hasForeignLicense = !!license && !!user && !unlocked;

  useEffect(() => {
    fetchUltraPricing().then(setPricing).catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('ultra_session_id');
    if (!sessionId || !user) return;
    let cancelled = false;
    (async () => {
      setBusy(true);
      setStatus('Verifying Stripe payment…');
      try {
        const token = await verifyUltraPayment({ provider: 'stripe', sessionId, userId: user.uid });
        if (cancelled) return;
        setLicense(token);
        setStatus('Payment verified. Atomic Frontline Ultra is unlocked on this account.');
        window.history.replaceState({}, '', '/download');
      } catch (err) {
        if (!cancelled) setStatus(err instanceof Error ? err.message : 'Payment verification failed.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const startPayment = async (provider: 'razorpay' | 'stripe', currency: 'INR' | 'USD') => {
    if (!user) {
      onOpenAuth('Sign in to purchase Atomic Frontline Ultra.');
      return;
    }
    setBusy(true);
    setStatus(`Opening ${provider === 'razorpay' ? 'Razorpay' : 'Stripe'} checkout…`);
    try {
      const data = await createUltraCheckout(provider, currency, user.uid, `${window.location.origin}/download`);
      if (provider === 'stripe' && data.checkoutUrl) {
        window.location.href = String(data.checkoutUrl);
        return;
      }
      if (provider === 'razorpay') {
        const ok = await loadRazorpaySdk();
        if (!ok) throw new Error('Could not load the Razorpay checkout SDK.');
        const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        const rzp = new RazorpayCtor({
          key: data.keyId,
          amount: data.amount,
          currency: data.currency,
          name: 'Atomic Frontline Ultra',
          description: 'Full Game & 2GB Asset Pack (₹500 / $5)',
          order_id: data.orderId,
          handler: async (resp: Record<string, unknown>) => {
            setStatus('Verifying payment signature…');
            try {
              const token = await verifyUltraPayment({ provider: 'razorpay', userId: user.uid, ...resp });
              setLicense(token);
              setStatus('Payment verified. Atomic Frontline Ultra is unlocked on this account.');
            } catch (err) {
              setStatus(err instanceof Error ? err.message : 'Verification failed.');
            } finally {
              setBusy(false);
            }
          },
        });
        rzp.open();
        return;
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const download = async (slot: (typeof ULTRA_BUILDS)[number]['slot']) => {
    if (!user) {
      onOpenAuth('Sign in to download Atomic Frontline Ultra.');
      return;
    }
    if (!canDownload) {
      setStatus('Purchase Atomic Frontline Ultra to unlock the download.');
      return;
    }
    setBusy(true);
    setStatus('Authorizing paid download…');
    try {
      const { downloadUrl, fileName, admin } = await requestUltraDownload(
        slot,
        license,
        user,
        adminAuth?.localSessionToken ?? null,
      );
      triggerBrowserDownload(downloadUrl, fileName);
      setStatus(admin && !unlocked ? 'Admin download authorized. Check your browser downloads.' : 'Download authorized. Check your browser downloads.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Ultra download is locked.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-16 border border-[#D6A34A]/45 bg-[#14161A] p-6 sm:p-9">
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-tactical text-[11px] font-bold tracking-[0.24em] uppercase text-[#D6A34A] border border-[#D6A34A]/50 px-2.5 py-1">
              PAID PC EDITION
            </span>
            <span className="font-tactical text-[11px] font-bold tracking-[0.24em] uppercase text-[#A0A3A8]">
              SEPARATE .EXE // HIGH-END PC ONLY
            </span>
          </div>
          <h2 className="font-display font-bold uppercase leading-[0.88] text-5xl sm:text-6xl">
            ATOMIC FRONTLINE <span className="text-[#D6A34A]">ULTRA</span>
          </h2>
          <p className="text-[#A0A3A8] max-w-2xl">
            A separate premium PC build for high-end machines. The free Atomic Frontline builds and
            the smaller-device APKs are unchanged — Ultra is its own installer with its own engine
            profile, 120–144 Hz physics, and the 2 GB HD asset pack.
          </p>
          <ul className="grid sm:grid-cols-2 gap-2 text-sm text-[#F3F3F3]/85">
            {[
              'Ultra-realistic rendering: 4K shadows, full AO, god rays, SMAA',
              '120–144 Hz Rapier physics with 8–12 solver iterations',
              'Three presets: Cinematic, Performance, Realism',
              '4K / 8K HD texture pack (~2 GB installed)',
              'Separate app identity, saves, and desktop shortcut',
              'PC only — no mobile or low-end device changes',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#D6A34A]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 w-full border border-[#F3F3F3]/10 bg-[#0F1115] p-6 space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-tactical text-[11px] tracking-[0.2em] uppercase text-[#A0A3A8]">ONE-TIME PRICE</p>
              <p className="font-display font-bold text-5xl leading-none mt-1">
                ₹{pricing?.baseInr ?? 500}
                <span className="text-xl text-[#A0A3A8] ml-2">/ ${pricing?.usdAmount ?? 5}</span>
              </p>
            </div>
            <ShieldCheck className="w-9 h-9 text-[#D6A34A]" />
          </div>

          {canDownload ? (
            <div className="space-y-3">
              <p className="inline-flex items-center gap-2 text-sm text-[#7dff6a]">
                <CheckCircle2 className="w-4 h-4" />
                {unlocked ? 'Ultra license active on this account' : 'Admin access — download unlocked'}
              </p>
              {isAdmin && !unlocked && (
                <p className="inline-flex items-center gap-2 text-[11px] font-tactical uppercase tracking-[0.2em] text-[#D6A34A]">
                  <ShieldCheck className="w-3.5 h-3.5" /> Owner / admin build
                </p>
              )}
              {ULTRA_BUILDS.map((build) => (
                <button
                  key={build.slot}
                  type="button"
                  disabled={busy}
                  onClick={() => download(build.slot)}
                  className="af-btn-primary w-full h-12 px-5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  {build.label} · {build.sizeLabel}
                </button>
              ))}
            </div>
          ) : comingSoon ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setStatus('Atomic Frontline Ultra is in final preparation. The paid PC build goes live shortly — check back soon.')}
                className="af-btn-secondary w-full h-12 px-5 text-sm inline-flex items-center justify-center gap-2"
              >
                <Clock3 className="w-4 h-4" /> COMING SOON
              </button>
              <p className="text-[11px] text-[#A0A3A8] leading-relaxed">
                The separate Ultra .exe is being finalised. The free Atomic Frontline builds stay
                available now — Ultra launches at ₹{pricing?.baseInr ?? 500} / ${pricing?.usdAmount ?? 5}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {!user && (
                <p className="inline-flex items-center gap-2 text-sm text-[#D6A34A]">
                  <Lock className="w-4 h-4" /> Sign in to purchase and download
                </p>
              )}
              {hasForeignLicense && (
                <p className="text-xs text-red-300">
                  The saved Ultra license belongs to a different account. Sign in with the purchasing account or buy Ultra for this account.
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => startPayment('razorpay', 'INR')}
                className="af-btn-primary w-full h-12 px-5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Zap className="w-4 h-4" /> PAY ₹{pricing?.baseInr ?? 500} · RAZORPAY / UPI
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => startPayment('stripe', 'USD')}
                className="af-btn-secondary w-full h-12 px-5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <CreditCard className="w-4 h-4" /> PAY ${pricing?.usdAmount ?? 5} · STRIPE CARD
              </button>
              <p className="text-[11px] text-[#A0A3A8] leading-relaxed">
                Paid access is tied to your signed-in account. The Ultra installer is served only
                after the server verifies your license; the free Atomic Frontline downloads are
                unaffected.
              </p>
            </div>
          )}

          {status && (
            <p className="text-xs text-[#F3F3F3]/80 border-t border-[#F3F3F3]/10 pt-3" role="status" aria-live="polite">
              {status}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
