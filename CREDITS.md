# Atomic Frontline — asset credits

## Ashfall City & Expanded Battle Royale Island (2.4 km)

- **Rubble PBR texture** — Amal Kumar / Poly Haven, CC0. Downloaded at 1K (diffuse 781,237 B; OpenGL normal 1,124,135 B; packed AO/roughness/metal 801,973 B) and converted to WebP runtime textures (861,466 B total). Asset page: https://polyhaven.com/a/rubble. Source copies: `assets/maps/raw/`; optimized runtime copies: `public/assets/maps/ashfall/`.
- **Multi-biome & architectural PBR materials (10 CC0 sets)** — Poly Haven, CC0. Fetched via `https://api.polyhaven.com/files/{id}` at 1K and converted to WebP (`Color.webp`, `NormalGL.webp`, `Roughness.webp`) under `public/assets/textures/`:
  - `aerial_grass_rock` (`GrassRock`) — meadow/grassland terrain
  - `forest_floor` (`ForestFloor`) — pine forest ground
  - `coast_sand_01` (`CoastSand`) — beach & shoreline sand
  - `cliff_side` (`CliffRock`) — mountain cliff granite
  - `snow_02` (`AlpineSnow`) — alpine mountain peaks
  - `clay_roof_tiles_02` (`ClayRoof`) — village & coastal villa roofs
  - `box_profile_metal_sheet` (`MetalSheet`) — hangars, warehouses & refinery siding
  - `blue_metal_plate` (`SteelPlate`) — bunkers, ship hulls & helipads
  - `cobblestone_02` (`CobbleStone`) — fortress masonry, plazas & dam retaining walls
  - `dark_wooden_planks` (`LumberWood`) — lumber mill, boardwalks, docks & watchtowers
- **Urban and military props** — Poly Haven CC0 assets already present in `public/assets/models/props/` and reused as instanced geometry. This map adds no paid or newly licensed model package.
- **Map geometry and POI layout** — original Atomic Frontline level geometry assembled from the existing Three.js/Rapier map system.

## Asset sourcing review (all $0)

| Candidate | License and available details | Decision |
| --- | --- | --- |
| [Poly Haven — Rubble](https://polyhaven.com/a/rubble) | CC0; 1K/2K/4K/8K/16K; tileable 2 m surface; 1K PBR image set totals about 2.7 MB. | Selected. Realistic scan-based rubble texture at a small download size; applied to ground and debris patches. |
| [Poly Haven — Concrete Road Barrier](https://polyhaven.com/a/concrete_road_barrier) | CC0; glTF and other formats; 81K triangles; 1.5 m wide; page lists a 75.83 MB 4K package. | Existing project copy reused and instanced; no duplicate download. |
| [Poly Haven — Abandoned Construction HDRI](https://polyhaven.com/a/abandoned_construction) | CC0; 1K–16K HDR/EXR; creator page lists a 25.31 MB 16K HDR download. | Not added to Ashfall: it is an indoor warehouse panorama rather than a city map and would replace the shared outdoor lighting if used globally. Existing Poly Haven sunset HDRI remains shared. |
| [3dmodelscc0 — City Environment Pack](https://3dmodelscc0.itch.io/city-environment-pack) | $0 “name your price”; CC0; 11 props; 130 MB RAR; publisher warns these earlier models may be lower quality. | Rejected for this build: disproportionate download for props already covered by the project’s sourced library. |
| [3dmodelscc0 — City Environment Pack #2](https://3dmodelscc0.itch.io/free-cc0-city-environment-pack-2) | $0 “name your price”; CC0; 9 props; 37 MB ZIP. | Not added: smaller than pack #1 but unnecessary for the first playable map pass. |

## General asset policy

Only no-cost, explicitly usable assets were considered. No ripped game files, paid packages, or subscription assets are included. Poly Haven states that its assets are CC0 and can be downloaded without an account or paywall: https://polyhaven.com/license

## AAA World & Physics Engineering References (Phase 2 Audit, $0)

| Repository / Dependency | License | Integration Status |
| --- | --- | --- |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) (`three ^0.186.1`) | MIT | Existing runtime 3D renderer, WebGL2 shaders, instancing, LOD, and post-processing. |
| [dimforge/rapier](https://github.com/dimforge/rapier) (`@dimforge/rapier3d-compat ^0.21.0`) | Apache-2.0 | Existing WASM physics engine; extended with Ashfall 160x160 terrain heightfield collider and 4-wheel raycast vehicle queries. |
| [donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | MIT | Existing pipeline optimization dependency; retained untouched. |
| [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | Available via `three/examples/jsm/libs/meshopt_decoder.module.js`; retained without duplicating binaries. |
| [IceCreamYou/THREE.Terrain](https://github.com/IceCreamYou/THREE.Terrain) (`three.terrain.js ^3.1.1`) | MIT | Installed via npm and executed at runtime in `src/world/TerrainGen.js` (`TerrainNS.PerlinLayers`, `TerrainNS.Smooth`, `createSeededRandom`) for Ashfall terrain synthesis. |
| [webgl-games/flight-sim](https://github.com/webgl-games/flight-sim) | MIT | Evaluated reference (`FlightSimulator.tsx`, app-only Next.js project — not cloned as a duplicate app) for fixed-timestep 6-DOF quaternion aerodynamics in `src/game/FlightPhysics.js`. |
| **Procedural PBR & GLSL Systems** | Original / $0 | Procedural riveted aluminum aircraft (`src/game/AircraftModel.js`), chunked 3-LOD terrain (`src/world/TerrainGen.js`), connected roads & bridges (`src/world/RoadNetwork.js`), instanced foliage (`src/world/Vegetation.js`), dynamic sky/FBM clouds (`src/world/SkySystem.js`), animated ocean/river shader (`src/world/WaterSystem.js`), and 4x4 suspension (`src/game/VehiclePhysics.js`). |

