import * as THREE from 'three';
import { TerrainNS, createSeededRandom } from 'three.terrain.js';
import { clamp } from '../core/MathUtil.js';
import { queryRiver, queryRoad, ISLAND_RIVER, ISLAND_ROADS } from './RoadNetwork.js';

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const ASHFALL_WORLD = Object.freeze({
  minX: -1090,
  maxX: 1310,
  minZ: -1200,
  maxZ: 1200,
  centerX: 110,
  centerZ: 0,
  width: 2400,
  depth: 2400,
  seaLevel: -0.75,
});

// Fast deterministic 2D hash & value noise (zero allocations)
function hash2(ix, iz, seed = 20240611) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise2(x, z, seed = 20240611) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2(x, z, octaves = 4, seed = 20240611) {
  let v = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * (noise2(x * freq, z * freq, seed + i * 97) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v / norm;
}

function ridged2(x, z, octaves = 4, seed = 7717) {
  let v = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x * freq, z * freq, seed + i * 131) * 2 - 1);
    v += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return v / norm;
}

function rectBlend(x, z, minX, maxX, minZ, maxZ, feather) {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  const d = Math.hypot(dx, dz);
  return 1 - smoothstep(0, feather, d);
}

function discBlend(x, z, cx, cz, r, feather) {
  const d = Math.hypot(x - cx, z - cz);
  return 1 - smoothstep(r, r + feather, d);
}

export class TerrainGenerator {
  constructor(seed = 20240611, bounds = ASHFALL_WORLD) {
    this.seed = seed;
    this.bounds = bounds;
    this.seaLevel = bounds.seaLevel;

    // Direct runtime synthesis via IceCreamYou/THREE.Terrain (three.terrain.js, MIT)
    this._ttSegs = 160;
    const stride = this._ttSegs + 1;
    this._ttGrid = new Float32Array(stride * stride);
    const ttOpts = {
      xSegments: this._ttSegs,
      ySegments: this._ttSegs,
      xSize: bounds.width,
      ySize: bounds.depth,
      minHeight: -2.6,
      maxHeight: 6.4,
      frequency: 4.6,
      steps: 2,
      easing: TerrainNS.Linear,
      random: createSeededRandom(seed),
    };
    TerrainNS.PerlinLayers(this._ttGrid, ttOpts);
    TerrainNS.Smooth(this._ttGrid, ttOpts, 1);
  }

