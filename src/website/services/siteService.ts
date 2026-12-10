import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage';
import type { User } from 'firebase/auth';
import {
  DEFAULT_SITE_CONTENT,
  DEFAULT_UPDATES,
  EMPTY_BUILDS_STATE,
  INITIAL_RELEASES,
} from '../defaultContent';
import type {
  AdminAuthState,
  BuildArtifact,
  BuildsState,
  BuildSlot,
  DownloadProgressState,
  GalleryItem,
  ReleaseRecord,
  SiteContent,
  UpdatePost,
} from '../types';
import { callClaimAdminAccess, db, storage } from './firebaseClient';

const LOCAL_ADMIN_TOKEN_KEY = 'atomicfrontline.localAdminToken';

function withTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('FIRESTORE_TIMEOUT')), ms)),
  ]);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

export function isAndroidSlot(slot: BuildSlot): boolean {
  return slot === 'android' || slot === 'android-1-0-1' || slot === 'android-legacy';
}

export function buildSlotLabel(slot: BuildSlot): { platform: string; format: '.apk' | '.exe'; fieldKey: keyof BuildsState } {
  if (slot === 'android') return { platform: 'Android (Latest)', format: '.apk', fieldKey: 'android' };
  if (slot === 'android-1-0-1') return { platform: 'Android (v1.0.1)', format: '.apk', fieldKey: 'android101' };
  if (slot === 'android-legacy') return { platform: 'Android (Legacy v1.0.0)', format: '.apk', fieldKey: 'androidLegacy' };
  if (slot === 'pc-installer') return { platform: 'Windows PC (Latest Installer)', format: '.exe', fieldKey: 'pcInstaller' };
  if (slot === 'pc-installer-legacy') return { platform: 'Windows PC (Legacy Installer)', format: '.exe', fieldKey: 'pcInstallerLegacy' };
  if (slot === 'pc-portable-legacy') return { platform: 'Windows PC (Legacy Portable)', format: '.exe', fieldKey: 'pcPortableLegacy' };
  return { platform: 'Windows PC (Latest Portable)', format: '.exe', fieldKey: 'pcPortable' };
}

interface LocalBuildEntry {
  slot: BuildSlot;
  fileName: string;
  sizeBytes: number;
  updatedAt: string;
  version: string;
  downloadUrl: string;
}

async function fetchLocalBuilds(): Promise<Partial<Record<BuildSlot, LocalBuildEntry>>> {
  try {
    const res = await fetch('/api/builds/local', { cache: 'no-store' });
    if (!res.ok) return {};
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return {};
    const json = (await res.json()) as { builds?: Partial<Record<BuildSlot, LocalBuildEntry>> };
    return json.builds || {};
  } catch {
    return {};
  }
}

function mergeBuildArtifact(
  base: BuildArtifact,
  remote: Partial<BuildArtifact> | undefined,
  localEntry: LocalBuildEntry | undefined,
): BuildArtifact {
  if (remote && remote.comingSoon === false && remote.downloadUrl) {
    const sizeBytes = Number(remote.sizeBytes) || base.sizeBytes;
    return {
      ...base,
      ...remote,
      available: true,
      comingSoon: false,
      sizeBytes,
      sizeLabel: remote.sizeLabel || formatBytes(sizeBytes),
      systemRequirements: remote.systemRequirements || base.systemRequirements,
      releaseNotes: Array.isArray(remote.releaseNotes) && remote.releaseNotes.length ? remote.releaseNotes : base.releaseNotes,
      source: 'firebase',
    };
  }

  if (remote?.comingSoon === true && remote.source === 'firebase') {
    return {
      ...base,
      ...remote,
      available: false,
      comingSoon: true,
      downloadUrl: '',
      source: 'none',
    };
  }

  if (localEntry && localEntry.downloadUrl) {
    return {
      ...base,
      available: true,
      comingSoon: false,
      fileName: localEntry.fileName,
      version: remote?.version || localEntry.version || base.version,
      sizeBytes: localEntry.sizeBytes,
      sizeLabel: formatBytes(localEntry.sizeBytes),
      releaseDate: remote?.releaseDate || localEntry.updatedAt.slice(0, 10),
      minRequirement: remote?.minRequirement || base.minRequirement,
      systemRequirements: remote?.systemRequirements || base.systemRequirements,
      releaseNotes:
        Array.isArray(remote?.releaseNotes) && remote.releaseNotes.length
          ? remote.releaseNotes
          : isAndroidSlot(base.slot)
            ? [
                'Native Android APK packaged with Capacitor 9 and automated mobile render profile.',
                'Includes dual-stick touch controls, HUD layout editor, and Ashfall Island BR / Strike Squad.',
              ]
            : base.slot === 'pc-installer'
              ? [
                  'Windows x64 NSIS one-click installer with Desktop & Start Menu shortcuts.',
                  'Bundles standalone Electron shell, GPU performance flags, and embedded LAN multiplayer relay.',
                ]
              : [
                  'Standalone Windows x64 Portable executable — launch directly with zero installation.',
                  'Full keyboard & mouse support, N8AO ambient occlusion, and LAN/online squad relay.',
                ],
      downloadUrl: localEntry.downloadUrl,
      source: 'local',
      updatedAt: localEntry.updatedAt,
    };
  }

  if (base.available && base.downloadUrl) {
    return {
      ...base,
      available: true,
      comingSoon: false,
      version: remote?.version || base.version,
      minRequirement: remote?.minRequirement || base.minRequirement,
      systemRequirements: remote?.systemRequirements || base.systemRequirements,
      releaseNotes: Array.isArray(remote?.releaseNotes) && remote.releaseNotes.length ? remote.releaseNotes : base.releaseNotes,
    };
  }

  return {
    ...base,
    ...(remote || {}),
    available: false,
    comingSoon: true,
    downloadUrl: '',
    source: 'none',
  };
}

