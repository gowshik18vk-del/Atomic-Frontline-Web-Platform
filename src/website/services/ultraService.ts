import type { User } from 'firebase/auth';

export const ULTRA_LICENSE_KEY = 'atomicfrontline.ultra.license';

export interface UltraPricing {
  product: string;
  title: string;
  baseInr: number;
  inrPaise: number;
  rateInrToUsd: number;
  usdAmount: number;
  usdCents: number;
  rateSource: string;
}

export interface UltraBuildSlot {
  slot: 'pc-ultra-installer' | 'pc-ultra-portable';
  label: string;
  fileName: string;
  sizeLabel: string;
}

export const ULTRA_BUILDS: UltraBuildSlot[] = [
  { slot: 'pc-ultra-installer', label: 'WINDOWS INSTALLER', fileName: 'Atomic-Frontline-Ultra-1.0.0-Setup.exe', sizeLabel: '~2 GB installed' },
  { slot: 'pc-ultra-portable', label: 'WINDOWS PORTABLE', fileName: 'Atomic-Frontline-Ultra-1.0.0-Portable.exe', sizeLabel: '~2 GB installed' },
];

export function getUltraLicense(): string | null {
  try {
    return localStorage.getItem(ULTRA_LICENSE_KEY);
  } catch {
    return null;
  }
}

export function saveUltraLicense(token: string): void {
  try {
    localStorage.setItem(ULTRA_LICENSE_KEY, token);
  } catch {
    // ignore storage failures (private mode)
  }
}

/** Decode the signed license payload (signature is verified server-side). */
export function readUltraLicense(token: string | null): { sub?: string; tier?: string; exp?: number } | null {
  if (!token || !token.includes('.')) return null;
  try {
    const payload = token.split('.')[0];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function licenseMatchesUser(token: string | null, uid: string | undefined): boolean {
  if (!token || !uid) return false;
  const data = readUltraLicense(token);
  return data?.tier === 'ultra' && data?.sub === uid && (!data.exp || Date.now() < data.exp);
}

export async function fetchUltraPricing(): Promise<UltraPricing> {
  try {
    const res = await fetch('/api/ultra/pricing', { cache: 'no-store' });
    if (res.ok) return (await res.json()) as UltraPricing;
  } catch {
    // fall through
  }
  return {
    product: 'atomic-frontline-ultra',
    title: 'Atomic Frontline Ultra — Full PC & 2GB Asset Pack',
    baseInr: 500,
    inrPaise: 50000,
    rateInrToUsd: 0.01,
    usdAmount: 5,
    usdCents: 500,
    rateSource: 'offline-fallback',
  };
}

export async function createUltraCheckout(
  provider: 'razorpay' | 'stripe',
  currency: 'INR' | 'USD',
  userId: string,
  returnUrl: string,
): Promise<Record<string, unknown>> {
  const res = await fetch('/api/payments/create-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, currency, userId, returnUrl }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Payment gateway unavailable.');
  return data;
}

export async function verifyUltraPayment(payload: Record<string, unknown>): Promise<string> {
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data?.unlocked || !data?.licenseToken) {
    throw new Error(data?.error || 'Payment verification failed.');
  }
  saveUltraLicense(data.licenseToken);
  return data.licenseToken as string;
}

export async function requestUltraDownload(
  slot: UltraBuildSlot['slot'],
  license: string | null,
  user: User,
  adminToken?: string | null,
): Promise<{ downloadUrl: string; fileName: string; admin?: boolean }> {
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    authorization: `Bearer ${idToken}`,
  };
  if (adminToken) headers['x-admin-session'] = adminToken;
  const res = await fetch('/api/ultra/ticket', {
    method: 'POST',
    headers,
    body: JSON.stringify({ slot, ultraLicense: license || '' }),
  });
  const data = await res.json();
  if (!res.ok || !data?.downloadUrl) {
    throw new Error(data?.error || 'Ultra download is locked.');
  }
  return { downloadUrl: data.downloadUrl as string, fileName: data.fileName as string, admin: !!data.admin };
}

export function triggerBrowserDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
