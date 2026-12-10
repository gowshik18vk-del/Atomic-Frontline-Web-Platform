import { resolveReleaseAsset } from '../builds/_catalog.js';

/**
 * Paid Atomic Frontline Ultra PC builds.
 *
 * These are deliberately separate from the free build slots in api/builds/_catalog.js so the
 * existing Atomic Frontline download workflow (and its smaller-device APKs) is untouched.
 */
export const ULTRA_RELEASE_TAG = process.env.GITHUB_ULTRA_RELEASE_TAG || 'ultra-v1.0.0';

export const ULTRA_BUILD_SLOTS = {
  'pc-ultra-installer': {
    slot: 'pc-ultra-installer',
    tag: ULTRA_RELEASE_TAG,
    assetName: 'Atomic-Frontline-Ultra-1.0.0-Setup.exe',
    fileName: 'Atomic-Frontline-Ultra-1.0.0-Setup.exe',
    sizeBytes: 216000000,
    contentType: 'application/vnd.microsoft.portable-executable',
    requiresUltra: true,
  },
  'pc-ultra-portable': {
    slot: 'pc-ultra-portable',
    tag: ULTRA_RELEASE_TAG,
    assetName: 'Atomic-Frontline-Ultra-1.0.0-Portable.exe',
    fileName: 'Atomic-Frontline-Ultra-1.0.0-Portable.exe',
    sizeBytes: 204500000,
    contentType: 'application/vnd.microsoft.portable-executable',
    requiresUltra: true,
  },
};

export async function resolveUltraReleaseAsset(slotSpec) {
  return resolveReleaseAsset(slotSpec);
}
