export const RELEASE_OWNER = process.env.GITHUB_RELEASE_OWNER || 'gowshik18vk-del';
export const RELEASE_REPO = process.env.GITHUB_RELEASE_REPO || 'Atomic-Frontline';
export const RELEASE_TAG = process.env.GITHUB_RELEASE_TAG || 'v1.0.0';

export const BUILD_SLOTS = {
  android: {
    slot: 'android',
    assetName: 'Atomic-Frontline-1.0.0.apk',
    fileName: 'Atomic-Frontline-1.0.0.apk',
    sizeBytes: 114868126,
    contentType: 'application/vnd.android.package-archive',
  },
  'pc-installer': {
    slot: 'pc-installer',
    assetName: 'Atomic-Frontline-1.0.0-Setup.exe',
    fileName: 'Atomic-Frontline-1.0.0-Setup.exe',
    sizeBytes: 215647747,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
  'pc-portable': {
    slot: 'pc-portable',
    assetName: 'Atomic-Frontline-1.0.0-Portable.exe',
    fileName: 'Atomic-Frontline-1.0.0-Portable.exe',
    sizeBytes: 203783996,
    contentType: 'application/vnd.microsoft.portable-executable',
  },
};

export async function resolveReleaseAsset(slotSpec) {
  const token = process.env.GITHUB_RELEASE_TOKEN || '';
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AtomicFrontline-Vercel-Builds',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const relRes = await fetch(
    `https://api.github.com/repos/${RELEASE_OWNER}/${RELEASE_REPO}/releases/tags/${RELEASE_TAG}`,
    { headers },
  );
  if (!relRes.ok) {
    throw Object.assign(new Error(`Unable to fetch release metadata (${relRes.status}).`), { status: 502 });
  }
  const rel = await relRes.json();
  const asset = Array.isArray(rel?.assets)
    ? rel.assets.find((item) => item?.name === slotSpec.assetName)
    : null;
  if (!asset?.id) {
    throw Object.assign(new Error(`Release binary ${slotSpec.assetName} is missing from ${RELEASE_TAG}.`), { status: 404 });
  }
  return { asset, token };
}
