# Ashfall City source files

## Rubble PBR texture (1K)

- Asset: Rubble, by Amal Kumar
- Publisher: Poly Haven
- License: CC0 / public domain
- Asset page: https://polyhaven.com/a/rubble
- Download endpoint: https://api.polyhaven.com/files/rubble
- Downloaded source maps: `rubble_diff_1k.jpg`, `rubble_nor_gl_1k.jpg`, `rubble_arm_1k.jpg`
- Source map sizes: 781,237 + 1,124,135 + 801,973 bytes (2,707,345 bytes total)
- The project uses the 1K diffuse map as color, the OpenGL normal map, and the packed AO/roughness/metal map. Optimized runtime copies are WebP files in `public/assets/maps/ashfall/` (861,466 bytes total, down from 2,707,345 source bytes).

Poly Haven states that its assets are CC0 and available without an account or paywall: https://polyhaven.com/license