export async function fetchBuildsState(): Promise<BuildsState> {
  const localPromise = fetchLocalBuilds();
  let remoteDoc: Partial<BuildsState> = {};

  if (db) {
    try {
      const snap = await withTimeout(getDoc(doc(db, 'siteConfig', 'builds')), 1200);
      if (snap.exists()) {
        remoteDoc = snap.data() as Partial<BuildsState>;
      }
    } catch {
      // Fall back cleanly to local or empty builds when offline/unseeded
    }
  }
  const localBuilds = await localPromise;

  return {
    android: mergeBuildArtifact(EMPTY_BUILDS_STATE.android, remoteDoc.android, localBuilds.android),
    android101: mergeBuildArtifact(EMPTY_BUILDS_STATE.android101, remoteDoc.android101, localBuilds['android-1-0-1']),
    androidLegacy: mergeBuildArtifact(EMPTY_BUILDS_STATE.androidLegacy, remoteDoc.androidLegacy, localBuilds['android-legacy']),
    pcInstaller: mergeBuildArtifact(EMPTY_BUILDS_STATE.pcInstaller, remoteDoc.pcInstaller, localBuilds['pc-installer']),
    pcInstallerLegacy: mergeBuildArtifact(EMPTY_BUILDS_STATE.pcInstallerLegacy, remoteDoc.pcInstallerLegacy, localBuilds['pc-installer-legacy']),
    pcPortable: mergeBuildArtifact(EMPTY_BUILDS_STATE.pcPortable, remoteDoc.pcPortable, localBuilds['pc-portable']),
    pcPortableLegacy: mergeBuildArtifact(EMPTY_BUILDS_STATE.pcPortableLegacy, remoteDoc.pcPortableLegacy, localBuilds['pc-portable-legacy']),
  };
}

export async function fetchReleases(): Promise<ReleaseRecord[]> {
  if (db) {
    try {
      const q = query(collection(db, 'releases'), orderBy('createdAt', 'desc'));
      const snap = await withTimeout(getDocs(q), 2500);
      if (!snap.empty) {
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReleaseRecord, 'id'>) }));
      }
    } catch {
      // Ignore if unseeded
    }
  }

  // Reflect real local official binaries in Version History if Firestore is not yet seeded
  const localBuilds = await fetchLocalBuilds();
  const records: ReleaseRecord[] = [];
  (['android', 'android-1-0-1', 'android-legacy', 'pc-installer', 'pc-installer-legacy', 'pc-portable', 'pc-portable-legacy'] as BuildSlot[]).forEach((slot, idx) => {
    const b = localBuilds[slot];
    if (!b) return;
    const meta = buildSlotLabel(slot);
    records.push({
      id: `local-${slot}-${b.version}`,
      slot,
      platformLabel: meta.platform,
      formatLabel: meta.format,
      version: b.version,
      fileName: b.fileName,
      sizeBytes: b.sizeBytes,
      sizeLabel: formatBytes(b.sizeBytes),
      releaseDate: b.updatedAt.slice(0, 10),
      releaseNotes:
        slot === 'android'
          ? ['Updated Android 1.0.2 APK with Free Fire/PUBG movable Fire button, quick-turn buttons, and Q/E slides.']
          : slot === 'android-1-0-1'
            ? ['Previous Android 1.0.1 APK with Mobile HD rendering and Free Fire-style touch controls.']
            : slot === 'android-legacy'
              ? ['Initial Android 1.0.0 release APK with touch HUD and Ashfall Island support.']
              : ['Windows x64 release executable with embedded LAN multiplayer relay.'],
      downloadUrl: b.downloadUrl,
      createdAt: Date.now() - idx * 1000,
    });
  });

  return records.length ? records : INITIAL_RELEASES;
}

