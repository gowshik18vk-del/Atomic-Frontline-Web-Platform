/**
 * Atomic Frontline Ultra edition configuration.
 *
 * This project is the paid Ultra edition only. The free Atomic Frontline game lives in a
 * separate project (`../AtomicFrontline`) and never imports this file or any `src/ultra/*`
 * module. Ultra starts from the free game's source, then adds the paid-only layer defined here.
 */
import { getUltraAutoProfile } from '../ultra/UltraHardware.js';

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
  // This project is the paid edition. Do not fall back to the standard edition here: the
  // free game has its own project and source tree.
  return 'ultra';
}

export const EDITION = detectEdition();
export const IS_ULTRA = EDITION === 'ultra';

/**
 * Apply the Ultra first-run defaults. AUTO is re-evaluated on every launch so a laptop GPU or RAM
 * change is honoured. A preset the player explicitly selected stays untouched.
 */
/** True in the Electron/Capacitor shells; false for the browser (play.html) client. */
function isNativeShell() {
  if (typeof window === 'undefined') return false;
  return !!(
    window.atomicDesktop?.isDesktop ||
    (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === 'android')
  );
}

export function applyEditionDefaults(settings) {
  if (!IS_ULTRA || !settings) return settings;
  settings.edition = 'ultra';
  if (!settings.ultraPresetUserSelected) {
    settings.ultraPreset = 'auto';
    Object.assign(settings, getUltraAutoProfile());
  } else if (!settings.ultraPreset) {
    settings.ultraPreset = 'cinematic';
  }
  // Browser play is not the desktop Ultra product: a background tab / vsync-capped rAF cannot
  // drive 120-144 Hz physics, and a saved Cinematic preset (quality 3, adaptive off) makes the
  // browser version lag with no self-tuning. In the browser only: cap physics at 60 Hz, keep
  // adaptive quality + dynamic resolution on so the renderer sheds cost instead of stalling,
  // and (for AUTO profiles) let Renderer.autoQuality pick quality/upscaling from the real GPU.
  // Desktop boots are untouched. A quality level the player picked manually is preserved.
  if (!isNativeShell()) {
    settings.physicsHz = Math.min(Number(settings.physicsHz) || 60, 60);
    settings.physicsIterations = Math.min(Number(settings.physicsIterations) || 4, 4);
    settings.adaptiveQuality = true;
    settings.dynamicRes = true;
    settings.fxIntensity = Math.min(Number(settings.fxIntensity) || 1, 1);
    if (!settings.ultraPresetUserSelected) {
      settings.qualityAuto = true;
      settings.fxQualityAuto = true;
      settings.upscalingAuto = true;
      settings.botCountAuto = true;
    }
  }
  return settings;
}

/** Apply AUTO or one of the three manual Ultra profiles in place. */
export function applyUltraPreset(settings, presetId) {
  if (presetId === 'auto') {
    settings.ultraPreset = 'auto';
    settings.ultraPresetUserSelected = false;
    Object.assign(settings, getUltraAutoProfile());
    return settings;
  }
  const preset = ULTRA_PRESETS[presetId] || ULTRA_PRESETS.cinematic;
  settings.ultraPreset = presetId in ULTRA_PRESETS ? presetId : 'cinematic';
  settings.ultraPresetUserSelected = true;
  for (const [key, value] of Object.entries(preset)) {
    if (key === 'label' || key === 'detail') continue;
    settings[key] = value;
  }
  return settings;
}
