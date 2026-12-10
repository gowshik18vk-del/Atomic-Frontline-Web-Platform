import type { BuildsState, GalleryItem, ReleaseRecord, SiteContent, UpdatePost } from './types';

export const DEFAULT_SITE_CONTENT: SiteContent = {
  gameName: 'ATOMIC FRONTLINE',
  tagline: 'Tactical Battle Royale & 4v4 Strike Squad across Ashfall Island and Dockyard Harbor.',
  logoUrl: '/brand/logo-256.webp',
  heroImageUrl: '/brand/key-visual.webp',
  heroVideoUrl: '/assets/atomic-frontline-loading.mp4',
  introLabel: 'FIELD BRIEFING // 01',
  introTitle: 'PRECISION BALLISTICS. COMBINED ARMS. ZERO COMPROMISE.',
  introBody:
    'Atomic Frontline is a modern-era tactical first-person shooter engineered for PC, Android, and instant browser deployment. Drop from C-130 transport across a 2,400m connected warzone, contest high-stakes 4v4 economy rounds at Dockyard Harbor, or host low-latency squad rooms with integrated voice comms.',
  aboutOverviewTitle: 'OPERATIONAL OVERVIEW',
  aboutOverviewBody:
    'Built around responsive 60 Hz simulation, physical projectile ballistics, and full weapon customization, Atomic Frontline bridges large-scale Battle Royale survival with tight round-based tactical gunplay across desktop and mobile hardware.',
  aboutConceptTitle: 'GAMEPLAY CONCEPT',
  aboutConceptBody:
    'Every engagement rewards positioning, recoil discipline, and squad coordination. Players manage tactical reloads, weapon penetration through cover, armor plates, field medkits, and fragment grenades while adapting to dynamic circle closures or round-by-round Strike Squad buy phases.',
  aboutEnvironmentTitle: 'THEATRES OF OPERATION',
  aboutEnvironmentBody:
    'Deploy across Ashfall City—a 2400m × 2400m interconnected island spanning 14 distinct sectors including Blackridge Peaks, Ironport Harbor, Sentinel Base, Redwood Valley, Eclipse Dam, and Northstar Airport—or enter tight industrial close-quarters combat inside Dockyard Harbor and Airdrop Warzone.',
  aboutModesTitle: 'ACTIVE COMBAT MODES',
  aboutModesBody:
    'Queue into Battle Royale (Solo, Duo, and 4-Player Squad) featuring C-130 aerial insertion, freefall skydive, and parachute navigation, or switch to Strike Squad 4v4 (best-of-7 tactical rounds with an 18-second buy phase). Private custom lobbies also support TDM, FFA, Gun Game, and 1v1 Duel rulesets.',
  aboutCombatTitle: 'COMBAT & MOVEMENT SYSTEMS',
  aboutCombatBody:
    'Traverse terrain with tactical sprint, slide-crouch transitions, vaulting, and mantling. Firearms model muzzle velocity, damage drop-off ranges, head/limb multipliers, closed/open-bolt mechanics, and learnable spray patterns modifiable across six Gunsmith attachment slots.',
  aboutPlatformsTitle: 'CROSS-PLATFORM DEPLOYMENT',
  aboutPlatformsBody:
    'Atomic Frontline ships as a native Windows desktop package (.exe Installer & Portable), an Android mobile package (.apk) with dedicated touch controls and customizable HUD layout editor, and a direct WebGL2 browser client.',
  features: [
    {
      id: 'feat-ballistics',
      category: 'Combat',
      title: 'Ballistic Velocity & Learnable Recoil',
      description:
        'Shots travel with per-weapon muzzle velocity, surface penetration ratings, head/leg damage multipliers, and deterministic spray patterns paired with tactical vs. empty reloads.',
      specs: ['60 Hz simulation step', 'Surface penetration', 'Tactical & dry reloads', 'Cookable frag grenades'],
      status: 'LIVE',
    },
    {
      id: 'feat-movement',
      category: 'Combat',
      title: 'Tactical Mobility & Vehicle Handling',
      description:
        'Sprint, double-tap tactical sprint, crouch-slide, vault/mantle obstacles, and pilot 4x4 Armored MRAPs or Fast Attack Recon Buggies with 4-wheel raycast suspension.',
      specs: ['Tactical sprint & slide', 'Vault & mantle traversal', '4x4 MRAP & Recon Buggy', 'Handbrake drift & boost'],
      status: 'LIVE',
    },
    {
      id: 'feat-ashfall',
      category: 'Maps and Environments',
      title: 'Ashfall Island (2400m × 2400m)',
      description:
        'Connected open-world Battle Royale map with 14 named regions, road networks, dynamic weather, time-of-day HDRI sky system, and C-130 aerial insertion.',
      specs: ['14 named sectors', 'C-130 drop-point targeting', 'Dynamic zone circle', 'Industrial & alpine biomes'],
      status: 'LIVE',
    },
    {
      id: 'feat-dockyard',
      category: 'Maps and Environments',
      title: 'Dockyard Harbor & Airdrop Warzone',
      description:
        'Purpose-built industrial depot, multi-level warehouse catwalks, container yards, and office interiors engineered for Strike Squad 4v4 and rapid skirmishes.',
      specs: ['Multi-tier catwalks', 'Container yard cover', 'Interior CQB sightlines', 'PVS occlusion culling'],
      status: 'LIVE',
    },
    {
      id: 'feat-arsenal',
      category: 'Weapons and Equipment',
      title: '12 Firearms & 6-Slot Gunsmith',
      description:
        'Customize Assault Rifles (AR-7 Ranger, MCX-7 Spearhead, KR-47 Redline), SMGs, LMGs, Shotguns, Sniper Rifles (WM-338 Apex), and Sidearms across 6 attachment slots.',
      specs: ['Optic, Muzzle, Barrel', 'Underbarrel, Mag, Laser', 'Live stat recalculation', 'Weapon skins & cosmetics'],
      status: 'LIVE',
    },
    {
      id: 'feat-multiplayer',
      category: 'Multiplayer',
      title: 'Squad Relay, Parties & WebRTC Voice',
      description:
        'Authenticate via Firebase, manage friend lists by Player ID, form 2- or 4-player squads, host password-protected private matches, and communicate via optional WebRTC voice.',
      specs: ['Firebase Auth profiles', 'WebSocket match relay', 'Private room codes', 'Optional WebRTC voice'],
      status: 'LIVE',
    },
    {
      id: 'feat-ai',
      category: 'Game Modes',
      title: 'Recast/Detour AI Squads & Modes',
      description:
        'Battle Royale (Solo/Duo/Squad), Strike Squad 4v4 economy rounds, and custom TDM/FFA/Gun Game/Duel matches populated with navmesh-routed tactical bots.',
      specs: ['Battle Royale Solo/Duo/Squad', 'Strike Squad 4v4 buy phase', 'Navmesh sight/sound AI', 'Configurable bot count'],
      status: 'LIVE',
    },
    {
      id: 'feat-ranked',
      category: 'Game Modes',
      title: 'Ranked Competitive Seasons',
      description:
        'Dedicated seasonal skill tiers, regional matchmaking queues, and post-season rewards.',
      specs: ['Skill-tier brackets', 'Regional servers', 'Seasonal leaderboards'],
      status: 'COMING SOON',
    },
    {
      id: 'feat-render',
      category: 'Performance and Graphics',
      title: 'Adaptive WebGL2 Rendering Pipeline',
      description:
        'Hardware-tuned pipeline featuring N8AO ambient occlusion, SMAA anti-aliasing, contrast-adaptive sharpening, dynamic resolution scaling, and mobile touch profiles.',
      specs: ['N8AO + SMAA + CAS', 'Dynamic resolution scale', 'Custom Android touch HUD', 'Native Electron & APK'],
      status: 'LIVE',
    },
  ],
  socialLinks: [
    { label: 'Play Live (Vercel)', url: 'https://atomic-frontline.vercel.app/play.html' },
    { label: 'Official Web Platform', url: 'https://atomic-frontline.vercel.app' },
    { label: 'GitHub Web Platform', url: 'https://github.com/gowshik18vk-del/Atomic-Frontline-Web-Platform' },
    { label: 'Game Releases', url: 'https://github.com/gowshik18vk-del/Atomic-Frontline' },
  ],
  copyrightText: '© 2026 ATOMIC FRONTLINE. ALL RIGHTS RESERVED.',
};