export async function fetchSiteContent(): Promise<SiteContent> {
  if (!db) return DEFAULT_SITE_CONTENT;
  try {
    const snap = await withTimeout(getDoc(doc(db, 'siteConfig', 'content')), 2500);
    if (!snap.exists()) return DEFAULT_SITE_CONTENT;
    const data = snap.data() as Partial<SiteContent>;
    return {
      ...DEFAULT_SITE_CONTENT,
      ...data,
      features: Array.isArray(data.features) && data.features.length ? data.features : DEFAULT_SITE_CONTENT.features,
      socialLinks: Array.isArray(data.socialLinks) ? data.socialLinks : DEFAULT_SITE_CONTENT.socialLinks,
    };
  } catch {
    return DEFAULT_SITE_CONTENT;
  }
}

export async function fetchGallery(): Promise<GalleryItem[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, 'gallery'), orderBy('createdAt', 'desc'));
    const snap = await withTimeout(getDocs(q), 2500);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GalleryItem, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchUpdates(): Promise<UpdatePost[]> {
  if (!db) return DEFAULT_UPDATES;
  try {
    const q = query(collection(db, 'updates'), orderBy('createdAt', 'desc'));
    const snap = await withTimeout(getDocs(q), 2500);
    if (snap.empty) return DEFAULT_UPDATES;
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UpdatePost, 'id'>) }));
  } catch {
    return DEFAULT_UPDATES;
  }
}

export async function checkAdminStatus(user: User | null): Promise<AdminAuthState> {
  if (!user) {
    return { checked: true, isAdmin: false, via: 'none', localSessionToken: null };
  }

  // 1. Server-verified Firebase custom claim or /admins/{uid} document
  try {
    const tokenRes = await user.getIdTokenResult();
    if (tokenRes?.claims?.admin === true) {
      return { checked: true, isAdmin: true, via: 'firebase', localSessionToken: sessionStorage.getItem(LOCAL_ADMIN_TOKEN_KEY) };
    }
    if (db) {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      if (adminSnap.exists()) {
        return { checked: true, isAdmin: true, via: 'firebase', localSessionToken: sessionStorage.getItem(LOCAL_ADMIN_TOKEN_KEY) };
      }
    }
  } catch {
    // Check local server HMAC session if present
  }

  const localToken = sessionStorage.getItem(LOCAL_ADMIN_TOKEN_KEY);
  if (localToken) {
    return { checked: true, isAdmin: true, via: 'local-session', localSessionToken: localToken };
  }

  return { checked: true, isAdmin: false, via: 'none', localSessionToken: null };
}

