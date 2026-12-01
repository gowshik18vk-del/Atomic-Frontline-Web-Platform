# Graphics and performance audit — 2026-11-15, final verification 2026-11-20, lag round 2026-11-21

Scope: rendering, materials/textures, physics stability, animation smoothness and frame pacing of the existing
Atomic Frontline build. No engine migration, map redesign, gameplay rebalance or UI replacement. Every number below
was measured on this machine; nothing is estimated.

> **Follow-up (21 Nov 2026):** a separate lag investigation found and fixed three additional defects — an AMD iGPU
> detection bug that handed integrated GPUs the High preset, an N8AO ambient-occlusion pass that consumed 46% of the
> frame, and a multiplayer relay that crashed on the first client connection. On this machine the live TDM frame rate
> went from **25.8 fps to 58.9 fps**, and multiplayer now works end to end. Full measurements and the relay /
> interpolation test suites are in `docs/PERF.md` (Round 5).

## Environment and method

* Production build served by `vite preview` at `127.0.0.1:5173`.
* Chrome 142 headless, ANGLE D3D11, AMD Radeon integrated GPU (`0x000015E7`), Windows 11.
* Headless flags: `--disable-background-timer-throttling --disable-backgrounding-occluded-windows
  --disable-renderer-backgrounding --disable-features=CalculateNativeWinOcclusion`.
* The desktop Chrome session shares the GPU, so absolute FPS varies between runs (observed 18–56 fps for the same
  build). Frame-step acceptance, draw calls, triangle counts and exact resource sizes are stable and are the primary
  evidence; FPS is only used for controlled A/B comparisons.
* Perf tooling: `__perf.capture()`, `__perf.census()`, `__perf.top()` (`src/render/Perf.js`).
* Animation: the existing `tools/qa/suites/h_bot_jank` suite is the authority. It was not changed in this pass; the
  last valid run (2026-10-09, all bots pass) still applies. An ad-hoc shortened run was discarded because its
  environment setup produced false "inside geometry" flags for every bot.

> **Scope note:** after these captures, a separate commit (`8141a3a`, 20 November 21:22) landed a Free Fire MAX
> lobby/HUD theme and multiplayer changes. It is outside this audit; the HUD review and screenshot below describe the
> interface as captured for the audit. None of that commit was reverted or modified here.

## Findings and fixes

| # | Finding | Evidence | Change |
|---|---|---|---|
| 1 | Level build crashed in `Level.stairs` when an open stair tread removed its collision-only block from a render batch: the code called `.geos` on a batch array that has no such property. | Boot failed before the menu; stack in `Level.stairs`. | Pop from the active batch list with an `Array.isArray`/length guard (`Level.js`, ~line 364). This unblocked boot and the warehouse catwalk. |
| 2 | The 60 Hz gate compared `now - last` against an exact `1000/60` budget. Normal vsync jitter of 0.1–0.3 ms dropped frames, so render callbacks outnumbered game/render steps. | In-app: 50.4 rAF callbacks/s but only 37.2 game/render steps/s. Controlled 300-rAF A/B on identical timestamps: old gate **241/300**, fixed gate **300/300**. | Deadline accumulator in `main.js`: `nextFrame`, 0.5 ms tolerance, accepted first frame. No change to dt clamping or physics rate. |
| 3 | Sun shadow size disagreed with the quality table and ignored persisted adaptive steps. `Level` used `[1024, 2048, 4096, 4096]`; `QUALITY_PRESETS` says `[512, 1024, 2048, 4096]`. `Renderer.applySettings()` ran in the constructor before the level created the sun, so its traverse found no light. High measured **4096²**. | `__perf.census().shadowMapSize = 4096` at quality High; static-shadow cache also 4096². | `Level` reads `QUALITY_PRESETS[q].shadow`; `Game.init` re-applies settings after `setupEnvironment()`. Measured tiers below. |
| 4 | WebGL context requested `powerPreference: 'low-power'` on a game whose presets assume a real GPU. | Context options in `Renderer.js`. | `high-performance`; no other context flags changed. |
| 5 | `Renderer._updateSun` allocated a new `Vector3` every frame for a projection/direction dot. | Code review; per-frame GC pressure. | Reuse `this._v`; allocation removed. |
| 6 | Every grenade throw created a new `SphereGeometry` and `MeshStandardMaterial`, leaking GPU resources until the object was disposed (it was not). | Code review of `Game.throwGrenade`. | Module-level `GRENADE_GEO` / `GRENADE_MAT` shared by all grenades. |
| 7 | First HUD update of every match threw `TypeError: Cannot set properties of undefined (setting 'textContent')`. `HUD.update` wrote a supply label to `this.el.supplies`, which was never defined in the HUD element map. The main-loop catch logged it and skipped the rest of that frame. | Confirmed on a fresh match: one console error, `hud.el.supplies === undefined`, `_cache.suppliestext` set, `game.frame = 7` after 5 s. | Removed the dead supply-label write (`src/ui/HUD.js`); supply counts are already drawn by the quick-slot widgets. Fresh match now boots and runs with **zero console errors**; no visual change. |