export const PROMO_SHOWCASE_MEDIA: GalleryItem[] = [
  {
    id: 'promo-cinematic-trailer',
    type: 'video',
    title: 'ATOMIC FRONTLINE // DEPLOYMENT SEQUENCE',
    caption: 'Official promotional deployment reel rendered for Atomic Frontline.',
    category: 'Promotional Video',
    url: '/assets/atomic-frontline-loading.mp4',
    thumbnailUrl: '/assets/loading-squad.jpg',
    aspectRatio: '16/9',
    createdAt: 1765000000000,
    isPromo: true,
  },
  {
    id: 'promo-firefight-teaser',
    type: 'video',
    title: 'OPERATION ASH-LINE // BRIEFING LOOP',
    caption: 'Official promotional firefight key loop.',
    category: 'Promotional Video',
    url: '/assets/loading-firefight.webm',
    thumbnailUrl: '/assets/loading-firefight-poster.jpg',
    aspectRatio: '16/9',
    createdAt: 1764900000000,
    isPromo: true,
  },
  {
    id: 'promo-key-art-squad',
    type: 'screenshot',
    title: 'ARMORED VANGUARD KEY ARTWORK',
    caption: 'Official Atomic Frontline promotional key art (not in-match HUD capture).',
    category: 'Promotional Artwork',
    url: '/brand/key-visual.webp',
    aspectRatio: '16/9',
    createdAt: 1764800000000,
    isPromo: true,
  },
];

