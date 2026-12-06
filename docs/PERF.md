# Performance (draw calls, triangles, load)

Owner: perf engineering. Budget at the default **High** quality, typical view, 960x540, including shadows:

| metric | budget |
|---|---|
| draw calls / frame (all passes) | **≤ 400** |
| triangles / frame (all passes) | **≤ 1.2 M** |
| load to menu (fast connection) | **≤ 20 s** |
| frame rate | stable 60 fps on a mid-range GPU |

Low/Medium must be meaningfully cheaper (see *Quality presets*).

## Tools

* **`src/render/Perf.js`** (exposed as `window.__perf`, created in `Game.init`):
  * `await __perf.capture({ detail })` resolves with the next rendered frame's per-pass cost:
    `world`, `shadow`, `ao_transparency` (N8AO's transparent re-render), `viewmodel`, `pip_scope`, `vm_light_probe`,
    `post_*`. With `detail: true`, every draw is attributed to `pass | owner | object`
    (`Perf.summarize(frame.objects)`).
  * `__perf.census()` returns scene counts by owner (`level`, `ambience`, `effects+viewmodel`, `bots`): meshes, instances,
    draw items, triangles, in-view, shadow casters, lights, materials. Owners are tagged in `Game.init` after each phase.
  * `__perf.top(n)` returns the biggest geometries (tris x instances) and textures (texels).
  * `__perf.loadTimeline()` returns init phase marks (`renderer → physics → assets loaded → level built → ambience → navmesh →
    shaders compiled`) plus a per-resource fetch timeline (Resource Timing).
* **QA job** `tools/qa/suites/perf_profile.json` (script `perf_profile.script.js`, 320x180; counts don't depend on
  resolution). Views: courtyard, sun, warehouse, containers, office, scope ADS (SCAR + ACOG), and courtyard with
  `window.__perfLegacy = true` (old shadow-map behaviour, for A/B).

      node tools/qa/submit.mjs perf tools/qa/suites/perf_profile.json

* **`src/render/Lod.js`**: runtime LOD built on meshoptimizer's simplifier (`three/addons/libs/meshopt_simplifier`,
  WASM, ~100 ms for 100k tris; Game.init awaits `lodReady`):
  * `simplifiedGeometry(geo, maxTris, error)` returns an index-only simplification. It shares all vertex attributes
    (skinning, UV seams), so it drops into a SkinnedMesh unchanged. Cached per source.
  * `simplifyObject(root, maxTris)` applies a whole-object budget.
  * `rigidLodTemplate(src, maxTris, error, drop)` builds a cached third-person LOD of a rigid model: simplified, with
    parts merged per material.
  * `addMergedShadowProxy(root, maxTris)` creates **one** simplified shadow-only caster for a multi-part object
    (rigid, or skinned parts sharing bones). The visible meshes stop casting.
  * `DistanceLod` swaps geometry by `distance * tan(fov/2)` (zoom-aware) with hysteresis.
  * Shadow-only layer (`SHADOW_PROXY_LAYER = 3`): three tests shadow casters against the *viewing* camera's layers
    after the main render list is built. `installShadowProxyLayer(renderer)` enables the layer only for the duration
    of `shadowMap.render`.
* **`__perf.cpuProfile(frames, render)`** gives main-thread ms per frame per subsystem (bots AI, Character, HUD,
  viewmodel, physics, ambience, …) at a fixed 60 Hz step. QA job: `tools/qa/suites/perf_cpu.json`.
* **`tools/perf/compress_textures.py [--delete] [--max N]`** converts PBR JPGs to WebP (q88, normal maps q90).

## Findings (baseline, before this pass)

Measured by the QA runner (SwiftShader/llvmpipe), one frame at High: **~1600 draw calls / 3.5 M tris**, load 48–100 s.
See the *Results* table for per-view numbers.

1. **The shadow map was rendered 3–4x per frame.** `shadowMap.autoUpdate` re-renders every shadow map on *every*
   `renderer.render(scene)`: the world pass, N8AO's two transparency passes (`transparencyAware` auto-detected), and
   the PiP scope. Shadow pass cost: ~170 calls / 735k tris, each time.
2. **Bot guns were full first-person assets.** `ak47.glb` alone is **97k tris** across 11 meshes. Every bot drew it in
   the world pass *and* the shadow pass, with `frustumCulled = false`. With 10 bots that is ~2M tris.
3. **Bots: 11 skinned parts (later 7 on soldier_tac) per body.** Each part was its own shadow draw. Full detail at any
   distance.
4. **The viewmodel light probe** (added during this pass) rendered the *whole* scene into one 32 px cube face every
   frame: 150–310 calls / 0.75–1.08M tris, as much as the main world pass.
5. **Props**: one InstancedMesh per prop part with a bounding sphere around *all* instances, so it is never culled and
   always draws every instance at full detail in world and shadow passes (crate ~87k, cardboard ~77k tris per pass).
6. **Load**: 50.6 MB of level PBR textures as high-quality JPEG (1–2 MB each at 1K), a 5.7 MB single JS chunk, the
   3.1 MB / 85k-tri UH-60 loaded before the menu, and ambience loading duplicate .gltf copies of three props with JPGs.
7. Point lights: 12 in the main scene (4 level interior, 3 fire, 1 flare, 4 muzzle-flash pool). Every lit fragment
   loops all of them, even at intensity 0.

## Fixes

