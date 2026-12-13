export const RELEASE_OWNER = process.env.GITHUB_RELEASE_OWNER || 'gowshik18vk-del';
export const RELEASE_REPO = process.env.GITHUB_RELEASE_REPO || 'Atomic-Frontline';
export const RELEASE_TAG = process.env.GITHUB_RELEASE_TAG || 'v1.0.0';

export const BUILD_SLOTS = {
  android: {
    slot: 'android',
    tag: process.env.GITHUB_LATEST_RELEASE_TAG || 'v1.0.2',
    assetName: 'Atomic-Frontline-1.0.2.apk',
    fileName: 'Atomic-Frontline-1.0.2.apk',
    sizeBytes: 115706056,
    contentType: 'application/vnd.android.package-archive',
  },
  'android-1-0-1': {
    slot: 'android-1-0-1',
    tag: 'v1.0.1',
    assetName: 'Atomic-Frontline-1.0.1.apk',
    fileName: 'Atomic-Frontline-1.0.1.apk',
    sizeBytes: 115580259,
    contentType: 'application/vnd.android.package-archive',
  },
  'android-legacy': {
    slot: 'android-legacy',
    tag: RELEASE_TAG,
    assetName: 'Atomic-Frontline-1.0.0.apk',
    fileName: 'Atomic-Frontline-1.0.0.apk',
    sizeBytes: 115556987,
    contentType: 'application/vnd.android.package-archive',
  },
  'pc-installer': {
    slot: 'pc-installer',
    tag: process.env.GITHUB_LATEST_RELEASE_TAG || 'v1.0.2',
    assetName: 'Atomic-Frontline-1.0.2-Setup.exe',
    fileName: 'Atomic-Frontline-1.0.2-Setup.exe',
    sizeBytes: 216017394,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
  'pc-installer-legacy': {
    slot: 'pc-installer-legacy',
    tag: RELEASE_TAG,
    assetName: 'Atomic-Frontline-1.0.0-Setup.exe',
    fileName: 'Atomic-Frontline-1.0.0-Setup.exe',
    sizeBytes: 215988523,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
  'pc-portable': {
    slot: 'pc-portable',
    tag: process.env.GITHUB_LATEST_RELEASE_TAG || 'v1.0.2',
    assetName: 'Atomic-Frontline-1.0.2-Portable.exe',
    fileName: 'Atomic-Frontline-1.0.2-Portable.exe',
    sizeBytes: 204453035,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
  'pc-portable-legacy': {
    slot: 'pc-portable-legacy',
    tag: RELEASE_TAG,
    assetName: 'Atomic-Frontline-1.0.0-Portable.exe',
    fileName: 'Atomic-Frontline-1.0.0-Portable.exe',
    sizeBytes: 204444735,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
};

/**
 * electron-builder emits spaced names ("Atomic Frontline Setup 1.0.2.exe") while the release
 * slots expect hyphenated names ("Atomic-Frontline-1.0.2-Setup.exe"). Match on version + kind
 * (setup / portable / apk) + extension instead of the exact string, so a build uploaded under
 * either naming still resolves instead of failing the download with a 404.
 */
function assetKindAndVersion(name) {
  const lower = String(name || '').toLowerCase();
  const version = lower.match(/\d+\.\d+\.\d+/)?.[0] || '';
  const kind = lower.includes('portable') ? 'portable' : lower.includes('setup') || lower.includes('installer') ? 'setup' : 'apk';
  const ext = lower.endsWith('.exe') ? '.exe' : lower.endsWith('.apk') ? '.apk' : '';
  return { version, kind, ext };
}

export function assetNameMatches(uploadedName, wantedName) {
  if (!uploadedName || !wantedName) return false;
  if (uploadedName === wantedName) return true;
  const normalize = (n) => n.toLowerCase().replace(/[\s_]+/g, '-');
  if (normalize(uploadedName) === normalize(wantedName)) return true;
  const a = assetKindAndVersion(uploadedName);
  const b = assetKindAndVersion(wantedName);
  return !!a.version && a.version === b.version && a.kind === b.kind && a.ext === b.ext && a.ext !== '';
}

export async function resolveReleaseAsset(slotSpec) {
  const token = process.env.GITHUB_RELEASE_TOKEN || '';
  const tag = slotSpec.tag || RELEASE_TAG;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AtomicFrontline-Vercel-Builds',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const relRes = await fetch(
    `https://api.github.com/repos/${RELEASE_OWNER}/${RELEASE_REPO}/releases/tags/${tag}`,
    { headers },
  );
  if (!relRes.ok) {
    throw Object.assign(new Error(`Unable to fetch release metadata (${relRes.status}).`), { status: 502 });
  }
  const rel = await relRes.json();
  const asset = Array.isArray(rel?.assets)
    ? rel.assets.find((item) => item?.id && assetNameMatches(item.name, slotSpec.assetName))
    : null;
  if (!asset?.id) {
    throw Object.assign(new Error(`Release binary ${slotSpec.assetName} is missing from ${tag}.`), { status: 404 });
  }
  return { asset, token };
}