export const DEFAULT_UPDATES: UpdatePost[] = [
  {
    id: 'upd-mobile-freefire-hd',
    tag: 'MOBILE',
    version: '1.0.1',
    date: '2026-12-09',
    title: 'MOBILE HD RENDERING & FREE FIRE-STYLE TOUCH CONTROLS',
    summary:
      'Eliminated blurry sub-CSS upscaling on phones and redesigned mobile touch controls around an ergonomic Free Fire-style combat arc and auto-sprint joystick.',
    body: [
      'Upgraded mobile pixel-ratio scaling (1.45×–2.0×) with native CAS sharpening, SMAA, 8× texture anisotropy, and 1024-res PCF-lite shadows for crisp visuals on small phone screens without sacrificing smooth FPS.',
      'Redesigned TouchControls into a Free Fire-style layout: large circular right-thumb Fire trigger (drag-to-aim while firing), curved Scope, Jump, Crouch, Reload, Swap, and contextual Loot/Drive buttons.',
      'Added Free Fire Auto-Sprint Lock (push joystick straight up or tap RUN), left-edge Medkit & Frag count badges, top-left Pause/Mic/Map bar, and analogue touch vehicle steering.',
    ],
    author: 'ATOMIC FRONTLINE COMMAND',
    createdAt: 1765290000000,
  },
  {
    id: 'upd-1-0-0',
    tag: 'RELEASE',
    version: '1.0.0',
    date: '2026-12-07',
    title: 'ATOMIC FRONTLINE 1.0.0 — MULTI-PLATFORM LAUNCH BUILD',
    summary:
      'Initial official release packaging Windows Desktop (.exe Installer & Portable), Android (.apk), and the browser WebGL2 client with Ashfall Island Battle Royale and 4v4 Strike Squad.',
    body: [
      'Packaged Windows x64 NSIS Installer and Portable .exe builds via Electron with high-performance GPU flags and embedded LAN multiplayer relay.',
      'Built native Android release .apk via Capacitor with automatic mobile graphics profile, touch dual-stick controls, and persistent custom HUD layout editor.',
      'Includes Ashfall City 2400m × 2400m open world, C-130 airdrop insertion state machine, 4x4 MRAP & Recon Buggy vehicles, 12 weapons, and Firebase Authentication.',
    ],
    author: 'ATOMIC FRONTLINE COMMAND',
    createdAt: 1765110000000,
  },
];

