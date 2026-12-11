# Atomic Frontline Ultra — Release Guide

**Atomic Frontline Ultra** is the separate, paid **PC-only** edition of Atomic Frontline.
Price: **₹500 INR / $5 USD** (fixed — not FX-derived).

It ships as its own `.exe` with its own app identity. The free Atomic Frontline builds
(Android APK, free PC installer/portable) are **completely unaffected**.

---

## 1. Architecture — one engine, two editions

| | Standard (free) | Ultra (paid) |
|---|---|---|
| Entry page | `play.html` / `index.html` | `ultra.html` |
| Desktop entry | `electron/main.cjs` | `electron/main-ultra.cjs` |
| App ID | `com.atomicfrontline` | `com.atomicfrontline.ultra` |
| Product name | Atomic Frontline | Atomic Frontline Ultra |
| Builder config | `electron-builder.yml` | `electron-builder.ultra.yml` |
| Output folder | `dist-electron/` | `dist-electron-ultra/` |
| Physics | 60 Hz / 4 solver iterations | 60–144 Hz / 4–12 solver iterations |
| Textures | bundled `.webp` | external HD pack (`ultra-assets/`, ~1.5 GB) |
| Installed size | ~470 MB | ~1.96 GB |
| Revive / knockdown | no | yes (Clash Squad) |
| Passive health regen | yes | **no** |

Edition detection (`src/config/edition.js`):

```js
window.__ATOMIC_EDITION__ === 'ultra'   // set by the desktop shell
// or
?edition=ultra                          // browser / dev
```

`detectEdition()` returns `'ultra'` or `'standard'`. `IS_ULTRA` gates **every** Ultra-only
code path. The standard build never constructs an Ultra module, so its behaviour is unchanged.

### Ultra-only modules

| File | Purpose |
|---|---|
| `src/config/edition.js` | Edition detection, presets, price, defaults |
| `src/ultra/UltraHardware.js` | GPU/CPU/RAM probe → budget / mid / high / extreme profile |
| `src/ultra/UltraRevive.js` | Clash Squad knockdown + NPC revival system |
| `src/ultra/UltraVehicleModels.js` | High-detail procedural vehicle body + wheel kits |
| `src/ultra/UltraAircraftModels.js` | High-detail procedural C-130 + recon aircraft kits |
| `src/ultra/UltraMenu.js` | Professional Ultra lobby UI |
| `src/ui/ultra-hud.css` | Knocked-down / revive overlay styles |

---

## 2. Ultra presets and automatic hardware tiers

### Manual presets

| Preset | Quality | Upscaling | Physics | Solver | HD pack | Bots |
|---|---|---|---|---|---|---|
| **CINEMATIC** (default) | 3 | off | 120 Hz | 8 | 4K | 8 |
| **PERFORMANCE** | 2 | FSR Quality | 120 Hz | 6 | standard | 6 |
| **REALISM** | 3 | off | 144 Hz | 12 | 8K | 8 |

### AUTO (default on a fresh install)

`src/ultra/UltraHardware.js` probes the real GPU string (via
`WEBGL_debug_renderer_info`), `navigator.hardwareConcurrency` and `navigator.deviceMemory`,
then picks a tier. AUTO is re-evaluated on every launch; a profile the player explicitly
selected is never overwritten.

| Tier | Detect | Quality | Upscaling | Physics | HD pack |
|---|---|---|---|---|---|
| **BUDGET PC** | software renderer, ≤4 threads or ≤4 GB RAM | 1 | FSR Performance + dynamic res | 60 Hz / 4 | standard |
| **MID-RANGE PC** | modern integrated GPU, good CPU/RAM | 2 | FSR Balanced + adaptive res | 60 Hz / 4 | standard |
| **HIGH-END PC** | discrete GPU (RTX 20/30/40/50, GTX 16/10, RX 5/6/7) | 2 | FSR Quality | 120 Hz / 6 | standard |
| **EXTREME PC** | RTX 30/40/50, RX 6700+/8700+/9600, Arc A/B | 3 | native | 120 Hz / 8 | 4K |

