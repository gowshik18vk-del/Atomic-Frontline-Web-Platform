/**
 * Edition configuration.
 *
 * The standard game and Atomic Frontline Ultra share one engine. The edition is selected by the
 * desktop shell (window.__ATOMIC_EDITION__) or by ?edition=ultra, so the original build is never
 * modified at runtime unless it explicitly asks for Ultra.
 */

export const ULTRA_PRICE = Object.freeze({ inr: 500, usd: 5 });

export const ULTRA_PRESETS = Object.freeze({
  cinematic: {
    label: 'CINEMATIC',
    detail: 'Maximum image quality. Native resolution, full AO, 4K shadows, 120 Hz physics.',
    quality: 3,
    fxQuality: 3,
    qualityAuto: false,
    fxQualityAuto: false,
    adaptiveQuality: false,
    upscaling: 'off',
    upscalingAuto: false,
    sharpness: 1,
    renderScale: 1,
    dynamicRes: false,
    fxIntensity: 1.15,
    physicsHz: 120,
    physicsIterations: 8,
    ultraHdTier: 1,
    botCount: 8,
    botCountAuto: false,
    botDifficulty: 'veteran',
    fov: 100,
  },
  performance: {
    label: 'PERFORMANCE',
    detail: 'High-refresh competitive profile. FSR Quality, adaptive resolution, 120 Hz physics.',
    quality: 2,
    fxQuality: 2,
    qualityAuto: false,
    fxQualityAuto: false,
    adaptiveQuality: true,
    upscaling: 'quality',
    upscalingAuto: false,
    sharpness: 0.85,
    renderScale: 1,
    dynamicRes: true,
    fxIntensity: 0.9,
    physicsHz: 120,
    physicsIterations: 6,
    ultraHdTier: 0,
    botCount: 6,
    botCountAuto: false,
    botDifficulty: 'regular',
    fov: 105,
  },
  realism: {
    label: 'REALISM',
    detail: 'Heaviest simulation. 144 Hz physics, 12 solver iterations, 10 bots, full effects.',
    quality: 3,
    fxQuality: 3,
    qualityAuto: false,
    fxQualityAuto: false,
    adaptiveQuality: false,
    upscaling: 'off',
    upscalingAuto: false,
    sharpness: 1,
    renderScale: 1,
    dynamicRes: false,
    fxIntensity: 1.25,
    physicsHz: 144,
    physicsIterations: 12,
    ultraHdTier: 2,
    botCount: 8,
    botCountAuto: false,
    botDifficulty: 'veteran',
    fov: 95,
  },
});

export function detectEdition() {
  if (typeof window === 'undefined') return 'standard';
  const fromShell = window.__ATOMIC_EDITION__ || window.atomicDesktop?.edition;
  if (fromShell === 'ultra') return 'ultra';
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('edition') === 'ultra') return 'ultra';
  } catch {
    // ignore malformed query strings
  }
  return 'standard';
}

export const EDITION = detectEdition();
export const IS_ULTRA = EDITION === 'ultra';

/**
 * Apply the Ultra first-run defaults. A saved ultraPreset means the player has already chosen a
 * profile, so their settings are left alone.
 */
export function applyEditionDefaults(settings) {
  if (!IS_ULTRA || !settings) return settings;
  settings.edition = 'ultra';
  if (!settings.ultraPreset) {
    settings.ultraPreset = 'cinematic';
    Object.assign(settings, ULTRA_PRESETS.cinematic);
  }
  return settings;
}

/** Apply one of the three Ultra profiles in place. */
export function applyUltraPreset(settings, presetId) {
  const preset = ULTRA_PRESETS[presetId] || ULTRA_PRESETS.cinematic;
  settings.ultraPreset = presetId in ULTRA_PRESETS ? presetId : 'cinematic';
  for (const [key, value] of Object.entries(preset)) {
    if (key === 'label' || key === 'detail') continue;
    settings[key] = value;
  }
  return settings;
}