export const EMPTY_BUILDS_STATE: BuildsState = {
  android: {
    slot: 'android',
    available: true,
    comingSoon: false,
    fileName: 'Atomic-Frontline-1.0.1.apk',
    version: '1.0.1',
    sizeBytes: 115580259,
    sizeLabel: '110.23 MB',
    releaseDate: '2026-12-10',
    minRequirement: 'Android 8.0+ (API 26) · ARM64 / WebGL2 / 4 GB RAM recommended',
    systemRequirements: {
      minimum: ['Android 8.0 (Oreo) or higher', 'Snapdragon 720G / Dimensity 700 class GPU', '4 GB RAM', '500 MB free storage'],
      recommended: ['Android 12 or higher', 'Snapdragon 865+ / Adreno 650 class GPU', '6 GB+ RAM', '1 GB free storage'],
    },
    releaseNotes: [
      'Upgraded Mobile HD rendering (1.45×–2.0× DPR scaling, CAS sharpening, SMAA, 8× anisotropy & crisp PCF-lite shadows).',
      'Redesigned Free Fire-style combat-arc touch controls with Auto-Sprint Lock, drag-to-aim Fire trigger & HUD layout editor.',
    ],
    downloadUrl: '/api/builds/download/android',
    source: 'github',
  },
  androidLegacy: {
    slot: 'android-legacy',
    available: true,
    comingSoon: false,
    fileName: 'Atomic-Frontline-1.0.0.apk',
    version: '1.0.0',
    sizeBytes: 115556987,
    sizeLabel: '110.20 MB',
    releaseDate: '2026-12-08',
    minRequirement: 'Android 8.0+ (API 26) · ARM64 / WebGL2 / 4 GB RAM recommended',
    systemRequirements: {
      minimum: ['Android 8.0 (Oreo) or higher', 'Snapdragon 720G / Dimensity 700 class GPU', '4 GB RAM', '500 MB free storage'],
      recommended: ['Android 12 or higher', 'Snapdragon 865+ / Adreno 650 class GPU', '6 GB+ RAM', '1 GB free storage'],
    },
    releaseNotes: [
      'Original v1.0.0 launch Android APK with startup PC / Mobile optimization prompt and dual-stick touch HUD.',
      'Includes Ashfall Island BR, 4v4 Strike Squad, Gunsmith & custom HUD layout editor.',
    ],
    downloadUrl: '/api/builds/download/android-legacy',
    source: 'github',
  },
  pcInstaller: {
    slot: 'pc-installer',
    available: true,
    comingSoon: false,
    fileName: 'Atomic-Frontline-1.0.0-Setup.exe',
    version: '1.0.0',
    sizeBytes: 215988523,
    sizeLabel: '205.98 MB',
    releaseDate: '2026-12-08',
    minRequirement: 'Windows 10 / 11 (64-bit) · WebGL2 / DirectX 11 GPU · 8 GB RAM',
    systemRequirements: {
      minimum: ['Windows 10 64-bit', 'Quad-core CPU @ 2.8 GHz', 'Radeon iGPU / GTX 1050 / RX 560', '8 GB RAM · 600 MB storage'],
      recommended: ['Windows 11 64-bit', '6-core CPU @ 3.6 GHz+', 'RTX 2060 / RX 6600 or better', '16 GB RAM · SSD'],
    },
    releaseNotes: [
      'Standard Windows x64 one-click NSIS installer (.exe) with Desktop & Start Menu shortcuts.',
      'Includes startup PC / Mobile switcher, live Settings -> Video mode toggle, GPU/FX optimizations & LAN relay.',
    ],
    downloadUrl: '/api/builds/download/pc-installer',
    source: 'github',
  },
  pcPortable: {
    slot: 'pc-portable',
    available: true,
    comingSoon: false,
    fileName: 'Atomic-Frontline-1.0.0-Portable.exe',
    version: '1.0.0',
    sizeBytes: 204444735,
    sizeLabel: '194.97 MB',
    releaseDate: '2026-12-08',
    minRequirement: 'Windows 10 / 11 (64-bit) · Standalone Portable · No installation required',
    systemRequirements: {
      minimum: ['Windows 10 64-bit', 'Quad-core CPU @ 2.8 GHz', 'Radeon iGPU / GTX 1050 / RX 560', '8 GB RAM'],
      recommended: ['Windows 11 64-bit', '6-core CPU @ 3.6 GHz+', 'RTX 2060 / RX 6600 or better', '16 GB RAM'],
    },
    releaseNotes: [
      'Standalone Portable single-file executable — double-click to launch without installing.',
      'Distinct from Setup Installer: zero Start Menu or registry footprint, full PC / Mobile startup prompt & LAN relay.',
    ],
    downloadUrl: '/api/builds/download/pc-portable',
    source: 'github',
  },
};