The tier also scales the **3D model detail** (vehicle / aircraft kits), so a budget PC
never pays for extreme geometry.

---

## 3. Building

```bash
# 1. Build the HD texture pack (~1.5 GB, takes a while)
npm run ultra:hd                 # -> ultra-assets/

# 2. Build the Ultra desktop app
npm run app:build:ultra          # -> dist-electron-ultra/

# 3. Copy the installers to release/ with the exact paid asset names
npm run ultra:release            # -> release/
```

### Output

```
dist-electron-ultra/
  Atomic Frontline Ultra Setup 1.0.0.exe        (~1.74 GB)
  Atomic Frontline Ultra-1.0.0-Portable.exe     (~1.73 GB)
  win-unpacked/                                 (~1.96 GB installed)
    resources/ultra-assets/                     (~1.50 GB HD pack)

release/
  Atomic-Frontline-Ultra-1.0.0-Setup.exe
  Atomic-Frontline-Ultra-1.0.0-Portable.exe
```

> The `release/` names are what the paid endpoints look for. Never rename them.

### `electron-dist-clean` workaround

`electron-builder.ultra.yml` sets `electronDist: electron-dist-clean`. This is a local copy
of the Electron runtime, because copying `node_modules/electron/dist` directly fails on
Windows with `EPERM: operation not permitted, copyfile ... d3dcompiler_47.dll` when the
runtime is OS-locked. The folder is **git-ignored**. Recreate it with:

```bash
# from a PowerShell prompt
Copy-Item -Recurse node_modules/electron/dist electron-dist-clean
# if d3dcompiler_47.dll is locked, copy it from dist-electron/win-unpacked/
```

---

## 4. The paid gate

```
Firebase sign-in
      │
      ▼
/api/payments/create-checkout  (Razorpay ₹500 / Stripe $5)
      │
      ▼
/api/payments/verify  ──►  HMAC-signed Ultra license  { tier: 'ultra', sub: <uid> }
      │
      ▼
/api/ultra/ticket  (Bearer Firebase token + Ultra license)
      │
      ▼
downloadUrl: /api/ultra/download/pc-ultra-installer?ticket=<signed download ticket>
```

* The license is **bound to the same UID** as the Firebase sign-in.
* `/api/ultra/ticket` returns **402 Payment Required** without a valid Ultra license.
* `/api/ultra/download/:slot` **never** falls back to a bearer token alone — a signed
  download ticket is mandatory.
* Tickets are short-lived (15 min) and signed with HMAC-SHA256.

### Endpoints

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/api/ultra/pricing` | GET | none | ₹500 / $5 price payload |
| `/api/ultra/ticket` | POST | Firebase bearer + Ultra license | Issue a download ticket |
| `/api/ultra/download/pc-ultra-installer` | GET/HEAD | download ticket | `Atomic-Frontline-Ultra-1.0.0-Setup.exe` |
| `/api/ultra/download/pc-ultra-portable` | GET/HEAD | download ticket | `Atomic-Frontline-Ultra-1.0.0-Portable.exe` |

These same handlers are imported by `server/multiplayer.js`, so the **local dev server and the
Electron desktop relay enforce exactly the same paid gate** as the deployed Vercel endpoints.
When a local copy exists in `release/` (or `dist-electron-ultra/`) the download is streamed
from disk; otherwise it falls back to the GitHub release asset.

### Slots

| Slot | Asset name | Tag |
|---|---|---|
| `pc-ultra-installer` | `Atomic-Frontline-Ultra-1.0.0-Setup.exe` | `ultra-v1.0.0` |
| `pc-ultra-portable` | `Atomic-Frontline-Ultra-1.0.0-Portable.exe` | `ultra-v1.0.0` |

---

## 5. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DOWNLOAD_TICKET_SECRET` | **yes** | HMAC key for download tickets **and** Ultra licenses. **Must be stable across every instance** — otherwise a ticket issued by one instance fails on the next. |
| `RAZORPAY_KEY_ID` | for INR payments | Razorpay checkout |
| `RAZORPAY_KEY_SECRET` | for INR payments | Razorpay signature verification |
| `STRIPE_SECRET_KEY` | for USD payments | Stripe checkout |
| `GITHUB_RELEASE_TOKEN` | for private releases | Authenticated GitHub asset download |
| `ULTRA_ADMIN_UIDS` | optional | Comma-separated Firebase UIDs allowed to download Ultra without buying (owner/admin access) |
| `GITHUB_ULTRA_RELEASE_TAG` | optional | Defaults to `ultra-v1.0.0` |
| `GITHUB_RELEASE_OWNER` | optional | Defaults to `gowshik18vk-del` |
| `GITHUB_RELEASE_REPO` | optional | Defaults to `Atomic-Frontline` |

