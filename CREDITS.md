# Atomic Frontline — asset credits

## Ashfall City

<<<<<<< HEAD
- **Rubble PBR texture** — Amal Kumar / Poly Haven, CC0. Downloaded at 1K (diffuse 781,237 B; OpenGL normal 1,124,135 B; packed AO/roughness/metal 801,973 B) and converted to WebP runtime textures (861,466 B total). Asset page: https://polyhaven.com/a/rubble. Source copies: `assets/maps/raw/`; optimized runtime copies: `public/assets/maps/ashfall/`.
=======
- **Rubble PBR texture** — Amal Kumar / Poly Haven, CC0. Downloaded at 1K (diffuse 781,237 B; OpenGL normal 1,124,135 B; packed AO/roughness/metal 801,973 B). Asset page: https://polyhaven.com/a/rubble. Source copies: `assets/maps/raw/`; runtime copies: `public/assets/maps/ashfall/`.
>>>>>>> 401b1dd (Update Atomic Frontline)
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