export const INITIAL_RELEASES: ReleaseRecord[] = [
  {
    id: 'rel-android-1-0-1',
    slot: 'android',
    platformLabel: 'Android (Latest)',
    formatLabel: '.apk',
    version: '1.0.1',
    fileName: 'Atomic-Frontline-1.0.1.apk',
    sizeBytes: 115580259,
    sizeLabel: '110.23 MB',
    releaseDate: '2026-12-10',
    releaseNotes: [
      'Mobile HD rendering upgrade (1.45×–2.0× DPR, CAS sharpening, SMAA) and Free Fire-style combat-arc touch controls with Auto-Sprint Lock.',
    ],
    downloadUrl: '/api/builds/download/android',
    createdAt: 1765370000000,
  },
  {
    id: 'rel-android-1-0-0',
    slot: 'android-legacy',
    platformLabel: 'Android (Legacy)',
    formatLabel: '.apk',
    version: '1.0.0',
    fileName: 'Atomic-Frontline-1.0.0.apk',
    sizeBytes: 115556987,
    sizeLabel: '110.20 MB',
    releaseDate: '2026-12-08',
    releaseNotes: [
      'Original v1.0.0 Android launch APK with dual-stick touch HUD, Ashfall Island BR, and 4v4 Strike Squad.',
    ],
    downloadUrl: '/api/builds/download/android-legacy',
    createdAt: 1765200000000,
  },
  {
    id: 'rel-pc-installer-1-0-0',
    slot: 'pc-installer',
    platformLabel: 'Windows PC (Installer)',
    formatLabel: '.exe',
    version: '1.0.0',
    fileName: 'Atomic-Frontline-1.0.0-Setup.exe',
    sizeBytes: 215988523,
    sizeLabel: '205.98 MB',
    releaseDate: '2026-12-08',
    releaseNotes: [
      'Standard Windows x64 NSIS installer (.exe) with Desktop & Start Menu shortcuts and embedded LAN relay.',
    ],
    downloadUrl: '/api/builds/download/pc-installer',
    createdAt: 1765190000000,
  },
  {
    id: 'rel-pc-portable-1-0-0',
    slot: 'pc-portable',
    platformLabel: 'Windows PC (Portable)',
    formatLabel: '.exe',
    version: '1.0.0',
    fileName: 'Atomic-Frontline-1.0.0-Portable.exe',
    sizeBytes: 204444735,
    sizeLabel: '194.97 MB',
    releaseDate: '2026-12-08',
    releaseNotes: [
      'Standalone Portable Windows x64 executable — double-click to launch without installing.',
    ],
    downloadUrl: '/api/builds/download/pc-portable',
    createdAt: 1765180000000,
  },
];