export async function unlockAdminWithCode(user: User, code: string): Promise<AdminAuthState> {
  const cleanCode = code.trim();
  if (!cleanCode) throw new Error('Enter the administrator access code.');

  let firebaseAuthorized = false;
  let localSessionToken: string | null = null;
  let lastError = '';

  // Try Firebase Cloud Function first (authoritative production path when Cloud Functions are deployed)
  try {
    const res = await callClaimAdminAccess(cleanCode);
    if (res?.authorized) {
      await user.getIdToken(true);
      firebaseAuthorized = true;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    const lower = msg.toLowerCase();
    if (lower.includes('invalid admin access code') || lower.includes('permission-denied')) {
      throw new Error('Invalid admin access code.');
    }
    if (lower.includes('unauthenticated')) {
      throw new Error('Sign in with Google or email before verifying the admin access code.');
    }
    if (msg && lower !== 'internal' && !lower.includes('not-found') && !lower.includes('unavailable')) {
      lastError = msg;
    }
  }

  // Verify via Vercel Serverless API (/api/admin/verify-code) or local Node server
  try {
    const requestApiVerify = async (forceRefresh: boolean): Promise<Response> => {
      const idToken = await user.getIdToken(forceRefresh);
      const res = await fetch('/api/admin/verify-code', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: cleanCode }),
      });
      if (res.status === 401 && !forceRefresh) return requestApiVerify(true);
      return res;
    };

    const res = await requestApiVerify(false);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as { authorized?: boolean; sessionToken?: string };
      if (data.authorized && data.sessionToken) {
        localSessionToken = data.sessionToken;
        sessionStorage.setItem(LOCAL_ADMIN_TOKEN_KEY, data.sessionToken);
      }
    } else if (res.status === 403) {
      throw new Error('Invalid admin access code.');
    } else if (ct.includes('application/json')) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      if (errBody.error) lastError = errBody.error;
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'Invalid admin access code.') throw err;
  }

  if (firebaseAuthorized) {
    return { checked: true, isAdmin: true, via: 'firebase', localSessionToken };
  }
  if (localSessionToken) {
    return { checked: true, isAdmin: true, via: 'local-session', localSessionToken };
  }

  throw new Error(
    lastError ||
      'Unable to verify admin access on the server right now. Check your sign-in session and ensure Cloud Functions (claimAdminAccess) or /api/admin/verify-code are reachable.',
  );
}

export function clearLocalAdminSession() {
  sessionStorage.removeItem(LOCAL_ADMIN_TOKEN_KEY);
}

export async function uploadBuildBinary(
  slot: BuildSlot,
  file: File,
  metadata: {
    version: string;
    releaseDate: string;
    minRequirement: string;
    systemRequirements: { minimum: string[]; recommended: string[] };
    releaseNotes: string[];
  },
  adminAuth: AdminAuthState,
  onProgress: (percent: number) => void,
): Promise<BuildArtifact> {
  const expectedExt = isAndroidSlot(slot) ? '.apk' : '.exe';
  if (!file.name.toLowerCase().endsWith(expectedExt)) {
    throw new Error(`Invalid file format. Expected a ${expectedExt} file.`);
  }

  let downloadUrl = '';
  let storagePath = '';
  let sizeBytes = file.size;
  let source: 'firebase' | 'local' = 'firebase';

  if (adminAuth.via === 'firebase' && storage && db) {
    const safeName = file.name.replace(/[^\w.\- ]+/g, '_');
    storagePath = `builds/${slot}/${Date.now()}_${safeName}`;
    const fileRef = storageRef(storage, storagePath);
    downloadUrl = await new Promise<string>((resolve, reject) => {
      const task = uploadBytesResumable(fileRef, file, {
        contentType:
          isAndroidSlot(slot)
            ? 'application/vnd.android.package-archive'
            : 'application/vnd.microsoft.portable-executable',
      });
      task.on(
        'state_changed',
        (snap) => {
          const pct = snap.totalBytes > 0 ? Math.round((snap.bytesTransferred / snap.totalBytes) * 100) : 0;
          onProgress(pct);
        },
        (err) => reject(err),
        async () => {
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (e) {
            reject(e);
          }
        },
      );
    });
  } else if (adminAuth.localSessionToken) {
    source = 'local';
    const uploaded = await new Promise<{ downloadUrl: string; sizeBytes: number; fileName: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/admin/upload-build/${encodeURIComponent(slot)}`);
      xhr.setRequestHeader('x-admin-session', adminAuth.localSessionToken || '');
      xhr.setRequestHeader('x-file-name', file.name);
      xhr.setRequestHeader('x-build-version', metadata.version);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          try {
            const err = JSON.parse(xhr.responseText);
            reject(new Error(err.error || `Upload failed (${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        }
      };
      xhr.onerror = () => reject(new Error('Network error during build upload.'));
      xhr.send(file);
    });
    downloadUrl = uploaded.downloadUrl;
    sizeBytes = uploaded.sizeBytes;
  } else {
    throw new Error('Firebase Storage and Firestore admin authorization are required to upload builds.');
  }

  const slotInfo = buildSlotLabel(slot);
  const artifact: BuildArtifact = {
    slot,
    available: true,
    comingSoon: false,
    fileName: file.name,
    version: metadata.version,
    sizeBytes,
    sizeLabel: formatBytes(sizeBytes),
    releaseDate: metadata.releaseDate,
    minRequirement: metadata.minRequirement,
    systemRequirements: metadata.systemRequirements,
    releaseNotes: metadata.releaseNotes,
    downloadUrl,
    storagePath,
    source,
    updatedAt: new Date().toISOString(),
  };

  if (db && adminAuth.via === 'firebase') {
    await setDoc(doc(db, 'siteConfig', 'builds'), { [slotInfo.fieldKey]: artifact }, { merge: true });
    await addDoc(collection(db, 'releases'), {
      slot,
      platformLabel: slotInfo.platform,
      formatLabel: slotInfo.format,
      version: metadata.version,
      fileName: file.name,
      sizeBytes,
      sizeLabel: formatBytes(sizeBytes),
      releaseDate: metadata.releaseDate,
      releaseNotes: metadata.releaseNotes,
      downloadUrl,
      storagePath,
      createdAt: Date.now(),
    });
  }

  return artifact;
}