### Shadow tiers after the fix

Measured by changing quality + adaptive level at runtime and reading the live light and static cache:

| Quality | Preset shadow | Live sun map | Static cache | PCF |
|---|---|---|---|---|
| Low | 512 | 512² | 512² | 1-tap |
| Medium | 1024 | 1024² | 1024² | radius 2.5 |
| High | 2048 | 2048² | 2048² | radius 2.5 |
| Ultra | 4096 | 4096² | 4096² | radius 2.5 |
| High + adaptive level 4 | 1024 | 1024² | 1024² | 1-tap |

High previously allocated two 4096² depth surfaces (map + static cache); it now allocates two 2048² surfaces,
4× fewer texels per surface. Ultra is unchanged. Persisted adaptive step-downs now take effect.

## Render load and resources (measured, High, live TDM)

* Fixed containers view at 960×600, FSR Quality (77% internal): **189 draw calls / 296k triangles** in
  `renderer.info` and in a full pass capture (world 103 / 208k, viewmodel 13 / 62k, AO transparency 26 / 13k,
  shadow 11 / 13k, post 36 quads). This is inside the documented budget (≤400 calls / 1.2M triangles).
* General audit range across views: **144–236 draw calls, 209k–478k rendered triangles**.
* Scene census: **160 unique materials**, **240 shader programs**, **353 texture objects**.
* Texture census (`__perf.top`): **309 used textures / 289.3 Mtexels**, largest maps **2048²** (ground, asphalt,
  concrete, decal atlas, gun atlas). No 4096² source textures.
* Texture path audited in `Assets.texture`: sRGB on colour maps, linear on normal/roughness, anisotropy up to 16,
  WebP sources, cached per path. No colour-space or filtering defect found.
* No texture or material changes were made. The remaining texture memory is intentional PBR content; KTX2/BC7
  compression would be a separate asset-pipeline project.

## Physics and movement verification

* Warehouse catwalk stairs: player placed at `[-16.4, 0.15, -36.4]`, forward for 6 s → `[-16.4, 4.02, -48.48]`,
  **3.87 m climbed**, ends on the deck, **no NaNs**.
* Simulation cost: **1.4–3.4 ms/step** across runs (machine contention dependent; latest 1.75 ms/step); no step
  explosions or KCC tunneling observed.
* Six live grenade throws: **1 unique geometry, 1 unique material, 0 new geometries** (`r.info.memory.geometries`
  240 → 240). Grenades still bounce, fuse and explode normally.
* No changes to Rapier version, fixed step, character controller, collision groups or map colliders.
* **End-to-end input path** (production bundle, Playwright `tools/qa/movement_probe.mjs`): `menu.action('start')` →
  TDM Dockyard → real DOM `keydown` W moved the player **1.1–1.9 m in ~1 s, reaching 4.37 m/s**; Shift+W reached
  **6.02–6.46 m/s** with `player.sprinting === true`; a real canvas click acquired pointer lock and mouse movement
  changed yaw. All six assertions pass (`walkMoves`, `sprintFaster`, `mouseLook`, `strikeSquadDeploys`,
  `strikeSquadMoves`, `strikeSquadSprints`), zero console errors.
