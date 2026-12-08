/**
 * Shared device detection (phone / tablet / desktop).
 *
 * Every subsystem used to re-implement this with slightly different rules, which is how a touch
 * laptop ended up on the phone quality profile while a tablet in landscape escaped it. One module,
 * one answer.
 *
 * `phone` is the aggressive profile (small screen + coarse pointer, or a mobile UA);
 * `tablet` gets the same optimised renderer but a slightly larger actor budget;
 * `touch` is true for any touch-capable device, including touch-screen laptops, and is only used to
 * enable the touch control layer when the primary pointer is actually coarse.
 */
export function detectDevice() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const ua = String(nav.userAgent || '');
  const maxTouch = Number(nav.maxTouchPoints || 0);
  const coarse = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  const touch = maxTouch > 0 || 'ontouchstart' in window || coarse;

  const screenW = Number(window.screen?.width || 0) || Number(window.innerWidth || 0) || 9999;
  const screenH = Number(window.screen?.height || 0) || Number(window.innerHeight || 0) || 9999;
  const minScreen = Math.min(screenW, screenH);
  const maxScreen = Math.max(screenW, screenH);

  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && maxTouch > 1);
  const android = /android/i.test(ua);
  // "Mobile" in the Android UA marks a handset; Android tablets omit it.
  const uaPhone = /iphone|ipod|windows phone|blackberry|iemobile|opera mini/i.test(ua)
    || (android && /mobile/i.test(ua));
  const uaTablet = /ipad/i.test(ua) || (android && !/mobile/i.test(ua)) || (/macintosh/i.test(ua) && maxTouch > 1);

  // A phone has either a mobile UA or a genuinely small coarse-pointer screen. A 1080p touch laptop
  // reports maxTouchPoints > 0 but a fine primary pointer and a large screen, so it stays desktop.
  const phone = uaPhone || (coarse && minScreen <= 520 && maxScreen <= 1000);
  const tablet = !phone && (uaTablet || (coarse && minScreen <= 1100));
  const mobile = phone || tablet;

  return { touch, coarse, phone, tablet, mobile, ios, android, minScreen, maxScreen };
}

/** True when the primary input is touch, i.e. the touch control layer should be shown. */
export function isTouchPrimary(device = detectDevice()) {
  return !!(device.coarse || device.phone || device.tablet);
}

/**
 * Returns the effective device profile considering the user's manual choice.
 * The user can override auto-detection via localStorage 'atomicfrontline.deviceChoice' ('pc' or 'mobile').
 * This is used by the renderer for quality/profile decisions.
 * Touch capability (coarse pointer) is still determined by hardware, not the choice.
 */
export function getSavedDeviceChoice() {
  if (typeof localStorage === 'undefined') return 'auto';
  const choice = localStorage.getItem('atomicfrontline.deviceChoice');
  return choice === 'pc' || choice === 'mobile' ? choice : 'auto';
}

export function getEffectiveDevice(device = detectDevice()) {
  const choice = getSavedDeviceChoice();
  if (choice === 'pc') {
    return { ...device, mobile: false, phone: false, tablet: false };
  }
  if (choice === 'mobile') {
    return { ...device, mobile: true, phone: true, tablet: false, coarse: true };
  }
  return device;
}