export async function publishGitHubReleaseBuild(
  slot: BuildSlot,
  releaseUrl: string,
  metadata: {
    version: string;
    releaseDate: string;
    minRequirement: string;
    systemRequirements: { minimum: string[]; recommended: string[] };
    releaseNotes: string[];
  },
  adminAuth: AdminAuthState,
): Promise<BuildArtifact> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required to publish GitHub Release builds.');
  }
  const match = releaseUrl.trim().match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^/?#]+)$/,
  );
  if (!match) {
    throw new Error('Use a valid GitHub release file URL: https://github.com/OWNER/REPO/releases/download/TAG/FILE');
  }
  const [, owner, repo, tag, rawFile] = match;
  const expectedExt = isAndroidSlot(slot) ? '.apk' : '.exe';
  const decodedName = decodeURIComponent(rawFile);
  if (!decodedName.toLowerCase().endsWith(expectedExt)) {
    throw new Error(`Invalid file format. Expected a ${expectedExt} asset.`);
  }

  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`);
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? 'GitHub release not found. Ensure the release is published (not draft) in a public repository.'
        : `GitHub API error (${res.status}).`,
    );
  }
  const data = (await res.json()) as {
    assets?: Array<{ name: string; size: number; browser_download_url: string }>;
  };
  const asset = data.assets?.find((a) => a.name === decodedName);
  if (!asset) {
    throw new Error(`File "${decodedName}" was not found attached to release tag "${tag}".`);
  }

  const slotInfo = buildSlotLabel(slot);
  const artifact: BuildArtifact = {
    slot,
    available: true,
    comingSoon: false,
    fileName: asset.name,
    version: metadata.version,
    sizeBytes: asset.size,
    sizeLabel: formatBytes(asset.size),
    releaseDate: metadata.releaseDate,
    minRequirement: metadata.minRequirement,
    systemRequirements: metadata.systemRequirements,
    releaseNotes: metadata.releaseNotes,
    downloadUrl: asset.browser_download_url,
    storagePath: '',
    source: 'firebase',
    updatedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, 'siteConfig', 'builds'), { [slotInfo.fieldKey]: artifact }, { merge: true });
  await addDoc(collection(db, 'releases'), {
    slot,
    platformLabel: slotInfo.platform,
    formatLabel: slotInfo.format,
    version: metadata.version,
    fileName: asset.name,
    sizeBytes: asset.size,
    sizeLabel: formatBytes(asset.size),
    releaseDate: metadata.releaseDate,
    releaseNotes: metadata.releaseNotes,
    downloadUrl: asset.browser_download_url,
    storagePath: '',
    createdAt: Date.now(),
  });

  return artifact;
}

export async function saveBuildMetadataOnly(
  slot: BuildSlot,
  artifact: BuildArtifact,
  adminAuth: AdminAuthState,
): Promise<void> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required to update cloud build metadata.');
  }
  const { fieldKey } = buildSlotLabel(slot);
  await setDoc(doc(db, 'siteConfig', 'builds'), { [fieldKey]: artifact }, { merge: true });
}

export async function disableBuildSlot(slot: BuildSlot, adminAuth: AdminAuthState): Promise<void> {
  const { fieldKey } = buildSlotLabel(slot);
  if (adminAuth.via === 'firebase' && db) {
    const base = EMPTY_BUILDS_STATE[fieldKey];
    await setDoc(
      doc(db, 'siteConfig', 'builds'),
      {
        [fieldKey]: {
          ...base,
          available: false,
          comingSoon: true,
          downloadUrl: '',
          source: 'firebase',
          updatedAt: new Date().toISOString(),
        },
      },
      { merge: true },
    );
  }
  if (adminAuth.localSessionToken) {
    await fetch(`/api/admin/build/${encodeURIComponent(slot)}`, {
      method: 'DELETE',
      headers: { 'x-admin-session': adminAuth.localSessionToken },
    });
  }
}

export async function uploadGalleryMedia(
  file: File,
  details: { type: 'screenshot' | 'video'; title: string; caption: string; category: string },
  adminAuth: AdminAuthState,
  onProgress: (pct: number) => void,
): Promise<GalleryItem> {
  if (!db || !storage || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Storage & Firestore admin authorization are required to publish gallery media.');
  }
  const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeName = file.name.replace(/[^\w.\- ]+/g, '_');
  const path = `gallery/${itemId}/${safeName}`;
  const ref = storageRef(storage, path);

  const url = await new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(ref, file, { contentType: file.type || undefined });
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
      },
      reject,
      async () => {
        try {
          resolve(await getDownloadURL(task.snapshot.ref));
        } catch (err) {
          reject(err);
        }
      },
    );
  });

  const item: Omit<GalleryItem, 'id'> = {
    type: details.type,
    title: details.title.trim() || file.name,
    caption: details.caption.trim(),
    category: details.category.trim() || (details.type === 'video' ? 'Gameplay Video' : 'In-Game Screenshot'),
    url,
    storagePath: path,
    aspectRatio: '16/9',
    createdAt: Date.now(),
  };

  const created = await addDoc(collection(db, 'gallery'), item);
  return { id: created.id, ...item };
}

export async function deleteGalleryItem(item: GalleryItem, adminAuth: AdminAuthState): Promise<void> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required.');
  }
  await deleteDoc(doc(db, 'gallery', item.id));
  if (storage && item.storagePath) {
    try {
      await deleteObject(storageRef(storage, item.storagePath));
    } catch {
      // Ignore missing object
    }
  }
}

export async function saveSiteContent(content: SiteContent, adminAuth: AdminAuthState): Promise<void> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required to save website content.');
  }
  await setDoc(doc(db, 'siteConfig', 'content'), content, { merge: true });
}

export async function uploadSiteAsset(
  assetKey: 'logo' | 'heroImage' | 'heroVideo',
  file: File,
  adminAuth: AdminAuthState,
  onProgress: (pct: number) => void,
): Promise<string> {
  if (!storage || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Storage admin authorization is required to upload site branding assets.');
  }
  const safeName = file.name.replace(/[^\w.\- ]+/g, '_');
  const ref = storageRef(storage, `site/${assetKey}/${Date.now()}_${safeName}`);
  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(ref, file, { contentType: file.type || undefined });
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
      },
      reject,
      async () => {
        try {
          resolve(await getDownloadURL(task.snapshot.ref));
        } catch (e) {
          reject(e);
        }
      },
    );
  });
}

export async function publishUpdatePost(post: Omit<UpdatePost, 'id'>, adminAuth: AdminAuthState): Promise<UpdatePost> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required to publish updates.');
  }
  const created = await addDoc(collection(db, 'updates'), post);
  return { id: created.id, ...post };
}

export async function deleteUpdatePost(id: string, adminAuth: AdminAuthState): Promise<void> {
  if (!db || adminAuth.via !== 'firebase') {
    throw new Error('Firebase Firestore admin authorization is required.');
  }
  await deleteDoc(doc(db, 'updates', id));
}

export async function verifyPlaySessionWithBackend(user: User): Promise<{ authorized: boolean; sessionToken?: string }> {
  const requestNode = async (forceRefresh: boolean) => {
    const idToken = await user.getIdToken(forceRefresh);
    const res = await fetch('/api/game/session', {
      method: 'POST',
      headers: { authorization: `Bearer ${idToken}` },
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return { unavailable: true as const };
    if (res.status === 401 && !forceRefresh) return requestNode(true);
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Authentication failed. Please sign in again.');
    }
    const data = (await res.json()) as { authorized?: boolean; sessionToken?: string };
    return { authorized: !!data.authorized, sessionToken: data.sessionToken };
  };

  const node = await requestNode(false);
  if ('unavailable' in node) {
    // Static host (Vercel): verify token freshness directly (and Cloud Function if deployed)
    await user.getIdToken(true);
    return { authorized: true };
  }
  return { authorized: node.authorized, sessionToken: node.sessionToken };
}

export async function executeRealDownload(
  build: BuildArtifact,
  user: User | null,
  onProgress: (state: DownloadProgressState) => void,
): Promise<void> {
  if (!build.available || !build.downloadUrl) {
    throw new Error('This build file is currently unavailable.');
  }
  if (!user) {
    throw new Error('Sign in with Google before downloading game files.');
  }

  onProgress({
    activeSlot: build.slot,
    percent: 15,
    loadedBytes: 0,
    totalBytes: build.sizeBytes || 0,
    statusText: `Verifying operator session for ${build.fileName}...`,
    error: null,
  });

  let finalUrl = build.downloadUrl;

  if (build.source === 'local' || build.downloadUrl.startsWith('/api/builds/')) {
    const requestTicket = async (forceRefresh: boolean): Promise<{ downloadUrl: string; sizeBytes: number; fileName: string }> => {
      const idToken = await user.getIdToken(forceRefresh);
      const res = await fetch('/api/builds/ticket', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ slot: build.slot }),
      });
      if (res.status === 401 && !forceRefresh) {
        return requestTicket(true);
      }
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error('Download service returned an unexpected response.');
      }
      const data = (await res.json()) as { downloadUrl?: string; sizeBytes?: number; fileName?: string; error?: string };
      if (!res.ok || !data.downloadUrl) {
        throw new Error(data.error || `Unable to authorize download (HTTP ${res.status}).`);
      }
      return {
        downloadUrl: data.downloadUrl,
        sizeBytes: data.sizeBytes || build.sizeBytes,
        fileName: data.fileName || build.fileName,
      };
    };

    let ticket = await requestTicket(false);
    finalUrl = ticket.downloadUrl;

    onProgress({
      activeSlot: build.slot,
      percent: 50,
      loadedBytes: 0,
      totalBytes: ticket.sizeBytes,
      statusText: `Checking file integrity (${ticket.fileName})...`,
      error: null,
    });

    // Send the Firebase bearer alongside the ticket so the download endpoints can
    // authorize via either credential (ticket match or signed-in user fallback).
    const headBuild = async (url: string, forceRefresh: boolean) => {
      const idToken = await user.getIdToken(forceRefresh);
      return fetch(url, { method: 'HEAD', headers: { authorization: `Bearer ${idToken}` } });
    };

    let head = await headBuild(finalUrl, false);
    if (head.status === 401) {
      ticket = await requestTicket(true);
      finalUrl = ticket.downloadUrl;
      head = await headBuild(finalUrl, true);
    }
    if (!head.ok) {
      const reason = head.headers.get('x-auth-reason');
      throw new Error(
        reason
          ? `Build file could not be verified (HTTP ${head.status}: ${reason}).`
          : `Build file could not be verified (HTTP ${head.status}).`,
      );
    }
    const contentType = head.headers.get('content-type') || '';
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new Error('Server did not return a valid binary download.');
    }
  } else {
    // External Firebase Storage or GitHub Release URL: ensure fresh auth token & valid HTTPS link
    await user.getIdToken();
    if (!/^https:\/\//i.test(finalUrl)) {
      throw new Error('Invalid external download URL.');
    }
  }

  onProgress({
    activeSlot: build.slot,
    percent: 100,
    loadedBytes: build.sizeBytes,
    totalBytes: build.sizeBytes,
    statusText: `Starting browser download: ${build.fileName} (${formatBytes(build.sizeBytes)})`,
    error: null,
  });

  // Trigger native browser download directly (no 200MB+ JS RAM Blob buffering stall)
  const link = document.createElement('a');
  link.href = finalUrl;
  link.download = build.fileName || (isAndroidSlot(build.slot) ? 'Atomic-Frontline.apk' : 'Atomic-Frontline.exe');
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    onProgress({
      activeSlot: null,
      percent: 100,
      loadedBytes: build.sizeBytes,
      totalBytes: build.sizeBytes,
      statusText: `Download started for ${build.fileName}. Check your browser downloads bar.`,
      error: null,
    });
  }, 600);
}
