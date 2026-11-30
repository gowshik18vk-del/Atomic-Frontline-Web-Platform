# Atomic Frontline: Last Protocol

## Branch and preservation rules

- Development branch: `ATOMIC-FRONTLINE-LAST-PROTOCOL`.
- Base: the repository's current `main` snapshot.
- Keep `main` and the original Atomic Frontline experience unchanged.
- Build Last Protocol as a separate entry point and isolated game layer. Reuse stable engine modules; do not fold the sequel into the original `Game.js` or the original `Level.js` map builder.

## Product direction

**Working title:** Atomic Frontline: Last Protocol  
**World:** Sunken Meridian, a fictional coastal archipelago reshaped by a long-running energy-system collapse.  
**Format:** First-person, browser-based survival-royale exploration. Online play is a later optional layer; the first milestone must be playable offline.

The sequel must have a recognisably different world silhouette, architecture, palette, lighting, landmarks, menu, and soundscape. Do not reuse Dockyard, Airdrop Warzone, or Ashfall City layouts.

### World regions

1. **Tidal Reach** — wide beaches, tidal flats, sea walls, salt-stained service buildings.
2. **Verdant Basin** — dense coastal forest, ravines, streams, footbridges, and natural clearings.
3. **Helio Grid** — solar fields, wind turbines, maintenance roads, and a power-control station.
4. **Meridian Observatory** — a large hilltop research complex with a distinctive ring structure.
5. **Old Quay** — a compact fishing settlement, breakwater, ferry terminal, and flooded lower streets.
6. **Cloudline Station** — a high ridge weather station with exposed paths and dramatic long-distance views.

Use original level geometry and appropriately licensed assets. New assets must be optimised, credited, and passed through one coherent material and lighting treatment.

## First playable loop

The initial vertical slice should focus on traversal and survival rather than combat systems:

- First-person movement, looking, jumping, sprinting, crouching, and vaulting.
- Explore the island and locate three signal modules.
- A readable storm boundary that gradually reduces the safe exploration area.
- Reach the extraction beacon with the required modules before the storm timer ends.
- Clear solo/offline flow, restart, pause, and settings.
- No network dependency for the first playable milestone.

## Reuse map

| Existing module | Plan |
|---|---|
| `src/render/Renderer.js` | Reuse post-processing, adaptive quality, dynamic resolution, and resize handling. |
| `src/render/Perf.js` and render helpers | Reuse performance measurement and applicable LOD/culling utilities. |
| `src/core/Physics.js` | Reuse Rapier world, collision helpers, and player controller support. |
| `src/core/Input.js` | Reuse keyboard, mouse, and pointer-lock input. |
| `src/game/Player.js` | Reuse only first-person locomotion where it can be cleanly decoupled from the original match systems. |
| `src/game/FPCamera.js` | Reuse first-person camera motion and FOV handling where appropriate. |
| `src/core/Assets.js` | Reuse GLTF, texture, and HDR asset loading. |
| `src/world/Materials.js` | Reuse the material pipeline selectively; Last Protocol gets its own world palette and material definitions. |

## Isolation plan

Create a sequel-specific entry point and modules under `src/last-protocol/`. Keep the original `src/main.js`, original game modules, Firebase configuration, and multiplayer relay intact unless a later change is demonstrably required for shared engine compatibility.

The branch's root page may become the Last Protocol launch page for its preview deployment. Preserve the original launch page as `atomic-frontline-original.html` before changing the root page.

Suggested sequel modules:

- `src/last-protocol/main.js` — boot and error handling.
- `src/last-protocol/LastProtocolGame.js` — lifecycle, update loop, input, and offline session.
- `src/last-protocol/World.js` — independent Sunken Meridian world construction.
- `src/last-protocol/SurvivalSession.js` — objective, storm boundary, timer, and extraction state.
- `src/last-protocol/ui.css` — sequel-only UI styling.

## Performance and verification

Treat the existing performance documentation as a baseline, not a promise of identical frame rates on every device.

- Preserve adaptive quality, dynamic resolution, asset caching, and the existing render pipeline.
- Stream nonessential scenery after the title screen; do not block first interaction on distant set dressing.
- Use instancing for repeated foliage and props, coarse collision for scenery, and distance-based detail.
- Avoid per-frame object allocations in the update loop.
- Verify low, medium, and high presets on integrated graphics as well as a discrete GPU.
- Run a production build and browser smoke test after each vertical-slice milestone.
- Keep the original game build and smoke tests passing on this branch.

## Milestones

1. **Foundation:** isolated sequel entry point, branded title/loading UI, settings, shared renderer/input/physics boot.
2. **World slice:** one original playable region with terrain, 3–4 landmarks, walkable paths, collision, and atmosphere.
3. **Survival loop:** signal-module collection, storm boundary, extraction, restart, and clear offline UX.
4. **Polish:** audio ambience, lighting/material cohesion, LOD, culling, loading improvements, and performance QA.
5. **Optional online layer:** evaluate only after the offline game is stable; keep the relay and online state out of the critical boot path.

## Acceptance principle

Last Protocol should feel like a different game from the first launch, while retaining the original project's tested technical foundations. A renamed Dockyard or a texture swap is not an acceptable sequel.