Without `DOWNLOAD_TICKET_SECRET` the HMAC layer falls back to a per-process `EPHEMERAL_SECRET`.
Tickets then break as soon as the process restarts or a second instance handles the request.

Copy `.env.example` to `.env` and fill it in locally.

---

## 6. Publishing to GitHub

```bash
# 1. Create the release (tag must match GITHUB_ULTRA_RELEASE_TAG)
gh release create ultra-v1.0.0 \
  --repo gowshik18vk-del/Atomic-Frontline \
  --title "Atomic Frontline Ultra 1.0.0" \
  --notes "Paid PC edition — ₹500 / $5."

# 2. Upload the two binaries with the EXACT asset names
gh release upload ultra-v1.0.0 \
  --repo gowshik18vk-del/Atomic-Frontline \
  release/Atomic-Frontline-Ultra-1.0.0-Setup.exe \
  release/Atomic-Frontline-Ultra-1.0.0-Portable.exe

# 3. Verify
gh release view ultra-v1.0.0 --repo gowshik18vk-del/Atomic-Frontline
```

If the release is **private**, `GITHUB_RELEASE_TOKEN` must be set on the server, otherwise the
asset download returns 404/502.

---

## 7. Website

`src/website/components/UltraEditionCard.tsx` is mounted in `src/website/pages/DownloadPage.tsx`.
It shows the **₹500 / $5** price and four states:

* **Coming Soon** (default until launch) — a `COMING SOON` button. Clicking it shows a
  "final preparation" notice. Flip the `comingSoon` prop off on `DownloadPage` to enable sales.
* **Buy** — Razorpay (₹) / Stripe ($) checkout, then the license is stored against the
  signed-in UID.
* **Download** — a licence-bound download button that calls `/api/ultra/ticket` and then
  follows the returned `downloadUrl`.
* **Admin** — when the signed-in user is an admin (`adminAuth.isAdmin`), the download buttons
  appear without a purchase. The ticket endpoint accepts either a UID listed in
  `ULTRA_ADMIN_UIDS` or a valid local admin session (`x-admin-session`).

`src/website/services/ultraService.ts` wraps the API calls.

---

## 8. Ultra gameplay additions

### Clash Squad knockdown & revival (`src/ultra/UltraRevive.js`)

* A lethal hit **knocks the operator down** instead of eliminating them.
* **30 seconds** of bleed-out. If nobody revives them in time they are eliminated.
* A friendly **NPC runs to them and channels a 2 second revive**.
* The player can also revive a downed squadmate: hold **F** next to them.
* Further damage on a downed operator is a **finish** — it eliminates them immediately.
* A downed operator keeps `alive === true`, so the round does not end while someone can
  still be picked up. The kill is only scored on the real elimination.

Rules live in `REVIVE` (`DOWNTIME`, `CHANNEL`, `RANGE`, `HEALTH`, `ARMOR`, `CRAWL_SPEED`).

### No passive health regeneration

Ultra removes the free 25 HP/s passive regeneration. Health comes from **medkits, bandages
and armour plates** only. Implemented in `Player.regen()` behind `game.ultraRules.noPassiveRegen`.