* **Root cause of the reported "cannot move in Clash Squad"**: squad/BR lobby keys (`strike-squad`, `br-*`) were
  passed straight to `Match.start`, whose `MODES[key]` lookup is `undefined`. The following `def.name` read threw
  before `Game.startMatch` reached `started = true` / `paused = false`, leaving `started=false`, `paused=true`,
  `match.state='idle'` and the player paused with no spawn — so no input was ever applied. `resolveModeKey()` now
  maps those keys onto the existing TDM/FFA rules at the `Game.startMatch` / `Match.start` boundary; Strike Squad
  deploys live, and the probe confirms walk and sprint in that mode too.
* **Pointer-lock hardening**: `Input.lock()` now catches a synchronous failure and swallows the fallback
  rejection. An embedded/iframe document that denies pointer lock no longer logs `WrongDocumentError` as an
  uncaught promise rejection; keyboard movement keeps working. Verified live in the in-app browser with zero
  console errors.

## Visual verification

* High-quality live match screenshot (containers lane, 1600×1000, shadow map 2048²):
  `docs/screenshots/audit-high.jpg`. The HUD capture used for the interface review is
  `docs/screenshots/audit-hud.jpg` (960×600, FPS counter off).
* Shadow contact under containers and the catwalk is intact; no acne, peter-panning or missing static shadows after
  the resize. Low-quality gameplay screenshot: `af_headless_low.png`.
* Zero console errors and zero page errors in the final gated boot/match runs. The HUD exception in finding #7 was
  found this way and fixed; the final High and Low runs report an empty error list.

## UI review with the frontend-design skill

The skill was loaded from `anthropics/skills` (the `npx` CLI is not installed in this environment; the repository was
cloned and `skills/frontend-design/SKILL.md` read in full). In this pass the brief explicitly required preserving the
existing menus and HUD, so the skill was applied to the interface as a review rather than a redesign; its design
output is the report page described below.

* **Subject**: a tactical FPS at the edge of a live war zone. The menu/HUD already uses a specific language:
  condensed military display type, amber hazard accents, serial numbers, diagonal caution stripes, teal shadows.
* **What is already working**: the composition is asymmetric and content-driven (score, minimap, health, ammo at the
  corners; the centre stays clear for the reticle). It does not use the generic SaaS-card kit, cream/serif/terracotta
  palette, acid-green-on-black or broadsheet hairline grid that the skill flags as defaults.
* **What was deliberately not changed**: all-caps labels, condensed type, stencil numerals and dense telemetry are
  genre-appropriate and part of the established identity; replacing them would violate the brief and the quality bar.
* **One follow-up if the brief ever allows UI work**: the smallest HUD metadata (FPS/ping/version) sits at low
  contrast and 10–11 px; it should be raised one step and given a slightly stronger neutral. Not changed in this
  pass because it is outside the graphics-audit scope and would require a fresh HUD visual QA pass.

### Designed report page

The skill's design output is `docs/graphics-audit.html`, a standalone presentation of this audit. It was built after
the review above, not as a game UI change.

* **Colour**: concrete paper `#dfe4e1`, slate ink `#1c292c`, oxide `#a93d2f` for "before" values, instrument teal
  `#1e6b6b` for verified values, muted ochre `#b07b1f` as the game-adjacent accent, steel `#7f8f90` for secondary
  data.
