#!/usr/bin/env node
/**
 * Publishes the official Atomic Frontline Android (.apk) and Windows PC (.exe) builds
 * into Firebase Storage and updates Firestore `siteConfig/builds` + `releases`.
 *
 * Usage (requires GOOGLE_APPLICATION_CREDENTIALS pointing to your Firebase service account JSON):
 *   set GOOGLE_APPLICATION_CREDENTIALS=path\to\serviceAccount.json
 *   node scripts/publish-builds.mjs
 */
import 'dotenv/config';
import { createRequire } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const require = createRequire(resolve('functions/package.json'));
const admin = require('firebase-admin');

const projectId = process.env.VITE_FIREBASE_PROJECT_ID || 'atomic-frontline';
const storageBucket = process.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`;

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Missing GOOGLE_APPLICATION_CREDENTIALS. Download a Service Account key from Firebase Console -> Project settings -> Service accounts.');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId,
  storageBucket,
});

const db = admin.firestore();
const bucket = admin.storage().bucket();

const TARGETS = [
  {
    slot: 'android',
    fieldKey: 'android',
    platformLabel: 'Android',
    formatLabel: '.apk',
    filePath: resolve('dist-android/Atomic Frontline-1.0.0.apk'),
    fileName: 'Atomic Frontline-1.0.0.apk',
    contentType: 'application/vnd.android.package-archive',
    minRequirement: 'Android 9.0+ (ARM64 / WebGL2 / 4 GB RAM recommended)',
    systemRequirements: {
      minimum: ['Android 9.0 (Pie) or higher', 'Snapdragon 720G / Dimensity 700 class GPU', '4 GB RAM', '500 MB free storage'],
      recommended: ['Android 12 or higher', 'Snapdragon 865+ / Adreno 650 class GPU', '6 GB+ RAM', '1 GB free storage'],
    },
    releaseNotes: [
      'Native Android APK packaged with Capacitor 9 and automated mobile render profile.',
      'Includes dual-stick touch controls, HUD layout editor, and Ashfall Island BR / Strike Squad.',
    ],
  },
  {
    slot: 'pc-installer',
    fieldKey: 'pcInstaller',
    platformLabel: 'Windows PC (Installer)',
    formatLabel: '.exe',
    filePath: resolve('dist-electron/Atomic Frontline Setup 1.0.0.exe'),
    fileName: 'Atomic Frontline Setup 1.0.0.exe',
    contentType: 'application/vnd.microsoft.portable-executable',
    minRequirement: 'Windows 10 / 11 (64-bit) · WebGL2 / DirectX 11 GPU · 8 GB RAM',
    systemRequirements: {
      minimum: ['Windows 10 64-bit', 'Quad-core CPU @ 2.8 GHz', 'GTX 1050 / RX 560 (2 GB VRAM)', '8 GB RAM · 600 MB storage'],
      recommended: ['Windows 11 64-bit', '6-core CPU @ 3.6 GHz+', 'RTX 2060 / RX 6600 or better', '16 GB RAM · SSD'],
    },
    releaseNotes: [
      'Windows x64 NSIS one-click installer with Desktop & Start Menu shortcuts.',
      'Bundles standalone Electron shell, GPU performance flags, and embedded LAN multiplayer relay.',
    ],
  },
  {
    slot: 'pc-portable',
    fieldKey: 'pcPortable',
    platformLabel: 'Windows PC (Portable)',
    formatLabel: '.exe',
    filePath: resolve('dist-electron/Atomic Frontline-1.0.0-Portable.exe'),
    fileName: 'Atomic Frontline-1.0.0-Portable.exe',
    contentType: 'application/vnd.microsoft.portable-executable',
    minRequirement: 'Windows 10 / 11 (64-bit) · No installation required',
    systemRequirements: {
      minimum: ['Windows 10 64-bit', 'Quad-core CPU @ 2.8 GHz', 'GTX 1050 / RX 560 (2 GB VRAM)', '8 GB RAM'],
      recommended: ['Windows 11 64-bit', '6-core CPU @ 3.6 GHz+', 'RTX 2060 / RX 6600 or better', '16 GB RAM'],
    },
    releaseNotes: ['Standalone Windows x64 Portable executable — launch directly without installation.'],
  },
];

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

const buildsPayload = {};

for (const item of TARGETS) {
  if (!existsSync(item.filePath)) {
    console.warn(`SKIP missing file: ${item.filePath}`);
    continue;
  }
  const info = statSync(item.filePath);
  const storagePath = `builds/${item.slot}/${item.fileName}`;
  const token = randomUUID();
  console.log(`Uploading ${item.fileName} (${formatBytes(info.size)}) -> gs://${storageBucket}/${storagePath} ...`);
  await bucket.upload(item.filePath, {
    destination: storagePath,
    metadata: {
      contentType: item.contentType,
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  const downloadUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(storageBucket)}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;
  const releaseDate = info.mtime.toISOString().slice(0, 10);

  buildsPayload[item.fieldKey] = {
    slot: item.slot,
    available: true,
    comingSoon: false,
    fileName: item.fileName,
    version: '1.0.0',
    sizeBytes: info.size,
    sizeLabel: formatBytes(info.size),
    releaseDate,
    minRequirement: item.minRequirement,
    systemRequirements: item.systemRequirements,
    releaseNotes: item.releaseNotes,
    downloadUrl,
    storagePath,
    source: 'firebase',
    updatedAt: new Date().toISOString(),
  };

  await db.collection('releases').add({
    slot: item.slot,
    platformLabel: item.platformLabel,
    formatLabel: item.formatLabel,
    version: '1.0.0',
    fileName: item.fileName,
    sizeBytes: info.size,
    sizeLabel: formatBytes(info.size),
    releaseDate,
    releaseNotes: item.releaseNotes,
    downloadUrl,
    storagePath,
    createdAt: Date.now(),
  });
}

if (Object.keys(buildsPayload).length > 0) {
  await db.doc('siteConfig/builds').set(buildsPayload, { merge: true });
  console.log('Published build metadata to Firestore siteConfig/builds and releases.');
} else {
  console.log('No build binaries found to upload.');
}