### Vehicle and flight upgrades

* `src/ultra/UltraVehicleModels.js` — panelised body, wheel arches, bull bar / roll cage,
  roof rack, jerry cans, tow hooks, mirrors, exhaust, antenna, mud flaps, lights, beacon,
  multi-spoke rims, brake discs + calipers, all-terrain tyres with instanced tread blocks,
  and visible coilover springs, dampers and wishbone links.
* `src/ultra/UltraAircraftModels.js` — C-130 fuselage panel hoops and seams, radome, framed
  cockpit glazing, cargo interior and ramp, four nacelles with 4-blade propellers and motion
  blur discs, detailed nose/main landing gear, control surfaces, nav / strobe / anti-collision
  lights, refuelling probe, gun blisters, antenna arrays; plus a recon variant with a canopy,
  tail boom, FLIR ball and heat-tinted exhaust nozzles.
* Both kits scale with `game.settings.quality` (1 / 2 / 3) so a budget PC stays cheap.

### Professional lobby UI and boot screen

* `src/ultra/UltraMenu.js` renders a full command-centre lobby for Ultra only:
  top command bar (operator card, wordmark, live clock, edition badge, currency chips),
  left nav rail, mode cards (Clash Squad featured), map strip, deployment panel with a large
  DEPLOY button, squad roster, hardware/performance readout and a system summary.
* `src/ultra/ultra.css` is fully scoped under `.is-ultra` so it cannot leak into the standard
  build. It respects `prefers-reduced-motion` and scales from 1280×720 to 4K.
* `ultra.html` ships an inline boot screen (wordmark, sweeping progress bar, rotating status
  lines) that renders before the JS bundle and fades out when the engine loader is dismissed.
* The standard `ff-lobby` UI is untouched — `Menu.renderPage()` only swaps in the Ultra lobby
  when `IS_ULTRA && !paused && page === 'home'`.

---

## 9. Verification

```bash
npm run check                      # markers + refs + typecheck + build
npm run ultra:test                 # 27 revive checks + 11 paid-gate checks
npm run ultra:probe                # boots Standard + Ultra and compares them
npm run ultra:shot                 # writes tools/shots/ultra-lobby.png
```

`ultra:probe` asserts the standard build is untouched (edition `standard`, 60 Hz physics,
4 solver iterations, standard texture tier, no revive system, passive regen on) and that Ultra
has the professional lobby, the revive system, no passive regen and the boot screen dismissal.

`ultra:test` needs no secrets. `ultra:probe` and `ultra:shot` need Playwright's Chromium
(`npx playwright install chromium`).

---

## 10. Known limitations / required before launch

* **Secrets must be configured.** `DOWNLOAD_TICKET_SECRET` (stable!), `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `STRIPE_SECRET_KEY` and (for a private release) `GITHUB_RELEASE_TOKEN`
  are all still unset in this checkout. Real payments will not complete without them.
* **The GitHub release `ultra-v1.0.0` does not exist yet.** The two binaries have to be
  uploaded (section 6) before any paid download can resolve a CDN asset.
* **The installers are unsigned.** `electron-builder` reports
  `no code signing certificate configured, signing is skipped`. Windows SmartScreen will warn
  on first run. A code-signing certificate is required for a public paid release.
* **The Ultra build has not been smoke-tested from the packaged `.exe`.** The web build, the
  edition probe and the full installer all compile; the packaged app should be launched once to
  confirm `ultra.html` loads and `/ultra-assets/...` is reachable from the packaged resource
  folder.
* **Sales are behind the Coming Soon state.** `DownloadPage` passes `comingSoon` to the Ultra
  card. Remove that prop once the release and payment secrets are live.
* **Standard-build regression check.** The standard entry must still boot at 60 Hz physics
  with the bundled `.webp` textures — `npm run ultra:probe` asserts this automatically.
* `scripts/prepare-ultra-assets.mjs` is a leftover from an earlier asset flow and is no longer
  part of the Ultra build. It can be deleted.