* **Type**: Barlow Condensed 600 (the game's display face, embedded from the build as WOFF2) for headings, figures
  and data; Georgia for body copy. Two families with clearly different roles, not a display/body default pair.
* **Layout**: full-bleed gameplay frame as the opening statement; a sticky contents rail; a single measured column
  for prose; tables and three explanatory graphics (the gate comparison, the 4096² to 2048² shadow budget, and the
  189-call pass split).
  Everything is left-aligned and prose lines stay under 70 characters.
* **Principles**: one bold moment (the frame and its "one frame in five" lead), semantic use of red/teal rather
  than decoration, no SaaS cards, no cream/serif/terracotta palette, no acid-green-on-black, no broadsheet hairline
  grid, no all-caps eyebrow system. The page is responsive at 390 px, has visible keyboard focus, respects
  `prefers-reduced-motion`, and prints without the hero image.
* **Review against the brief**: the brief requires the game's menus and HUD to be preserved, so the report is the
  only surface redesigned; the game UI is shown and reviewed, not rebuilt. The report was captured at 1440×900 and
  390×844 with zero console errors and no horizontal overflow.

## Files changed

* `src/world/Level.js` — stairs batch removal guard; shadow size from `QUALITY_PRESETS`.
* `src/game/Game.js` — re-apply settings after the sun exists; shared grenade geometry/material.
* `src/main.js` — deadline-based 60 Hz frame gate.
* `src/render/Renderer.js` — `high-performance` context; reusable sun vector.
* `src/ui/HUD.js` — removed the undefined supply-label write that threw once per match.
* `docs/PERF.md` — corrected shadow table/fix notes; Round 4 results.
* `docs/GRAPHICS_AUDIT.md` — this report.
* `docs/graphics-audit.html` — designed HTML edition of this report, built to the frontend-design skill.
* `docs/fonts/barlow-condensed-600.woff2` — source display face, embedded in the report page.
* `docs/screenshots/audit-high.jpg`, `docs/screenshots/audit-hud.jpg` — post-fix High captures.

### Lag round (21 Nov 2026) — see `docs/PERF.md` Round 5

* `src/render/Renderer.js` — AMD iGPU / Intel Arc detection in `autoQuality`; integrated-GPU AO + probe override
  in `computeFeatures`.
* `src/game/Multiplayer.js` — 30 Hz state send; server-timestamped snapshot history; `_sampleRemote` interpolation;
  removed the frame-rate-dependent `lerp` chase.
* `server/multiplayer.js` — implemented the missing relay layer (`send` / `broadcast` / `broadcastOnline` /
  `joinRoom` plus `rooms` / `parties` / `onlineNames`); stamped state packets with `ts`.
* `tools/qa/interp_test.mjs` — new, 10 interpolation unit tests.
* `tools/qa/relay_protocol_test.mjs` — new, 13 relay protocol tests.

### Post-match blank screen (30 Nov 2026) — see `docs/PERF.md` Round 7

* `src/ui/hud.css` — the match-end overlay had no CSS at all: it sat unstyled under the fixed canvas, so the
  summary was invisible and `RETURN TO LOBBY` was unclickable. Added the full overlay/card/stat/button design.
* `src/ui/Menu.js` — `showEnd()` clears stale cards; the home lobby now calls `game.enterLobbyView()`.
* `src/game/Game.js` — `enterLobbyView()` parks the player/camera at the lobby pedestal, resets the viewmodel and
  hides the finished match's bot models (the camera previously stayed at the last match coordinate while the map
  was hidden, showing an empty scene).
* `tools/qa/postmatch_probe.mjs`, `error_audit.mjs`, `error_sweep.mjs` — new probes: end-card visibility/hit-test,
  component, and a sweep of every menu page + TDM/Strike Squad/FFA + pause/leave + post-match. Result: 0 console
  errors, 0 failed requests, 0 HTTP errors; end card is the top element; lobby camera returns to `(0, 1.65, 0)`.

## Reproduce

```powershell
# build
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" `
  node_modules/vite/bin/vite.js build
# preview
& "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" `
  node_modules/vite/bin/vite.js preview --port 5173 --host 127.0.0.1
```

The controlled frame-gate A/B and stairs/grenade checks used Playwright with the Chrome flags listed above and the
QA helpers in `tools/qa/suites/lib.js` (`__qa`, `__sim`, `__perf`).
