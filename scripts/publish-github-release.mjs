#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import https from 'node:https';
import { resolve } from 'node:path';

const OWNER = 'gowshik18vk-del';
const REPO = 'Atomic-Frontline';
const argTagIdx = process.argv.indexOf('--tag');
const TAG = argTagIdx !== -1 && process.argv[argTagIdx + 1] ? process.argv[argTagIdx + 1] : 'v1.0.2';

const RELEASE_SPECS = {
  'v1.0.2': {
    body: 'Atomic Frontline v1.0.2: Free Fire/PUBG-style movable phone controller, Left/Right quick-turn buttons, Q/E directional tactical slides across all ports, and website optimizations.',
    assets: [
      {
        name: 'Atomic-Frontline-1.0.2.apk',
        path: resolve('dist-android/Atomic Frontline-1.0.2.apk'),
        contentType: 'application/vnd.android.package-archive',
      },
      {
        name: 'Atomic-Frontline-1.0.2-Setup.exe',
        path: resolve('dist-electron/Atomic Frontline Setup 1.0.2.exe'),
        contentType: 'application/vnd.microsoft.portable-executable',
      },
      {
        name: 'Atomic-Frontline-1.0.2-Portable.exe',
        path: resolve('dist-electron/Atomic Frontline-1.0.2-Portable.exe'),
        contentType: 'application/vnd.microsoft.portable-executable',
      },
    ],
  },
  'v1.0.1': {
    body: 'Atomic Frontline v1.0.1 Mobile HD rendering & Free Fire-style touch controls Android APK.',
    assets: [
      {
        name: 'Atomic-Frontline-1.0.1.apk',
        path: resolve('dist-android/Atomic Frontline-1.0.1.apk'),
        contentType: 'application/vnd.android.package-archive',
      },
    ],
  },
  'v1.0.0': {
    body: 'Official Atomic Frontline v1.0.0 builds for Android (.apk), Windows 11 Installer (.exe), and Windows 11 Portable (.exe).',
    assets: [
      {
        name: 'Atomic-Frontline-1.0.0.apk',
        path: resolve('dist-android/Atomic Frontline-1.0.0.apk'),
        contentType: 'application/vnd.android.package-archive',
      },
      {
        name: 'Atomic-Frontline-1.0.0-Setup.exe',
        path: resolve('dist-electron/Atomic Frontline Setup 1.0.0.exe'),
        contentType: 'application/vnd.microsoft.portable-executable',
      },
      {
        name: 'Atomic-Frontline-1.0.0-Portable.exe',
        path: resolve('dist-electron/Atomic Frontline-1.0.0-Portable.exe'),
        contentType: 'application/vnd.microsoft.portable-executable',
      },
    ],
  },
};

const SPEC = RELEASE_SPECS[TAG];
if (!SPEC) {
  throw new Error(`Unsupported release tag "${TAG}". Expected one of: ${Object.keys(RELEASE_SPECS).join(', ')}`);
}
const ASSETS = SPEC.assets;

function getToken() {
  const out = execFileSync('git', ['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
  });
  const m = out.match(/password=([^\r\n]+)/);
  if (!m) throw new Error('GitHub credential token not found in git credential helper.');
  return m[1].trim();
}

async function gh(url, token, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'AtomicFrontline-Publisher',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { ok: res.ok, status: res.status, json, text };
}

function uploadAssetHttps(uploadUrl, filePath, size, contentType, token) {
  return new Promise((resolvePromise, reject) => {
    const parsed = new URL(uploadUrl);
    const req = https.request(
      {
        hostname: parsed.hostname,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': contentType,
          'Content-Length': String(size),
          'User-Agent': 'AtomicFrontline-Publisher',
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolvePromise(JSON.parse(body));
          } else {
            reject(new Error(`Upload failed (${res.statusCode}): ${body}`));
          }
        });
      },
    );
    req.setTimeout(300_000, () => {
      req.destroy(new Error('Upload socket timed out'));
    });
    req.on('error', reject);
    createReadStream(filePath).pipe(req);
  });
}

async function ensureRelease(token) {
  const existing = await gh(`https://api.github.com/repos/${OWNER}/${REPO}/releases/tags/${TAG}`, token);
  if (existing.ok && existing.json?.id) return existing.json;

  const created = await gh(`https://api.github.com/repos/${OWNER}/${REPO}/releases`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: TAG,
      target_commitish: 'main',
      name: `Atomic Frontline ${TAG}`,
      body: SPEC.body,
      draft: false,
      prerelease: false,
    }),
  });
  if (!created.ok || !created.json?.id) {
    throw new Error(`Failed to create GitHub release ${TAG} (${created.status}): ${created.text}`);
  }
  return created.json;
}

async function main() {
  for (const a of ASSETS) {
    if (!existsSync(a.path)) throw new Error(`Missing build file: ${a.path}`);
  }

  const token = getToken();
  let release = await ensureRelease(token);
  console.log(`Release ready: ${release.html_url} (id=${release.id})`);

  for (const a of ASSETS) {
    release = await ensureRelease(token);
    const existingAssets = Array.isArray(release.assets) ? release.assets : [];
    const size = statSync(a.path).size;
    const prev = existingAssets.find((x) => x.name === a.name);
    if (prev && prev.size === size) {
      console.log(`Already uploaded (${size} bytes): ${prev.browser_download_url}`);
      continue;
    }
    if (prev) {
      console.log(`Removing partial/stale asset ${prev.name} (id=${prev.id}, size=${prev.size})`);
      await gh(`https://api.github.com/repos/${OWNER}/${REPO}/releases/assets/${prev.id}`, token, { method: 'DELETE' });
    }
    console.log(`Uploading ${a.name} (${size} bytes)...`);
    const uploadUrl = `https://uploads.github.com/repos/${OWNER}/${REPO}/releases/${release.id}/assets?name=${encodeURIComponent(a.name)}`;
    const parsed = await uploadAssetHttps(uploadUrl, a.path, size, a.contentType, token);
    console.log(`Uploaded OK: ${parsed.browser_download_url} (${parsed.size} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
