// Per-weapon visual-effect tuning. Gameplay damage/velocity/spread stay in WeaponDefs.js; this file only
// drives presentation (tracer cadence, streak size, flash, casing, light) so an artist can retune the look
// without touching ballistics.
//
// `tracerEvery` is the number of *shots* between visible tracers (1 = every shot, 3 = every third round).
// `streak` is the visible length of the motion streak in metres (the bullet still travels at `speed`).
// `speed` is the visual travel speed; gameplay projectiles keep their real velocity in WeaponDefs.

/** Shared defaults per weapon class. */
export const CLASS_FX = {
  'Assault Rifle': {
    tracerEvery: 3, tracerWidth: 0.062, color: [1.0, 0.66, 0.24], streak: 4.5, speed: 340,
    flash: 1.0, flashDur: [0.04, 0.065], light: 16, lightRange: 9, casing: 'rifle',
  },
  'Battle Rifle': {
    tracerEvery: 3, tracerWidth: 0.064, color: [1.0, 0.7, 0.27], streak: 4.8, speed: 345,
    flash: 1.05, flashDur: [0.045, 0.07], light: 17, lightRange: 9, casing: 'rifle',
  },
  SMG: {
    tracerEvery: 3, tracerWidth: 0.05, color: [1.0, 0.6, 0.2], streak: 3.4, speed: 300,
    flash: 0.85, flashDur: [0.04, 0.058], light: 11, lightRange: 7, casing: 'smg',
  },
  'Marksman SMG': {
    tracerEvery: 2, tracerWidth: 0.056, color: [1.0, 0.64, 0.22], streak: 4.0, speed: 320,
    flash: 0.9, flashDur: [0.04, 0.06], light: 12, lightRange: 8, casing: 'smg',
  },
  LMG: {
    tracerEvery: 2, tracerWidth: 0.072, color: [1.0, 0.62, 0.18], streak: 5.4, speed: 350,
    flash: 1.1, flashDur: [0.045, 0.07], light: 18, lightRange: 10, casing: 'rifle',
  },
  'Marksman Rifle': {
    tracerEvery: 1, tracerWidth: 0.08, color: [1.0, 0.72, 0.3], streak: 6.0, speed: 380,
    flash: 1.35, flashDur: [0.055, 0.07], light: 24, lightRange: 13, casing: 'rifle', projectile: true,
  },
  'Sniper Rifle': {
    tracerEvery: 1, tracerWidth: 0.095, color: [1.0, 0.76, 0.36], streak: 7.0, speed: 400,
    flash: 1.7, flashDur: [0.055, 0.07], light: 32, lightRange: 16, casing: 'rifle', projectile: true,
    trail: true,
  },
  Shotgun: {
    tracerEvery: 1, tracerWidth: 0.038, color: [1.0, 0.58, 0.18], streak: 2.1, speed: 255,
    flash: 1.6, flashDur: [0.055, 0.07], light: 26, lightRange: 11, casing: 'shell',
  },
  Pistol: {
    tracerEvery: 2, tracerWidth: 0.044, color: [1.0, 0.64, 0.2], streak: 3.0, speed: 280,
    flash: 0.8, flashDur: [0.04, 0.055], light: 10, lightRange: 6, casing: 'pistol',
  },
};

/** Per-weapon overrides / explicit flags. */
export const WEAPON_FX = {
  m4: { tracerEvery: 3 },
  mcx: { tracerEvery: 2, tracerWidth: 0.066, color: [1.0, 0.78, 0.32], flash: 0.45, light: 7 },
  ak: { tracerEvery: 3, tracerWidth: 0.066, color: [1.0, 0.6, 0.18] },
  scar: { tracerEvery: 3 },
  mp5: { tracerEvery: 3, streak: 3.2 },
  vss: { tracerEvery: 2, tracerWidth: 0.058, color: [1.0, 0.72, 0.3], flash: 0.35, light: 5 },
  m24: { projectile: true, trail: true },
  awm: { projectile: true, trail: true, tracerWidth: 0.1, light: 36 },
  rpk: { tracerEvery: 2, tracerWidth: 0.074 },
  m870: { tracerEvery: 1, tracerWidth: 0.04 },
  p226: { tracerEvery: 2 },
  m1911: { tracerEvery: 2, tracerWidth: 0.05 },
};

/** Team tint when the "Team-coloured tracers" setting is on. */
export const TEAM_TRACER = {
  friendly: { color: [0.42, 0.95, 1.0], core: [0.85, 1.0, 1.0] },
  enemy: { color: [1.0, 0.34, 0.24], core: [1.0, 0.88, 0.82] },
};

const CACHE = new Map();

/**
 * Resolve the visual config for a computed weapon stat object. Cached by weapon id + class, so shooting
 * never allocates a merged object per round.
 */
export function fxFor(stats) {
  const id = stats?.id ?? stats?.name ?? 'unknown';
  const cls = stats?.cls ?? 'Assault Rifle';
  const key = id + '|' + cls;
  let fx = CACHE.get(key);
  if (!fx) {
    fx = { ...(CLASS_FX[cls] || CLASS_FX['Assault Rifle']), ...(WEAPON_FX[id] || {}) };
    fx.id = id; fx.cls = cls;
    CACHE.set(key, fx);
  }
  return fx;
}

/** Quality budgets. `particles` multiplies every impact/ambient particle count. */
export const FX_QUALITY = [
  { name: 'Low', tracers: 96, particles: 0.35, decals: 48, casings: 20, lights: 2, smoke: 0.45, flashSprites: 1, lightScale: 0.5 },
  { name: 'Medium', tracers: 180, particles: 0.55, decals: 80, casings: 40, lights: 3, smoke: 0.65, flashSprites: 2, lightScale: 0.75 },
  { name: 'High', tracers: 240, particles: 0.75, decals: 100, casings: 60, lights: 3, smoke: 0.85, flashSprites: 2, lightScale: 0.9 },
  { name: 'Ultra', tracers: 300, particles: 1.0, decals: 140, casings: 80, lights: 4, smoke: 1.1, flashSprites: 3, lightScale: 1.0 },
];

export function fxQuality(settings) {
  return FX_QUALITY[Math.max(0, Math.min(3, settings?.fxQuality ?? 2))] || FX_QUALITY[2];
}