  /** Bilinear sample from the THREE.Terrain (PerlinLayers + Smooth) heightfield layer. */
  _sampleThreeTerrain(x, z) {
    const segs = this._ttSegs;
    const stride = segs + 1;
    const u = clamp(((x - this.bounds.minX) / this.bounds.width) * segs, 0, segs - 1e-4);
    const v = clamp(((z - this.bounds.minZ) / this.bounds.depth) * segs, 0, segs - 1e-4);
    const x0 = Math.floor(u), z0 = Math.floor(v);
    const x1 = Math.min(segs, x0 + 1), z1 = Math.min(segs, z0 + 1);
    const fx = u - x0, fz = v - z0;
    const g = this._ttGrid;
    const a = g[z0 * stride + x0], b = g[z0 * stride + x1];
    const c = g[z1 * stride + x0], d = g[z1 * stride + x1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }

  /** Base natural elevation before road/river/flat-pad grading. */
  _naturalHeight(x, z) {
    const cx = x - this.bounds.centerX;
    const cz = z - this.bounds.centerZ;
    const angle = Math.atan2(cz, cx);
    const coastWarp = fbm2(Math.cos(angle) * 1.5, Math.sin(angle) * 1.5, 3, this.seed + 19) * 145
      + fbm2(x * 0.0022, z * 0.0022, 3, this.seed + 53) * 85;
    // Eastern Crimson Bay & Southern Cove indentations for dramatic coastline
    const eastBay = Math.exp(-Math.pow((z - 120) / 180, 2)) * (x > 550 ? 115 : 0);
    const westCove = Math.exp(-Math.pow((z - 220) / 170, 2)) * (x < -580 ? 85 : 0);
    const radial = Math.hypot(cx * 0.94, cz * 0.96) + eastBay + westCove;
    const islandRadius = 965 + coastWarp;
    const islandMask = 1 - smoothstep(islandRadius - 135, islandRadius + 45, radial);

    // Base rolling island hills + THREE.Terrain multi-octave Perlin/Smooth height layer
    let h = 2.8 + (fbm2(x * 0.0020, z * 0.0020, 4, this.seed) * 0.5 + 0.5) * 16.5;
    h += this._sampleThreeTerrain(x, z) * islandMask;
    h += fbm2(x * 0.0085, z * 0.0085, 3, this.seed + 311) * 2.4;

    // Blackridge Alpine Mountain Range (NW quadrant)
    const mtnMask = discBlend(x, z, -360, -450, 195, 245);
    if (mtnMask > 0.001) {
      const ridge = ridged2(x * 0.0032, z * 0.0032, 4, this.seed + 907);
      const peaks = Math.pow(ridge, 1.42) * 108;
      h = h * (1 - mtnMask * 0.35) + peaks * mtnMask;
    }

    // Northern Snowy Ridge (N sector)
    const northPeakMask = discBlend(x, z, -40, -760, 145, 210);
    if (northPeakMask > 0.001) {
      const ridgeN = ridged2(x * 0.0036, z * 0.0036, 4, this.seed + 1123);
      const peaksN = 22 + Math.pow(ridgeN, 1.35) * 76;
      h = THREE.MathUtils.lerp(h, peaksN, northPeakMask * 0.78);
    }

    // Redwood Valley rolling forest hills (SW quadrant)
    const forestMask = discBlend(x, z, -410, 420, 210, 220);
    if (forestMask > 0.001) {
      const hills = (fbm2(x * 0.0038, z * 0.0038, 4, this.seed + 421) * 0.5 + 0.5) * 32;
      h = THREE.MathUtils.lerp(h, 5.2 + hills, forestMask * 0.85);
    }

    // Sandstone Rural Valley (SE rolling pastures)
    const ruralMask = discBlend(x, z, 540, 420, 175, 190);
    if (ruralMask > 0.001) {
      const gentle = (fbm2(x * 0.0042, z * 0.0042, 3, this.seed + 613) * 0.5 + 0.5) * 12.0;
      h = THREE.MathUtils.lerp(h, 2.4 + gentle, ruralMask * 0.82);
    }

    // Eastern Cliff Headland (E fortress bluff)
    const eastCliffMask = discBlend(x, z, 820, 100, 95, 120);
    if (eastCliffMask > 0.001) {
      h = THREE.MathUtils.lerp(h, 24.0, eastCliffMask * 0.85);
    }

    // Coastal beach transition & ocean floor drop
    const shoreH = -12.0 + smoothstep(0.0, 0.28, islandMask) * 11.2;
    if (islandMask < 0.999) {
      h = THREE.MathUtils.lerp(shoreH, h, smoothstep(0.16, 0.72, islandMask));
    }
    return h;
  }

  /**
   * Authoritative world terrain height (shared across chunk meshes, Rapier heightfield,
   * road ribbons, building placement, vegetation, aircraft ground contact, and vehicles).
   */
  sampleHeight(x, z) {
    let h = this._naturalHeight(x, z);

    // 1. Central City Urban Basin (y = 0.0, preserves existing Ashfall City landmarks & QA probes)
    const cityMask = rectBlend(x, z, -12, 206, -152, 102, 36);
    if (cityMask > 0.001) h = THREE.MathUtils.lerp(h, 0.0, cityMask);

    // 2. Northstar International Airport Runway & Apron Plateau (flat y = 0.85m for takeoff/landing)
    const airportMask = rectBlend(x, z, -95, 395, 250, 385, 32);
    if (airportMask > 0.001) h = THREE.MathUtils.lerp(h, 0.85, airportMask);

    // 3. Ironport Industrial Harbor Quay (y = 0.65m)
    const portMask = rectBlend(x, z, 360, 590, -195, 45, 28);
    if (portMask > 0.001) h = THREE.MathUtils.lerp(h, 0.65, portMask);

    // 4. Blackridge Mountain Observatory Summit Pad (y = 66m)
    const obsMask = discBlend(x, z, -320, -420, 34, 42);
    if (obsMask > 0.001) h = THREE.MathUtils.lerp(h, 66.0, obsMask);

    // 5. Sentinel Military Base Compound (y = 4.2m)
    const milMask = rectBlend(x, z, -515, -325, -48, 128, 32);
    if (milMask > 0.001) h = THREE.MathUtils.lerp(h, 4.2, milMask);

    // 6. Crimson Oil Refinery Pad (y = 3.5m)
    const refMask = rectBlend(x, z, 465, 655, -515, -325, 30);
    if (refMask > 0.001) h = THREE.MathUtils.lerp(h, 3.5, refMask);

    // 7. Solar Research Plateau (y = 14.0m)
    const solMask = rectBlend(x, z, -670, -490, -260, -100, 34);
    if (solMask > 0.001) h = THREE.MathUtils.lerp(h, 14.0, solMask);

    // 8. Westport Submarine Docks (y = 0.8m)
    const westMask = rectBlend(x, z, -820, -650, 145, 295, 28);
    if (westMask > 0.001) h = THREE.MathUtils.lerp(h, 0.8, westMask);

    // 9. Northern Snow Relay Outpost Pad (y = 54m)
    const snowOutMask = discBlend(x, z, -40, -760, 30, 38);
    if (snowOutMask > 0.001) h = THREE.MathUtils.lerp(h, 54.0, snowOutMask);

    // 10. Southern Coastal Resort Beach Pad (y = 1.6m)
    const resortMask = rectBlend(x, z, 20, 220, 700, 825, 32);
    if (resortMask > 0.001) h = THREE.MathUtils.lerp(h, 1.6, resortMask);

    // 11. Eastern Cliff Fortress Plateau (y = 24m)
    const fortMask = discBlend(x, z, 820, 100, 36, 40);
    if (fortMask > 0.001) h = THREE.MathUtils.lerp(h, 24.0, fortMask);

    // 12. Road corridor smooth grading
    const rd = queryRoad(x, z);
    if (rd && rd.edgeDist < 14) {
      const blend = 1 - smoothstep(1.5, 14, Math.max(0, rd.edgeDist));
      let targetRoadH = this._naturalHeight(rd.cx, rd.cz);
      const pads = [
        [rectBlend(rd.cx, rd.cz, -12, 206, -152, 102, 36), 0.0],
        [rectBlend(rd.cx, rd.cz, -95, 395, 250, 385, 32), 0.85],
        [rectBlend(rd.cx, rd.cz, 360, 590, -195, 45, 28), 0.65],
        [discBlend(rd.cx, rd.cz, -320, -420, 34, 42), 66.0],
        [rectBlend(rd.cx, rd.cz, -515, -325, -48, 128, 32), 4.2],
        [rectBlend(rd.cx, rd.cz, 465, 655, -515, -325, 30), 3.5],
        [rectBlend(rd.cx, rd.cz, -670, -490, -260, -100, 34), 14.0],
        [rectBlend(rd.cx, rd.cz, -820, -650, 145, 295, 28), 0.8],
        [discBlend(rd.cx, rd.cz, -40, -760, 30, 38), 54.0],
        [rectBlend(rd.cx, rd.cz, 20, 220, 700, 825, 32), 1.6],
        [discBlend(rd.cx, rd.cz, 820, 100, 36, 40), 24.0],
      ];
      for (const [m, ph] of pads) {
        if (m > 0.001) targetRoadH = THREE.MathUtils.lerp(targetRoadH, ph, m);
      }
      h = THREE.MathUtils.lerp(h, targetRoadH, blend * 0.88);
    }

    // 13. River channel & Northern Eclipse Dam reservoir carving
    const riv = queryRiver(x, z);
    if (riv.dist < riv.width + 20) {
      const bank = 1 - smoothstep(riv.width * 0.45, riv.width + 20, riv.dist);
      h = THREE.MathUtils.lerp(h, -2.8, bank);
    }
    const lakeMask = discBlend(x, z, 190, -565, 58, 34);
    if (lakeMask > 0.001) h = THREE.MathUtils.lerp(h, -2.6, lakeMask);

    return h;
  }

  sampleNormal(x, z, out = new THREE.Vector3()) {
    const eps = 1.4;
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hD = this.sampleHeight(x, z - eps);
    const hU = this.sampleHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  sampleGround(x, z) {
    const height = this.sampleHeight(x, z);
    const onRunway = x >= -80 && x <= 380 && z >= 295 && z <= 345;
    const rd = queryRoad(x, z);
    let surface = 'dirt';
    if (onRunway || (rd && rd.edgeDist < 0 && rd.kind !== 'dirt')) surface = 'concrete';
    else if (height < this.seaLevel + 0.1) surface = 'water';
    else if (height < 1.35) surface = 'sand';
    return { height, onRunway, surface, normal: this.sampleNormal(x, z) };
  }

  /**
   * Computes vertex biome weights [grass/forest, sand, rock/snow, urban/industrial] for multi-biome PBR splatting.
   */
  sampleSplat(x, z, h, ny) {
    const slope = 1 - clamp(ny, 0, 1);
    const cityMask = rectBlend(x, z, -18, 212, -158, 108, 30);
    const portMask = rectBlend(x, z, 355, 595, -200, 50, 24);
    const airportMask = rectBlend(x, z, -95, 395, 250, 385, 24);
    const milMask = rectBlend(x, z, -520, -320, -55, 135, 22);
    const refMask = rectBlend(x, z, 460, 660, -520, -320, 22);
    const solMask = rectBlend(x, z, -675, -485, -265, -95, 24);
    const urban = Math.max(cityMask, portMask, airportMask, milMask, refMask, solMask);

    const sand = clamp(1 - smoothstep(this.seaLevel + 0.35, 2.3, h), 0, 1) * (1 - urban * 0.9);
    const rock = clamp(smoothstep(0.13, 0.36, slope) + smoothstep(34, 62, h) * 0.85, 0, 1);
    const grass = clamp((1 - sand) * (1 - rock) * (1 - urban * 0.88), 0, 1);
    const sum = grass + sand + rock + urban + 1e-5;
    return [grass / sum, sand / sum, rock / sum, urban / sum];
  }

  exportHeightfield(nx = 200, nz = 200) {
    const { minX, minZ, width, depth, centerX, centerZ } = this.bounds;
    const heights = new Float32Array((nx + 1) * (nz + 1));
    for (let ix = 0; ix <= nx; ix++) {
      const wx = minX + (ix / nx) * width;
      for (let iz = 0; iz <= nz; iz++) {
        const wz = minZ + (iz / nz) * depth;
        heights[ix * (nz + 1) + iz] = this.sampleHeight(wx, wz);
      }
    }
    return {
      nrows: nz,
      ncols: nx,
      heights,
      scale: { x: width, y: 1, z: depth },
      center: new THREE.Vector3(centerX, 0, centerZ),
    };
  }

  /** Renders exact terrain elevation, coastline, rivers, roads, and beaches onto a 2D canvas. */
  renderTacticalMapBase(canvas) {
    const W = canvas.width, H = canvas.height;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const { minX, maxX, minZ, maxZ } = this.bounds;
    const spanX = maxX - minX, spanZ = maxZ - minZ;

    for (let py = 0; py < H; py++) {
      const wz = minZ + (py / (H - 1)) * spanZ;
      for (let px = 0; px < W; px++) {
        const wx = minX + (px / (W - 1)) * spanX;
        const h = this.sampleHeight(wx, wz);
        const i = (py * W + px) * 4;
        if (h <= this.seaLevel) {
          const depthK = clamp((this.seaLevel - h) / 10, 0, 1);
          d[i] = Math.round(22 - depthK * 11);
          d[i + 1] = Math.round(52 - depthK * 24);
          d[i + 2] = Math.round(70 - depthK * 26);
          d[i + 3] = 255;
        } else {
          const nrm = this.sampleNormal(wx, wz);
          const shade = clamp(0.66 + (nrm.x * -0.45 + nrm.z * -0.35), 0.4, 1.25);
          const contour = (Math.abs((h % 10) - 5) > 4.65) ? 0.88 : 1.0;
          let r = 44, g = 58, b = 42;
          if (h < 1.3) { r = 98; g = 91; b = 70; }
          else if (h > 50) { r = 132; g = 136; b = 142; } // alpine snow/rock peaks
          else if (h > 30) { r = 78; g = 74; b = 70; }
          else if (rectBlend(wx, wz, -15, 210, -155, 105, 12) > 0.5) { r = 52; g = 56; b = 60; }
          else if (rectBlend(wx, wz, -515, -325, -48, 128, 12) > 0.5) { r = 56; g = 60; b = 48; }
          d[i] = Math.min(255, Math.round(r * shade * contour));
          d[i + 1] = Math.min(255, Math.round(g * shade * contour));
          d[i + 2] = Math.min(255, Math.round(b * shade * contour));
          d[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    const toX = (wx) => ((wx - minX) / spanX) * W;
    const toY = (wz) => ((wz - minZ) / spanZ) * H;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#1b4a5e';
    ctx.lineWidth = Math.max(3, (22 / spanX) * W);
    ctx.beginPath();
    ISLAND_RIVER.forEach(([rx, rz], idx) => (idx === 0 ? ctx.moveTo(toX(rx), toY(rz)) : ctx.lineTo(toX(rx), toY(rz))));
    ctx.stroke();

    for (const rd of ISLAND_ROADS) {
      ctx.strokeStyle = rd.kind === 'dirt' ? '#635642' : '#394246';
      ctx.lineWidth = Math.max(1.5, (rd.width / spanX) * W);
      ctx.beginPath();
      rd.pts.forEach(([rx, rz], idx) => (idx === 0 ? ctx.moveTo(toX(rx), toY(rz)) : ctx.lineTo(toX(rx), toY(rz))));
      ctx.stroke();
    }
  }
}

/**
 * Multi-biome PBR terrain material blending Poly Haven CC0 GrassRock, ForestFloor,
 * CoastSand, CliffRock, AlpineSnow, Rubble, and Concrete034 + Materials.applyUnify.
 */
export function createTerrainMaterial(assets, materials) {
  const grassSet = assets?.materialsets?.GrassRock || assets?.materialsets?.Ground110;
  const forestSet = assets?.materialsets?.ForestFloor || grassSet;
  const sandSet = assets?.materialsets?.CoastSand || grassSet;
  const rockSet = assets?.materialsets?.CliffRock || grassSet;
  const snowSet = assets?.materialsets?.AlpineSnow || grassSet;
  const concreteSet = assets?.materialsets?.Concrete034 || grassSet;
  const rubbleMap = assets?.textures?.['maps/ashfall/rubble_diff_1k.webp'];

  const mat = new THREE.MeshStandardMaterial({
    name: 'ashfall_terrain',
    color: 0xffffff,
    map: grassSet?.map || null,
    normalMap: grassSet?.normalMap || null,
    roughnessMap: grassSet?.roughnessMap || null,
    roughness: 0.92,
    metalness: 0.03,
    normalScale: new THREE.Vector2(1.25, 1.25),
  });

  mat.userData.terrainMaps = {
    forestMap: forestSet?.map || grassSet?.map || null,
    sandMap: sandSet?.map || grassSet?.map || null,
    rockMap: rockSet?.map || rubbleMap || grassSet?.map || null,
    snowMap: snowSet?.map || grassSet?.map || null,
    concreteMap: concreteSet?.map || rubbleMap || grassSet?.map || null,
  };

  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tForest = { value: mat.userData.terrainMaps.forestMap };
    sh.uniforms.tSand = { value: mat.userData.terrainMaps.sandMap };
    sh.uniforms.tRock = { value: mat.userData.terrainMaps.rockMap };
    sh.uniforms.tSnow = { value: mat.userData.terrainMaps.snowMap };
    sh.uniforms.tConcrete = { value: mat.userData.terrainMaps.concreteMap };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec3 vTerPos;\nvarying vec3 vTerNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat;\nvTerPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerNrm = normalize(mat3(modelMatrix) * objectNormal);');

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tForest;\nuniform sampler2D tSand;\nuniform sampler2D tRock;\nuniform sampler2D tSnow;\nuniform sampler2D tConcrete;\nvarying vec4 vSplat;\nvarying vec3 vTerPos;\nvarying vec3 vTerNrm;')
      .replace('#include <map_fragment>', /* glsl */`
        #include <map_fragment>
        {
          vec2 uvGrass = vTerPos.xz * 0.095;
          vec2 uvMacro = vTerPos.xz * 0.022;
          vec2 uvSlope = vec2(vTerPos.x + vTerPos.z, vTerPos.y * 1.4) * 0.085;
          vec3 grassTex = texture2D(map, uvGrass).rgb;
          vec3 forestTex = texture2D(tForest, uvGrass * 1.15).rgb;
          vec3 sandTex = texture2D(tSand, uvGrass * 1.25).rgb;
          vec3 rockTex = mix(texture2D(tRock, uvSlope).rgb, texture2D(tRock, uvMacro * 2.2).rgb, 0.35);
          vec3 snowTex = texture2D(tSnow, uvGrass * 0.85).rgb;
          vec3 concTex = texture2D(tConcrete, uvGrass * 1.4).rgb;

          float forestZone = smoothstep(320.0, 90.0, length(vTerPos.xz - vec2(-410.0, 420.0)));
          float macroVar = 0.86 + 0.28 * texture2D(tForest, uvMacro).r;
          vec3 grassCol = mix(grassTex, forestTex * 0.92, clamp(forestZone + smoothstep(10.0, 28.0, vTerPos.y) * 0.35, 0.0, 0.85)) * macroVar;
          vec3 sandCol = sandTex * vec3(1.02, 0.98, 0.90);
          float snowBlend = smoothstep(46.0, 62.0, vTerPos.y) * smoothstep(0.55, 0.82, vTerNrm.y);
          vec3 rockCol = mix(rockTex * 0.92, snowTex * 1.05, snowBlend);
          vec3 urbanCol = mix(concTex * 0.78, rockTex * 0.68, 0.25);

          vec4 w = vSplat / max(vSplat.x + vSplat.y + vSplat.z + vSplat.w, 1e-4);
          diffuseColor.rgb = grassCol * w.x + sandCol * w.y + rockCol * w.z + urbanCol * w.w;
        }
      `);
  };
  mat.customProgramCacheKey = () => 'ashfall_terrain_splat_v2';
  materials?.applyUnify?.(mat, { grime: 0.42, wet: 0.82, puddle: 1, rmin: 0.48, sat: 0.9, contact: 0, streaks: 0 });
  return mat;
}

/**
 * Chunked Terrain Streamer with 3 LOD levels, edge skirts (crack-free LOD transitions),
 * and frustum culling tuned for integrated GPUs across 2.4km world.
 */
export class TerrainStreamer {
  constructor(gen, mat, parentGroup, gridN = 12) {
    this.gen = gen;
    this.mat = mat;
    this.group = new THREE.Group();
    this.group.name = 'Ashfall_TerrainChunks';
    parentGroup.add(this.group);

    this.gridN = gridN;
    this.chunks = [];
    this.lodScale = 1.0;
    this._frustum = new THREE.Frustum();
    this._projScreen = new THREE.Matrix4();

    const { minX, minZ, width, depth } = gen.bounds;
    const cw = width / gridN, cd = depth / gridN;
    for (let gz = 0; gz < gridN; gz++) {
      for (let gx = 0; gx < gridN; gx++) {
        const x0 = minX + gx * cw;
        const z0 = minZ + gz * cd;
        const chunk = {
          gx, gz, x0, z0, cw, cd,
          cx: x0 + cw * 0.5,
          cz: z0 + cd * 0.5,
          box: new THREE.Box3(new THREE.Vector3(x0, -20, z0), new THREE.Vector3(x0 + cw, 125, z0 + cd)),
          lods: [null, null, null],
          activeLod: -1,
        };
        this.chunks.push(chunk);
      }
    }
  }

  _buildChunkMesh(chunk, segs) {
    const { x0, z0, cw, cd } = chunk;
    const n = segs + 1;
    const vertCount = n * n + n * 4;
    const pos = new Float32Array(vertCount * 3);
    const nrm = new Float32Array(vertCount * 3);
    const uv = new Float32Array(vertCount * 2);
    const splat = new Float32Array(vertCount * 4);
    const tmpN = new THREE.Vector3();

    let vi = 0;
    const writeVert = (wx, wy, wz) => {
      this.gen.sampleNormal(wx, wz, tmpN);
      const sp = this.gen.sampleSplat(wx, wz, wy, tmpN.y);
      pos[vi * 3] = wx; pos[vi * 3 + 1] = wy; pos[vi * 3 + 2] = wz;
      nrm[vi * 3] = tmpN.x; nrm[vi * 3 + 1] = tmpN.y; nrm[vi * 3 + 2] = tmpN.z;
      uv[vi * 2] = wx * 0.1; uv[vi * 2 + 1] = wz * 0.1;
      splat[vi * 4] = sp[0]; splat[vi * 4 + 1] = sp[1]; splat[vi * 4 + 2] = sp[2]; splat[vi * 4 + 3] = sp[3];
      vi++;
    };

    for (let iz = 0; iz <= segs; iz++) {
      const wz = z0 + (iz / segs) * cd;
      for (let ix = 0; ix <= segs; ix++) {
        const wx = x0 + (ix / segs) * cw;
        const wy = this.gen.sampleHeight(wx, wz);
        writeVert(wx, wy, wz);
      }
    }

    const idx = [];
    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * n + ix;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    const skirtDrop = 4.0;
    const addSkirt = (getGridIdx) => {
      const base = vi;
      for (let k = 0; k <= segs; k++) {
        const gi = getGridIdx(k);
        const wx = pos[gi * 3], wy = pos[gi * 3 + 1] - skirtDrop, wz = pos[gi * 3 + 2];
        pos[vi * 3] = wx; pos[vi * 3 + 1] = wy; pos[vi * 3 + 2] = wz;
        nrm[vi * 3] = nrm[gi * 3]; nrm[vi * 3 + 1] = nrm[gi * 3 + 1]; nrm[vi * 3 + 2] = nrm[gi * 3 + 2];
        uv[vi * 2] = uv[gi * 2]; uv[vi * 2 + 1] = uv[gi * 2 + 1];
        splat[vi * 4] = splat[gi * 4]; splat[vi * 4 + 1] = splat[gi * 4 + 1]; splat[vi * 4 + 2] = splat[gi * 4 + 2]; splat[vi * 4 + 3] = splat[gi * 4 + 3];
        vi++;
      }
      for (let k = 0; k < segs; k++) {
        const t0 = getGridIdx(k), t1 = getGridIdx(k + 1);
        const b0 = base + k, b1 = base + k + 1;
        idx.push(t0, b0, t1, t1, b0, b1);
      }
    };
    addSkirt((k) => k);
    addSkirt((k) => segs * n + (segs - k));
    addSkirt((k) => (segs - k) * n);
    addSkirt((k) => k * n + segs);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.name = `terrain_${chunk.gx}_${chunk.gz}_lod${segs}`;
    this.group.add(mesh);
    return mesh;
  }

  /** Pre-build the coarse LOD2 pass so the whole 2.4km island is immediately visible from the C-130. */
  prewarmCoarse() {
    for (const c of this.chunks) {
      if (!c.lods[2]) c.lods[2] = this._buildChunkMesh(c, 8);
      c.lods[2].visible = true;
      c.activeLod = 2;
    }
  }

  update(camera, lodScale = 1.0) {
    this.lodScale = lodScale;
    const cx = camera.position.x, cz = camera.position.z;
    camera.updateMatrixWorld();
    this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreen);

    const d0 = 360 * lodScale;
    const d1 = 900 * lodScale;
    const segCounts = [42, 20, 8];
    let builtThisFrame = 0;

    for (const c of this.chunks) {
      const inView = this._frustum.intersectsBox(c.box);
      const dist = Math.hypot(c.cx - cx, c.cz - cz);
      const wantLod = dist < d0 ? 0 : dist < d1 ? 1 : 2;

      if (!inView && dist > 260) {
        if (c.activeLod >= 0 && c.lods[c.activeLod]) c.lods[c.activeLod].visible = false;
        continue;
      }

      if (!c.lods[wantLod]) {
        if (builtThisFrame < 1 || wantLod === 2) {
          c.lods[wantLod] = this._buildChunkMesh(c, segCounts[wantLod]);
          builtThisFrame++;
        }
      }

      const showLod = c.lods[wantLod] ? wantLod : (c.lods[1] ? 1 : 2);
      for (let i = 0; i < 3; i++) {
        if (c.lods[i]) c.lods[i].visible = (i === showLod);
      }
      c.activeLod = showLod;
    }
  }

  dispose() {
    for (const c of this.chunks) {
      for (const m of c.lods) {
        if (m) {
          this.group.remove(m);
          m.geometry.dispose();
        }
      }
      c.lods = [null, null, null];
    }
  }
}