| # | change | where | effect |
|---|---|---|---|
| 1 | Shadow maps render **once per frame**: `autoUpdate=false` + `needsUpdate=true` before the composer. | `Renderer.render` | -2 to -3 shadow passes per frame (scope, AO transparency) |
| 2 | Sun shadow-map size per quality from the single `QUALITY_PRESETS` table (Low 512 / Medium 1024 / High 2048 / Ultra 4096), applied live from the menu; `Level` seeds the same value and `Game` re-applies settings once the sun exists. | `Renderer.applySettings`, `Level.setupEnvironment`, `Game.init` | High 4096² → 2048² (4× fewer shadow texels); adaptive step-down also honoured |
| 3 | Bot gun: cached third-person LOD (≤ 3k tris, error 0.6%), SpareMagazine dropped, parts merged per material, normal frustum culling, merged shadow proxy (≤ 600 tris). | `Character.attachWeapon` + `Lod.rigidLodTemplate` | AK: 97k → ~5k tris, 11 → ~4 draws, 1 shadow draw |
| 4 | Bot body: one merged, simplified skinned shadow proxy (≤ 2k tris) instead of 7–11 shadow draws. Tiny rigid parts (eyes) no longer cast. | `Character` ctor + `Lod.addMergedShadowProxy` | bots shadow: ~10 → 2 draws per bot |
| 5 | Bot body distance LOD: ~30% mesh beyond `d*tan(fov/2) > 24` (~20 m at hip FOV; zoom-aware). | `Character` + `Lod.DistanceLod` | bots in view: ~30k → ~9k tris each |
| 6 | Props → `BatchedMesh` per part: still one (multi-)draw, but per-instance frustum culling (main, scope, shadow cameras) and a per-instance ~30% LOD beyond `d*tan(fov/2) > 28`. | `Level.finalizeProps` | prop tris scale with what's visible |
| 7 | Light probe draws only static level geometry, sky and lights (layer 4), one face every 2nd frame (High) / 4th (Medium), far 30 m. | `ViewModel` (viewmodel owner) | ~1M → ~100k tris, amortised |
| 8 | PiP scope RT per quality (256/384/512/768). It only renders while ADS (already the case) and is skipped on QA sim-only frames. | `ViewModel` | |
| 9 | Muzzle-flash light pool: 2 on Low, 4 otherwise. | `Effects` | -2 point lights on Low |
| 10 | Level textures JPEG → WebP at the same resolution: **50.6 MB → 13.7 MB** (normal maps q90, mean angular error ~4.5°, equal to a q90 JPEG re-encode). | `public/assets/textures`, `Assets.materialSet`, `Materials` | download -37 MB |
| 11 | Vite: vendor split into `three`, `postfx` (postprocessing + n8ao), `rapier`, `nav` (recast), plus game code (~400 kB). Separately cacheable chunks that load in parallel. | `vite.config.js` (`codeSplitting.groups`) | |
| 12 | UH-60 lazy-loaded after the menu (primitive heli as fallback), heli casts no shadow, burnt car uses a merged shadow proxy, ambience reuses the level's prop GLBs (ambience owner). | `Ambience`, `Flyover`, `Fires` | -3.1 MB before menu |
| 13 | Level: GroundedSkybox 96 → 48 segments, props re-simplified (level owner). | `Level` | |
| 14 | Props: shadow-only LOD (~12%, 2% error) chosen in `onBeforeShadow`; main-camera LOD in `onBeforeRender`, both chained in front of BatchedMesh's own culling hooks. | `Level.finalizeProps` | prop shadow tris roughly /3 |
| 15 | Bot occlusion culling: 6 rays per bot against thick static boxes only (fences, glass and grates never occlude). Hidden after 2 blocked frames; the merged shadow proxy keeps casting. | `render/Occlusion.js`, `Game.update` | ~15 draws saved per hidden bot |
| 16 | Point-light pool: every logical PointLight moves to a non-rendered layer, and N physical lights (Low 3 / Med 4 / High 6 / Ultra 8) mirror the most relevant lit, in-frustum ones. Fixed count, so no recompiles; fade-out 0.12 s. | `render/LightPool.js`, `Game` | lit-fragment light loop 12+ → ≤ 6 |
| 17 | Sun shadow map primed at init (`Renderer.primeShadows`), and a quality change no longer disposes it. Fixes `GL_INVALID_OPERATION ... sampler type` (three r186's array shadow sampler falls back to a compare-less empty depth texture). | `Renderer`, `Game.init` | correctness |
| 18 | Dynamic resolution (coordinator's `_updateDynRes`) made vsync-aware and oscillation-free: step down on misses; after 3 s at refresh rate, probe +5%; a failed probe is undone, its scale becomes a ceiling, and the next probe waits 4 s → 8 → … → 60 s. | `Renderer._updateDynRes` | converges; recovers after load drops |
| 19 | First-boot quality from the GPU tier (`WEBGL_debug_renderer_info`): Apple Silicon and integrated (Intel/UHD/Iris, Radeon iGPU) → Medium + FSR Balanced, software/mobile → Low + FSR Performance, discrete → High + FSR Quality. Applies only until the player picks a quality / upscaling mode (`settings.qualityAuto`, `upscalingAuto`). | `Renderer.autoQuality`, `Menu` | |

## Results

(QA runner, High, warm page; `calls / tris` for the whole frame including shadow, AO, viewmodel, PiP, post.)

Per-pass capture (`perf_profile`, fresh page, warm frame first). The light-probe frames (every 2nd frame on High)
add about 35 calls / 105k tris on top of the numbers below.

| view | baseline (20:24, before) | after (job `1791484000041_perf_profile`) | shadow pass | PiP scope |
|---|---|---|---|---|
| courtyard | 788 / 3.11 M | **343 / 1.01 M** | 36 / 349k | – |
| looking at sun | 609 / 2.26 M | **363 / 0.89 M** | 35 / 346k | – |
| warehouse | 840 / 3.29 M | **249 / 1.06 M** | 34 / 343k | – |
| containers | 766 / 3.04 M | **252 / 0.92 M** | 35 / 346k | – |
| office | 604 / 2.28 M | **259 / 0.88 M** | 34 / 343k | – |
| scope ADS (SCAR, ACOG) | – | **356 / 1.37 M** (over on tris) | 35 / 346k | 101 / 346k |

Full-res 960x540 screenshot job `tools/qa/suites/perf_visual.json` (`1791484000040_perf_visual`), renderer.info after one
frame: courtyard 318 / 0.98 M, sun 358 / 0.87 M, warehouse 249 / 1.03 M, containers 332 / 0.98 M, office 256 / 0.85 M,
bot close-up 187 / 0.56 M, bot far 329 / 0.81 M, scope 258 / 1.01 M.

Shadow pass: ~170 calls / 735k tris x 3–4 renders per frame → **35 calls / ~345k tris x 1**.

Load (QA runner, contended llvmpipe, local server): 48–100 s → **13–23 s to menu**. Init marks for the last run:
assets 5.9 s → level built 10.0 s → ambience 10.4 s → navmesh 10.8 s → shaders 12.7 s. Network payload before
the menu: JS 6.5 MB (split into 5 chunks; rapier's base64 WASM is 4.2 MB of it), HDR 6.3 MB, GLB 36.6 MB (30 MB of it
FP rigs, see open items), WebP 23 MB, audio 1.2 MB.

CPU (`perf_cpu`, live TDM, 11 bots fighting, fixed 60 Hz, container CPU): **game.update 2.75 ms/frame**. Bots AI
1.1 ms, Character animation 0.8 ms, HUD 0.37 ms, viewmodel 0.30 ms, physics 0.28 ms, ambience 0.21 ms, player 0.12 ms,
occlusion 0.11 ms, nav 0.10 ms. Expect 2–3x on a mid laptop (~6–8 ms). Render submission (~340 draws plus 34 post
passes) is the other main-thread cost.

### Open items at the end of round 1 (status as of round 3)
* FP rigs (`models/fp`): 30 MB, `ak47` 130k tris, arm textures duplicated, no meshopt. **Done in round 2**: 15.7 MB
  for all ten, meshopt-compressed, AK decimated, arm maps shared, only the loadout's rigs load before the menu.
* Scope ADS over on tris (1.37 M). **Done in round 2**: 0.54 M (PiP every 2nd frame on Medium/Low, PVS, cached shadows).
* `models/weapons/ak47.glb` (97k tris) as the viewmodel fallback. **Moot**: every weapon has an FP rig now; the
  `models/weapons/` guns only load if a rig is missing from `models/fp/manifest.json`.
* QA warm pages: `FPCamera.fovCurrent` could carry a huge value between jobs (seen 2e33). perf jobs still use
  `fresh: true`.

## Quality presets (what each level costs)

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| pixel ratio cap (internal, with FSR) | 0.75 | 1 | 1.5 | 2 |
| auto upscaling (first boot) | FSR Performance | FSR Balanced | FSR Quality | (manual only) |
| sun shadow map | 512, 1-tap PCF | 1024 | 2048 | 4096 |
| N8AO | off | Low, half-res | Medium, half-res | High, full-res |
| bloom mip levels / god-ray samples | 3 / off | 5 / 32 | 7 / 48 | 7 / 48 |
| PiP scope RT (refresh) | 256 (every 2nd frame) | 384 (every 2nd frame) | 512 | 768 |
| viewmodel light probe / viewmodel sun shadow | off / off | 1 face per 4 frames / 512 | 1 face per 2 frames / 1024 | 1 face per 2 frames / 1024 |
| physical point lights (`LightPool`) | 2 | 4 | 6 | 8 |
| material unify pass | lite | full | full | full |
| ambience particles / rain | 0.4x / 500 | 0.65x / 2200 | 1x / 4000 | 1.25x / 6000 |

The table is `QUALITY_PRESETS` in `src/render/Renderer.js` (the source of truth).

## Rules for new content

* **Repeated props** go through `Level.prop()` (BatchedMesh, culled, LOD'd). Never add per-instance `Mesh`es.
* **Multi-part movers** (characters, vehicles, guns) get `addMergedShadowProxy(root, budget)`, i.e. one shadow draw.
* **Heavy GLBs**: ≤ 15k tris for a hero prop, ≤ 5k for scattered props, ≤ 3k for third-person guns. Use
  `npx gltf-transform weld` + `simplify --ratio R --error 0.002`, or the runtime `Lod.js` helpers.
* **Textures**: 1K for props and surfaces, 2K only where it matters (ground, hero weapon). WebP, not JPEG
  (`tools/perf/compress_textures.py`).
* **Anything that renders the main scene from another camera** (probes, mirrors, scopes) must use a layer subset,
  render at a reduced rate, and never update shadow maps (`autoUpdate` stays false; `Renderer.render` owns `needsUpdate`).
* **Point lights**: every one costs every lit fragment. Pool them, keep the count fixed (changing it recompiles
  programs), and scale the pool by quality.
* Non-critical assets (flyovers, distant spectacle) load **after** the menu shows.
* Check with `perf_profile` before and after.

## Round 2: bake, cache, amortise, occlude

### Baked / cached (shipped as assets, or cached client-side)
| what | how | tool / file | effect |
|---|---|---|---|
| Navmesh | Recast navmesh serialised (`exportNavMesh`) and imported at boot when the FNV hash of `level.navGeos` matches; otherwise built as before | `node tools/perf/bake_nav.mjs` → `public/assets/nav/level.{bin,json}`; `Navigation.loadBaked` | 280 ms build → ~90 ms import |
| PVS | 4 m cells x 3 storeys; 15 eye points per cell ray-test samples on every level zone + prop instance; only thick static boxes occlude; each cell is dilated with its 8 neighbours (conservative) | `node tools/perf/bake_pvs.mjs [--jobs 6 --prio]` (runs in-game through the QA runner, ~20 s per job) → `public/assets/pvs/level.json` (70 KB, 342 targets, 1079 unique rows); runtime `src/render/Pvs.js` | culls hidden zones and prop instances; disables itself on a level-hash mismatch |
| Static sun shadow | Static casters (consolidated level + props) are drawn into the quality-sized sun map (512–4096) **once**, and the depth is cached in a private RT. Each frame: three clears → a zero-draw "blitter" (first in traversal) `blitFramebuffer`s the cached depth back → dynamic casters draw on top. Re-bakes on resize or quality change. Same single map, so no shader changes | `src/render/ShadowCache.js` | shadow pass 35 calls / ~345k tris → ~33 calls / ~100k tris (only dynamic casters); pixel-identical (`perf_shadowcache.json` A/B) |
| Runtime LODs | meshopt results are persisted to IndexedDB, keyed by a content hash (positions + index + budget) and reused on later boots | `Lod.lodCacheLoad/lodCacheSave` | ~310–430 ms of simplification skipped from the 2nd boot on (verified: 86 entries stored) |
| Shaders | `compileAsync` (KHR_parallel_shader_compile) for both scenes during loading | `Game.init` | parallel compile; still all warmed before the menu |

### Amortised
* Bots (bots owner): perception/LOS ~8 Hz staggered, decisions 0.4–0.6 s, path requests only on target change or a 1.5 s repath. Animation rate-LOD by k=dist·tan(fov/2), off-screen and occluded. IK is skipped when off-screen or occluded.
* Bot occlusion: visible bots are re-tested every 2nd frame (alternating halves), hidden bots every frame, so a bot is never drawn late.
* Light pool: selection every 3rd frame, or immediately when a light turns on (muzzle flash). Values and positions are copied every frame.
* Prop LOD distances: recomputed every 3rd frame.
* HUD minimap: 15 Hz wall-clock (was every 2nd frame). DOM writes were already change-gated.
* Ambience (ambience owner): fires beyond 40 m or out of frustum tick every 3rd frame; DistantBattle smoke sim/sort every 2nd frame.
* Scope PiP: every 2nd frame on Medium/Low (always on the first ADS frame).
* FP rigs (FP art lead): only the loadout's primary and secondary load before the menu, the rest in the background. AK decimated 110k → 33k. Arms maps are shared. `MeshoptDecoder` is enabled in `Assets` for meshopt-compressed GLBs.

### Level zoning (for culling)
`Level.finalize` splits each material batch into zones: one per interior volume (warehouse, office, shed), the
exterior (`E`), and a global zone for pieces > 30 m. A first attempt with a 24 m grid produced 369 chunks and 1000+ draws.
Exterior splits cost more draws than they save, so the exterior is one zone.

### Bugs found and fixed this round
* **Two tiny GLB glasses with `KHR_materials_transmission`** (generator gauge, hanging-lamp glass) made three render
  every opaque object a second time into a transmission buffer **every frame**, which doubled world-pass draw calls. `Assets.model` now converts
  transmission to plain alpha glass.
* Dynamic resolution ran during the 1-fps headless page load, ratcheted down to 85%, and stayed there in QA shots
  ("chunky" viewmodel). It's off and reset to 100% under `navigator.webdriver` / `__qaFixedDt`.
* PVS/nav fallbacks log with `console.info` (no warnings). The baked files are shipped, so there are no 404s.

### Results (fresh page, High, warm frame first; calls / tris incl. shadow, AO, viewmodel, post)

| view | round 1 end (`…041`) | round 2 start (`…050`) | **now (`…064`)** |
|---|---|---|---|
| courtyard | 343 / 1.01 M | 217 / 0.76 M | **181 / 0.24 M** |
| sun | 363 / 0.89 M | 441 / 1.37 M | **368 / 0.70 M** |
| warehouse | 249 / 1.06 M | 247 / 1.01 M | **222 / 0.40 M** |
| containers | 252 / 0.92 M | 325 / 1.00 M | **244 / 0.37 M** |
| office | 259 / 0.88 M | 259 / 0.84 M | **213 / 0.38 M** |
| scope ADS | 356 / 1.37 M | 375 / 1.33 M | **314 / 0.54 M** |

Full-res 960x540 screenshot run (`…066_perf_visual`): courtyard 280 / 0.45 M, sun 230 / 0.35 M, warehouse 214 / 0.42 M,
containers 216 / 0.45 M, office 211 / 0.37 M, bot close 179 / 0.29 M, bot far 205 / 0.34 M, scope 221 / 0.44 M.

Shadow pass: 35 / ~345k → **~33 / ~100k** (static depth cached; only dynamic casters drawn).

PVS popping check (`perf_pvs_check.json`): 23 positions strafing past the warehouse door, along the office front and
across the warehouse interior, each rendered with the PVS off and on. Pixel diffs show only HUD/killfeed/viewmodel
sway; no geometry differs.

CPU (`perf_cpu`, live TDM, 60 Hz step): game.update **2.86 ms/frame**. physics 0.39, viewmodel 0.29, ambience 0.25,
occlusion 0.19, player 0.14, HUD 0.10 (was 0.37), nav 0.08; bots ≈1.3 ms for 11.

Load (shared llvmpipe runner, fresh page, contended): 18.8–28.6 s to menu (**init done in 9.2 s** in the cleanest
run: assets 3.9 s, level 4.9 s, ambience 5.3 s, navmesh 5.5 s (baked), shaders 9.2 s).

### Not done this round (and why)
* **Baked AO / lightmaps / irradiance grid:** this needs a lightmap-UV + raytrace bake pipeline for the procedural
  level, so it's a project of its own. N8AO already runs half-res on High. The viewmodel light probe now renders only static
  level geometry (layer 4), one cube face every 2nd frame (~35 calls / 100k tris on those frames). It's the obvious
  consumer of a baked irradiance grid later.
* **Separate tight dynamic cascade:** with the static map cached and blitted, dynamic casters cost ~33 calls /
  100k tris. A second cascade would add a second shadow sampler to every lit material variant for little gain.
* **GPU occlusion queries:** the PVS plus the bot ray-occlusion covers the static map. Queries add a frame of latency
  (popping) for small extra gains.

### QA confirmation (QA lead, job `1791516320967_qa_e_keyart`, 960x540 full quality, fresh load)
sun 278/387k · courtyardN 257/404k · dock 203/375k · warehouse 206/414k · warehouse_rev 214/493k · catwalk 259/432k ·
office1 201/372k · office2 222/417k · containers 287/476k · ruins 202/359k · ruins_wall 219/382k · perimeter 163/239k ·
tower 187/306k · lane 261/402k. All 14 views are under 400 calls / 1.2 M tris. Fresh load 18.6 s, zero console errors or warnings,
dynamic res 100%, no visual regressions.

## Round 3: resolution scaling, adaptive quality, measurement

| what | where | notes |
|---|---|---|
| **FSR 1 upscaling** (EASU + RCAS, FP32 GLSL port of AMD `ffx_fsr1.h`, MIT). Modes Quality 0.77 / Balanced 0.67 / Performance 0.5 / Dynamic of the output size. The world and post chain run at the internal size; EASU upscales after SMAA, RCAS sharpens (Settings → Sharpness). | `src/render/Fsr.js`, `Renderer` (`UPSCALING`) | Skipped entirely when internal == output |
| **CAS sharpening** with upscaling off (same Sharpness slider; a little stronger while dynamic resolution has dropped). | `Renderer` | |
| **Dynamic resolution**: either the *Dynamic* upscaling mode or the *Dynamic resolution* option on top of a fixed mode. Floors: 50% of the output with FSR (33% on Retina-class outputs), 55% without. Off under QA / webdriver. | `Renderer._updateDynRes` | see fix #18 for the control loop |
| **Adaptive quality**: while `qualityAuto` and `adaptiveQuality` are on, < 30 fps over the first ~8 s of live play (after 2 s grace) or any later 10 s window steps one tier down (`ADAPTIVE_STEPS`: AO → god rays → shadow map → probe → bloom → render scale) with a toast. Never steps back up; the level persists; a manual quality pick resets it. Off in QA and during the benchmark. | `src/render/Adaptive.js` | |
| **Graphics benchmark** (Settings → Video): 5-view tour per step, one feature changed per step (`BENCH_STEPS`), frame ms mean/p95, main-thread ms, GPU ms per pass, draws, program count; *Copy results*. Console: `await __bench.run(__game, { steps: [0, 3] })`. | `src/render/Benchmark.js` | QA smoke: `tools/qa/suites/bench_smoke.json` |
| **GPU timers** per pass (`EXT_disjoint_timer_query_webgl2`, non-blocking, off by default). | `src/render/GpuTimer.js` | used by the benchmark |
| **Upload ring** (opt-in, off by default): ring-buffers bone / BatchedMesh indirect data textures so Apple / ANGLE-Metal never rewrites a texture the GPU is still reading. | `src/render/UploadRing.js` | A/B step in the benchmark |
| **Physics step-skip**: `world.step()` is skipped while no dynamic bodies exist (the player is a KCC; all queries read collider poses directly); one step still runs after colliders change. | `src/core/Physics.js` | ~0.3–0.7 ms/frame saved |

## Round 4: frame pacing and shadow tiers

* **Main-loop gate** (`src/main.js`): the exact `now - last >= 1000 / 60` comparison dropped real 60 Hz frames when rAF timestamps arrived 0.1–0.3 ms under budget. Replaced with a deadline accumulator (`nextFrame`, 0.5 ms vsync-jitter tolerance, immediate first frame). Controlled 300-rAF A/B on identical timestamps: old gate **241/300**, new **300/300** (+24.5% accepted). The live loop now runs one game/render step per accepted rAF.
* **Sun shadow tiers** (`Level.setupEnvironment`, `Game.init`, `Renderer.applySettings`): `Level` hard-coded `[1024, 2048, 4096, 4096]` while `QUALITY_PRESETS` said `[512, 1024, 2048, 4096]`, and `Renderer.applySettings()` ran before the level's sun existed, so persisted adaptive step-downs were ignored. `Level` now reads `QUALITY_PRESETS[q].shadow`; `Game.init` re-applies settings after `setupEnvironment`. Measured live: Low 512², Medium 1024², High 2048², Ultra 4096²; High + adaptive level 4 → 1024² 1-tap PCF; the static-shadow cache matches the map (2048² at High).
* **Allocation fixes**: WebGL context `powerPreference: 'high-performance'`; no per-frame `Vector3` in `Renderer._updateSun`; grenades share module-level geometry/material (6 throws → 1 geometry, 1 material, 0 new geometries).
* **Verification**: production build; live TDM at High and Low; warehouse catwalk climb 3.87 m; 300/300 game steps; zero console errors; High catwalk/containers screenshot clean. Full audit and caveats: `docs/GRAPHICS_AUDIT.md`.

## Round 5: lag investigation (21 November 2026)

The frame loop was profiled on an **AMD Radeon (TM) Graphics iGPU** (ANGLE D3D11), 960x600, live TDM. Method:
`gl.finish()` after each `Renderer.render()` so every sample is a true GPU cost, not a vsync-quantised wall-clock
number; real FPS measured separately over 5 s of rAF.

### Where the frame time actually went

| Configuration | GPU ms/frame | Calls |
|---|---|---|
| High + FSR Quality (baseline) | 27.7 | 187 |
| − god rays | 27.0 | 183 |
| − bloom | 24.4 | 169 |
| **− N8AO ambient occlusion** | **15.3** | 135 |
| − SMAA | 15.1 | 132 |
| − FSR | 16.6 | 130 |
| − shadows | 12.4 | 119 |
| − viewmodel pass | 8.7 | 106 |
| − world pass (post only) | 0.1 | 2 |

CPU cost was **not** the bottleneck: per-frame attribution over 30 frames was `player.update` 0.45 ms,
`physics.step` 0.05 ms, `nav.update` 0.22 ms, `multiplayer.update` 0.01 ms, `hud.update` 1.21 ms,
`viewmodel.update` 5.78 ms, and `renderer.render` 153.84 ms (includes the GPU flush).

### Fixes

| # | finding | fix | measured |
|---|---|---|---|
| 1 | **AMD iGPUs were detected as discrete GPUs.** The tier regex was `/intel\|uhd graphics\|iris\|radeon\(tm\) graphics\|…/i`, but AMD reports the APU as `AMD Radeon (TM) Graphics` — **with a space** before `(TM)`. Only the no-space spelling matched, so every Radeon APU was classified tier 2 and given **High + FSR Quality**, a preset it cannot sustain. `PERF.md` already specified "Radeon iGPU → Medium + FSR Balanced"; the implementation did not deliver it. | `Renderer.autoQuality`: explicit AMD iGPU pattern (`radeon\s*\(tm\)\s*graphics`, `radeon graphics`, `vega \d+ graphics`) and Intel Arc excluded from the integrated branch (it is discrete). 16-case table test: all pass. | tier 2 → **tier 1**; quality High → **Medium**, upscaling quality → **balanced**, bots 4 → 3 |
| 2 | **N8AO was the single most expensive pass** — 10.9 ms of a 23.6 ms frame (46%). Lowering AO *quality* (Medium→Low: 23.6→23.2 ms) or AO *resolution* (half→full: 23.2→24.8 ms) barely moved the needle; only removing the pass did (23.6→12.7 ms). | `Renderer.computeFeatures`: integrated GPUs on auto quality get `ao: null` (plus `probe: 0`, `vmShadow: 0`), keeping the rest of the look (1024 shadow, god rays, bloom, lens, 4 lights). | High 25.5 ms / 25.8 fps → **iGPU default 13.7 ms / 58 fps**; AO off + probe off = 10.9 ms / 59.5 fps |
| 3 | **Viewmodel light probe rendered one cube face every 2 frames at High** (a full scene render of the static level each time). | Disabled with the AO pass on integrated GPUs (Medium already used every 4th frame). | probe ~1.7 ms/frame on the iGPU |
| 4 | **Multiplayer state was sent at 20 Hz with no timestamp and no interpolation buffer.** Remote players were drawn by chasing the newest packet through `lerp(target, dt*12)` — frame-rate dependent, ~100 ms behind the newest packet, and a single dropped packet made a remote player teleport. | Client sends at **30 Hz**; the server stamps every packet (`ts`); the client keeps a 24-entry snapshot history and renders each remote player at **server-clock − 110 ms**, interpolating position and shortest-arc yaw between the two straddling snapshots. The `lerp` chase was removed (interpolation now does that job). The one-way delay is estimated with a **running minimum** (jitter only ever adds time), packets older than 1 s are ignored (the sender went quiet, so the delay is not a network measurement) and the estimate is clamped — a stale packet or a badly skewed server clock can no longer push the render point seconds into the past. | `tools/qa/interp_test.mjs`: **10/10 pass** — steady motion, arrival jitter, dropped packet, yaw wraparound, single-snapshot fallback, delay offset, stale-packet regression, skewed-clock regression |
| 5 | **The multiplayer relay crashed on the first client connection.** `server/multiplayer.js` called `send()`, `broadcast()`, `broadcastOnline()` and `joinRoom()`, and read `rooms` / `parties` / `onlineNames` — none of them were defined anywhere in the file. The server started, listened on the port, then died with `ReferenceError: send is not defined` on the first WebSocket upgrade, taking the whole relay process with it. | Implemented the missing relay layer: `send` / `broadcast` / `broadcastOnline` / `joinRoom` plus the `rooms`, `parties` and `onlineNames` state. `joinRoom` balances the two teams, caps a room at 8, and the `joined` roster lists only the *other* members (the client builds an avatar per roster entry and already has its own). | `tools/qa/relay_protocol_test.mjs`: **13/13 pass** — welcome, identify → online-list, room join, same-room match, roster contents, team balance, peer-joined, timestamped state broadcast, state integrity, peer-left on disconnect, and the relay still alive afterwards |

### Before / after on this machine

| | before | after |
|---|---|---|
| GPU tier detected | 2 (discrete) | **1 (integrated)** |
| Auto quality / upscaling | High / FSR Quality | **Medium / FSR Balanced** |
| AO | on (Medium quality) | **off** |
| Viewmodel probe | every 2nd frame | **off** |
| Live sun shadow map | 2048² | **1024²** |
| GPU ms/frame | 25.5 | **12.9** |
| FPS (live TDM, 960x600) | 25.8 | **58.9** |
| Draw calls / triangles | 197 / 296k | **151 / 282k** |

Verification: production build; `Renderer.autoQuality()` run for real with the webdriver guard satisfied
(`tier 1`, `integrated: true`, `quality 1`, `upscaling balanced`, `ao null`, `probe 0`, `shadow 1024`);
live TDM with zero console errors.

### Files changed in Round 5

| file | change |
|---|---|
| `src/render/Renderer.js` | AMD iGPU / Intel Arc detection in `autoQuality`; integrated-GPU AO + probe override in `computeFeatures` |
| `src/game/Multiplayer.js` | 30 Hz state send; server-timestamped snapshot history; `_sampleRemote` interpolation; removed the `lerp` chase |
| `server/multiplayer.js` | implemented the missing relay layer (`send` / `broadcast` / `broadcastOnline` / `joinRoom` + `rooms` / `parties` / `onlineNames`); stamped state packets with `ts` |
| `tools/qa/interp_test.mjs` | new — 10 interpolation unit tests |
| `tools/qa/relay_protocol_test.mjs` | new — 13 relay protocol tests |

## Round 6: loading-screen stall (24 November 2026)

The loader *looked* stuck because almost none of its time was spent loading assets. Instrumentation
(`tools/qa/load_stall_probe.mjs`, `load_gl_probe.mjs`, `load_poll_probe.mjs`, `load_programs_probe.mjs`) found
**32.7 s blocked inside `gl.getProgramParameter(ACTIVE_UNIFORMS)` across 95 programs**. `compileAsync()` returns
early on this ANGLE/D3D11 driver (the `KHR_parallel_shader_compile` completion query is always immediately
"ready"), so the whole compile cost landed on the **first drawn frame after the loader was removed** — a frozen
screen, not a slow download. Asset transfer was never the bottleneck (82 MB from the local preview server ≈ 4 s).

### Fixes

| # | finding | fix |
|---|---|---|
| 1 | Shader programs compiled lazily on the first post-loader frame, freezing the menu. | New `Game.warmShaders(onProgress, budgetMs)` draws the real composer in chunks **behind the loader**, after `menu.open()` positions the camera. Progress is split 96% init / 4% warm-up. |
| 2 | The loader was removed before the menu / multiplayer / touch controls existed, then 900 ms of hard-coded delays covered the gap. | Build `Menu`, `Multiplayer` and `TouchControls` before dismissal; replace the delays with one 0.4 s cross-fade. |
| 3 | Redundant startup work: a second `prepareAuth()` await and a duplicate `gunModels.loadRest()`. | Removed both; rig streaming is already triggered by `startMatch`. |
| 4 | Three.js shader error checking cost CPU in production. | `Renderer` sets `r.debug.checkShaderErrors = import.meta.env.DEV || window.__qaShaderChecks === true`. |

### Before / after on this machine (cold / warm persistent profile)

| | before | after |
|---|---|---|
| Loader visible | 68.5 s cold / 46.0 s warm | **43.3 s cold / 13.7 s warm** |
| Menu interactive | 67.7 s cold | **22.8 s cold / 9.8 s warm** |
| Longest frozen frame | 28.0 s | **0.96 s** |
| Shader programs | 108 | **82** |

Verification: production build; `tools/qa/load_verify.mjs` reports `CONSOLE_ERRORS []`, `LOADER_GONE true`,
`MENU_APPEARED true`; `tools/qa/load_final_measure.mjs` produces the cold/warm numbers above.

### Loader crash fixed the same round

`startTipRotation()` in `src/main.js` referenced a bare `TIPS` identifier that did not exist, so its 3 s
`setInterval` threw `ReferenceError: TIPS is not defined` from module scope every 3 s. Tips are now defined
once (`LOADER.tips`), the local `tips` const is the only consumer, the initial text is guarded, and
`startTipRotation()` returns early when the list is missing/empty — so a bad or absent tips list can never
break the loader again. Verified on the production bundle: zero console errors, loader dismissed, menu shown.

### Files changed in Round 6

| file | change |
|---|---|
| `src/main.js` | build menu/multiplayer/touch before dismissal; 0.4 s cross-fade; 96/4 progress split; guarded tip rotation |
| `src/game/Game.js` | `warmShaders()`; removed duplicate `prepareAuth()` await and `gunModels.loadRest()` |
| `src/render/Renderer.js` | `debug.checkShaderErrors` gate |
| `tools/qa/load_*.mjs` | new — stall/GL/poll/program probes plus cold/warm A/B and loader verification |

## Round 7: post-match blank screen and console sweep (30 November 2026)

### Symptom

After the final kill the HUD hid, the match paused, and the screen showed only the frozen world. The end-of-match
summary existed in the DOM (`.match-end-overlay` with score and a `RETURN TO LOBBY` button), but **no CSS rule for
that overlay existed anywhere in the project**. Being an unstyled block appended to `<body>`, it laid out below the
fixed `canvas#game`; the summary was invisible and the button could not be clicked because the canvas intercepted
pointer events. Returning to the lobby was also wrong: `renderPage()` hid the map and showed the 3D lobby at the
origin, but the FPS camera was still parked at the last match coordinate, so the lobby was empty as well.

### Fixes

| # | finding | fix |
|---|---|---|
| 1 | `.match-end-overlay` / `.match-end-card` / `.match-end-btn` had no styles at all. | Added the full post-match summary style: fixed full-screen backdrop (`z-index: 120`, `pointer-events: auto`), clipped gold-edged card, stat boxes, gold primary button and a stacked mobile layout. |
| 2 | The card could outlive its match if a new one started quickly. | `Menu.showEnd()` removes any stale `.match-end-overlay` before appending. |
| 3 | Leaving a match (end card or pause → leave) kept the camera at the map position while the level was hidden. | New `Game.enterLobbyView()` spawns the player at the lobby pose, resets eye height/spring offsets, hides the viewmodel and the finished match's bot models; called from `Menu.renderPage()` whenever the home lobby is shown. |

### Verification (production bundle, 1280×800)

| check | before | after |
|---|---|---|
| End summary visible | no (DOM present, painted under the canvas) | yes — card centred, dimmed world behind |
| `elementFromPoint` on the button | `canvas#game` | `match-end-btn primary` |
| Return to lobby camera | last match coords (`-53.2, 1.67, 12.23`) | lobby pose (`0, 1.65, 0`) |
| Return to lobby view | empty (level hidden, lobby off-camera) | squad lobby + operator |
| Console errors across all menu pages, TDM / Strike Squad / FFA, pause/leave, post-match | — | **0** |
| Failed requests / HTTP ≥ 400 | — | **0** |

Evidence: `tools/qa/shots/postmatch/3-end-card.png` (summary), `4-after-lobby.png` (lobby), and
`tools/qa/shots/sweep/` (`sweep.json` records `errorCount: 0`, `failed: []`, `badResponses: []`). The earlier
`models/fp/*.glb` failures in `tools/qa/shots/final/final-verification.json` were a preview-server outage during
that run, not missing files: all rigs exist under `public/assets/models/fp/` and a clean sweep requests them with
no failures. The only remaining console noise is vendor-level and not an app exception: one three.js
`GL_INVALID_OPERATION` shadow-sampler warning and an occasional Firebase cross-tab `DB_TIMEOUT` warning.

### Files changed in Round 7

| file | change |
|---|---|
| `src/ui/hud.css` | post-match overlay/card/stats/button styles + responsive layout |
| `src/ui/Menu.js` | remove stale end cards; call `enterLobbyView()` when the home lobby is shown |
| `src/game/Game.js` | `enterLobbyView()` — lobby camera/player reset, hide viewmodel and old bot models |
| `tools/qa/postmatch_probe.mjs` | new — reproduces match end and inspects DOM/camera state |
| `tools/qa/error_audit.mjs` | new — clean-load console/network audit |
| `tools/qa/error_sweep.mjs` | new — every menu page, all modes, pause/leave, post-match card and lobby |


---

## Round 8 - where the lag actually was (measured, Dec 2026)

Hardware under test: AMD Radeon (TM) integrated GPU (0x15E7) via ANGLE/D3D11, 1280x800, real-player
auto quality (Medium + FSR balanced). New probes: `tools/qa/perf_probe.mjs` (stage FPS + CPU
profiles via CDP), `match_decay_probe.mjs` (12 s samples over 2 minutes, no input),
`geo_growth_probe.mjs` (diffs scene geometry ownership across 100 s of combat),
`quality_switch_probe.mjs` (settings-change path), `loot_probe.mjs` (crate lifecycle regression).

| stage | before | after |
|---|---|---|
| Lobby | 60 fps locked, p99 17.2 ms | unchanged |
| Match start | 9.1 s main-thread freeze | **0.57 s** (shader warm-up, Game.js) |
| Boot shader warm-up | - | 10.2 s behind the loading screen with moving progress |
| 2-minute match, no input | 58 -> 43 fps, +67 GPU geometries, +43 textures, +30 meshes | fps stable 48-59, geometry growth bounded (see below) |
| 100 s combat, new geometries | +114 (96 from crates) | **+22** (bounded first-load weapon LODs) |
| Quality switch mid-match | ~1.7-27 s `getProgramParameter` block, then leaked textures/geometries per switch | not addressed here - documented in BUG_AUDIT #33 |

Root cause of the long-match decay: `LootDrops.drop()` built every supply crate from 8 fresh
geometries plus a permanent rigid body, and only the player's loot action removed one. Bots kill
each other constantly and never loot, so a match accreted hundreds of crates (draw calls, shadow
casters, colliders). Fix: shared crate geometry set, 16-crate cap, 90 s lifetime with shrink-out
(`src/game/LootDrops.js`, regression-proofed by `loot_probe.mjs`, 6/6).

Not the cause (checked and cleared): JS heap (flat ~230 MB), program count (flat 148), decals /
tracers / particles (instanced pools with caps), minimap (15 Hz), physics broadphase growth.
