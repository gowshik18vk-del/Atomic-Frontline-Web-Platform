/**
 * Atomic Frontline Ultra hardware profiles.
 *
 * The desktop build probes the real GPU, CPU thread count and device memory once and chooses a
 * profile that fits the machine. The standard Atomic Frontline build never imports this module.
 */

export const ULTRA_TIER_LABELS = {
  budget: 'BUDGET PC',
  mid: 'MID-RANGE PC',
  high: 'HIGH-END PC',
  extreme: 'EXTREME PC',
};

let _cached = null;

export function detectUltraHardware() {
  if (_cached) return _cached;
  const info = {
    tier: 'mid',
    gpu: 'Unknown GPU',
    cores: 4,
    memoryGb: 8,
    reason: 'balanced default',
  };
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    _cached = info;
    return info;
  }

  info.cores = Math.max(1, Number(navigator.hardwareConcurrency) || 4);
  info.memoryGb = Math.max(1, Number(navigator.deviceMemory) || 8);
  let name = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) || canvas.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // Keep the conservative default when the GPU is masked.
  }
  info.gpu = name || 'Masked GPU';

  const n = name.toLowerCase();
  const software = /swiftshader|llvmpipe|softpipe|microsoft basic render/.test(n);
  const integrated = /intel.*(uhd|hd graphics|iris)|radeon\s*\(tm\)\s*graphics|radeon graphics|vega\s*\d+|apple m\d|apple gpu|mali|adreno|powervr/.test(n);
  const extreme = /rtx\s*(3060|3070|3080|3090|4060|4070|4080|4090|5060|5070|5080|5090)|rx\s*(6700|6800|6900|7600|7700|7800|7900|8700|8800|9600|9700)|arc\s*a7|arc\s*b5|rtx\s*a\d{4}|quadro rtx/i.test(n);
  const high = /rtx\s*(20\d0|30\d0|40\d0|50\d0)|gtx\s*(1060|1070|1080|1650|1660)|rx\s*(580|590|5600|5700|6600|7600)|arc\s*a3|arc\s*a5|radeon pro|tesla/i.test(n);
  // Chrome caps navigator.deviceMemory at 8 GB and Firefox/Safari may not report it at all,
  // so ">= 12 GB" never passed in a browser and every integrated-GPU laptop fell to 'budget'
  // (Medium quality + FSR Performance = laggy-then-blurry). Treat 8 GB reported as ample.
  const ampleMemory = info.memoryGb >= 8;
  const veryLimited = info.cores <= 4 || info.memoryGb <= 4 || software;

  if (software || veryLimited) {
    info.tier = 'budget';
    info.reason = software ? 'software rendering detected' : 'limited CPU threads or system memory';
  } else if (extreme && info.cores >= 8 && ampleMemory) {
    info.tier = 'extreme';
    info.reason = 'high-end discrete GPU with ample CPU/RAM';
  } else if (high || (extreme && info.cores >= 6)) {
    info.tier = 'high';
    info.reason = 'discrete GPU detected';
  } else if (integrated && info.cores >= 6 && ampleMemory) {
    info.tier = 'mid';
    info.reason = 'modern integrated GPU with good CPU/RAM';
  } else if (integrated) {
    // Integrated GPU with fewer threads: still mid-tier visuals at Medium quality — dropping
    // to budget here forced FSR Performance (0.5x internal res), which players see as a
    // sudden quality collapse. Renderer.autoQuality/adaptive quality trim cost from there.
    info.tier = 'mid';
    info.reason = 'integrated GPU — balanced profile, renderer auto-quality trims cost';
  } else {
    info.tier = 'budget';
    info.reason = 'conservative profile for this GPU/CPU';
  }

  _cached = info;
  return info;
}

export function ultraHardwareSummary() {
  const h = detectUltraHardware();
  return {
    ...h,
    label: ULTRA_TIER_LABELS[h.tier] || ULTRA_TIER_LABELS.mid,
    detail: `${h.gpu} · ${h.cores} threads · ${h.memoryGb} GB RAM`,
  };
}

export function getUltraAutoProfile() {
  const { tier } = detectUltraHardware();
  const base = {
    qualityAuto: true,
    fxQualityAuto: false,
    upscalingAuto: false,
    renderScale: 1,
    botCountAuto: false,
    botDifficulty: 'regular',
    fov: 100,
  };
  if (tier === 'budget') {
    return {
      ...base,
      label: 'AUTO · BUDGET',
      detail: 'Low render cost, FSR Performance, dynamic resolution, 60 Hz physics.',
      quality: 1,
      fxQuality: 1,
      adaptiveQuality: true,
      upscaling: 'performance',
      sharpness: 0.75,
      dynamicRes: true,
      fxIntensity: 0.75,
      physicsHz: 60,
      physicsIterations: 4,
      ultraHdTier: 0,
      botCount: 3,
    };
  }
  if (tier === 'mid') {
    return {
      ...base,
      label: 'AUTO · MID-RANGE',
      detail: 'High visuals, FSR Balanced, adaptive quality, 60 Hz physics.',
      quality: 2,
      fxQuality: 2,
      adaptiveQuality: true,
      upscaling: 'balanced',
      sharpness: 0.8,
      dynamicRes: true,
      fxIntensity: 0.9,
      physicsHz: 60,
      physicsIterations: 4,
      ultraHdTier: 0,
      botCount: 4,
    };
  }
  if (tier === 'high') {
    return {
      ...base,
      label: 'AUTO · HIGH-END',
      detail: 'High visuals, FSR Quality, 120 Hz physics and enhanced vehicles.',
      quality: 2,
      fxQuality: 3,
      adaptiveQuality: true,
      upscaling: 'quality',
      sharpness: 0.85,
      dynamicRes: true,
      fxIntensity: 1.0,
      physicsHz: 120,
      physicsIterations: 6,
      ultraHdTier: 1,
      botCount: 6,
      botDifficulty: 'hardened',
    };
  }
  return {
    ...base,
    label: 'AUTO · EXTREME',
    detail: 'Native Ultra rendering, 4K hero textures, 120 Hz physics and full effects.',
    quality: 3,
    fxQuality: 3,
    adaptiveQuality: false,
    upscaling: 'off',
    sharpness: 1,
    dynamicRes: false,
    fxIntensity: 1.15,
    physicsHz: 120,
    physicsIterations: 8,
    ultraHdTier: 2,
    botCount: 8,
    botDifficulty: 'veteran',
  };
}
