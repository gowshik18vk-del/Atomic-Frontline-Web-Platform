import type { BannerCta, RoutePath } from './types';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns a human-readable countdown to the next Saturday 6:00 PM IST (18:00 +05:30) banner drop.
 */
export function getNextSaturdayIstCountdown(nowMs: number = Date.now()): string {
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const day = istNow.getUTCDay(); // 0=Sun .. 6=Sat
  const hour = istNow.getUTCHours();
  const minute = istNow.getUTCMinutes();

  let daysUntilSat = (6 - day + 7) % 7;
  if (daysUntilSat === 0 && (hour > 18 || (hour === 18 && minute >= 0))) {
    daysUntilSat = 7;
  }

  const targetIstMidnightUtcMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + daysUntilSat,
    18,
    0,
    0,
  );
  const diffMs = Math.max(0, targetIstMidnightUtcMs - (nowMs + IST_OFFSET_MS));
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Executes a configured banner CTA action against browser launch or SPA navigation.
 */
export function executeBannerCta(
  cta: BannerCta,
  onPlayBrowser: () => void,
  onNavigate: (path: RoutePath) => void,
  afterAction?: () => void,
): void {
  afterAction?.();
  if (cta.action === 'play') {
    onPlayBrowser();
    return;
  }
  onNavigate(cta.route ?? '/updates');
}

export function isSaturdayEveningIstWindow(nowMs: number = Date.now()): boolean {
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  return istNow.getUTCDay() === 6 && istNow.getUTCHours() >= 18;
}

export const BANNER_DISMISS_STORAGE_PREFIX = 'atomicfrontline.bannerDismissed.';

export function readBannerDismissed(bannerId: string): boolean {
  try {
    return sessionStorage.getItem(`${BANNER_DISMISS_STORAGE_PREFIX}${bannerId}`) === '1';
  } catch {
    return false;
  }
}

export function writeBannerDismissed(bannerId: string): void {
  try {
    sessionStorage.setItem(`${BANNER_DISMISS_STORAGE_PREFIX}${bannerId}`, '1');
  } catch {
    // sessionStorage unavailable
  }
}

export { DAY_MS };
