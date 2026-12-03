import * as THREE from 'three';
import { TerrainNS, createSeededRandom } from 'three.terrain.js';
import { clamp } from '../core/MathUtil.js';
import { queryRiver, queryRoad, ISLAND_RIVER, ISLAND_ROADS } from './RoadNetwork.js';

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const ASHFALL_WORLD = Object.freeze({
  minX: -530,
  maxX: 750,
  minZ: -640,
  maxZ: 640,
  centerX: 110,
  centerZ: 0,
  width: 1280,
  depth: 1280,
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
    this._ttSegs = 128;
    const stride = this._ttSegs + 1;
    this._ttGrid = new Float32Array(stride * stride);
    const ttOpts = {
      xSegments: this._ttSegs,
      ySegments: this._ttSegs,
      xSize: bounds.width,
      ySize: bounds.depth,
      minHeight: -2.4,
      maxHeight: 5.2,
      frequency: 3.4,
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
    // Organic coastline distance from island center (110, 0)
    const cx = x - this.bounds.centerX;
    const cz = z - this.bounds.centerZ;
    const angle = Math.atan2(cz, cx);
    const coastWarp = fbm2(Math.cos(angle) * 1.4, Math.sin(angle) * 1.4, 3, this.seed + 19) * 75
      + fbm2(x * 0.004, z * 0.004, 3, this.seed + 53) * 45;
    // Slight bay indentation on the eastern crimson coast
    const eastBay = Math.exp(-Math.pow((z - 120) / 110, 2)) * (x > 250 ? 65 : 0);
    const radial = Math.hypot(cx * 0.96, cz * 0.98) + eastBay;
    const islandRadius = 515 + coastWarp;
    const islandMask = 1 - smoothstep(islandRadius - 85, islandRadius + 28, radial);

    // Base rolling island hills + THREE.Terrain multi-octave Perlin/Smooth height layer
    let h = 2.4 + (fbm2(x * 0.0032, z * 0.0032, 4, this.seed) * 0.5 + 0.5) * 12.0;
    h += this._sampleThreeTerrain(x, z) * islandMask;
    h += fbm2(x * 0.011, z * 0.011, 3, this.seed + 311) * 1.8;

    // Region D: Blackridge Mountain Range (NW quadrant)
    const mtnMask = discBlend(x, z, -205, -245, 110, 155);
    if (mtnMask > 0.001) {
      const ridge = ridged2(x * 0.0045, z * 0.0045, 4, this.seed + 907);
      const peaks = Math.pow(ridge, 1.45) * 84;
      h = h * (1 - mtnMask * 0.35) + peaks * mtnMask;
    }

    // Region C: Redwood Valley rolling forest hills (SW quadrant)
    const forestMask = discBlend(x, z, -220, 220, 120, 150);
    if (forestMask > 0.001) {
      const hills = (fbm2(x * 0.0055, z * 0.0055, 4, this.seed + 421) * 0.5 + 0.5) * 26;
      h = THREE.MathUtils.lerp(h, 4.5 + hills, forestMask * 0.85);
    }

    // Region F: Sandstone Rural Valley (SE gentle pastures)
    const ruralMask = discBlend(x, z, 340, 275, 95, 115);
    if (ruralMask > 0.001) {
      const gentle = (fbm2(x * 0.006, z * 0.006, 3, this.seed + 613) * 0.5 + 0.5) * 9.5;
      h = THREE.MathUtils.lerp(h, 1.8 + gentle, ruralMask * 0.82);
    }

    // Coastal beach transition & ocean floor drop
    const shoreH = -10.5 + smoothstep(0.0, 0.28, islandMask) * 9.8;
    if (islandMask < 0.999) {
      h = THREE.MathUtils.lerp(shoreH, h, smoothstep(0.18, 0.72, islandMask));
    }
    return h;
  }

  /**
   * Authoritative world terrain height (shared across chunk meshes, Rapier heightfield,
   * road ribbons, building placement, vegetation, aircraft ground contact, and vehicles).
   */
  sampleHeight(x, z) {
    let h = this._naturalHeight(x, z);

    // 1. Central City Urban Basin (y = 0.0, preserves existing Ashfall City districts & QA probes)
    const cityMask = rectBlend(x, z, -12, 206, -152, 102, 34);
    if (cityMask > 0.001) {
      h = THREE.MathUtils.lerp(h, 0.0, cityMask);
    }

    // 2. Northstar International Airport Runway & Apron Plateau (flat y = 0.85m for takeoff/landing)
    const airportMask = rectBlend(x, z, -75, 315, 218, 298, 26);
    if (airportMask > 0.001) {
      h = THREE.MathUtils.lerp(h, 0.85, airportMask);
    }

    // 3. Ironport Industrial Harbor Quay (y = 0.65m)
    const portMask = rectBlend(x, z, 248, 415, -175, 30, 24);
    if (portMask > 0.001) {
      h = THREE.MathUtils.lerp(h, 0.65, portMask);
    }

    // 4. Blackridge Mountain Observatory Summit Pad (y = 48m)
    const obsMask = discBlend(x, z, -145, -245, 22, 28);
    if (obsMask > 0.001) {
      h = THREE.MathUtils.lerp(h, 48.0, obsMask);
    }

    // 5. Road corridor smooth grading (ensures roads sit flush on hills without floating)
    const rd = queryRoad(x, z);
    if (rd && rd.edgeDist < 12) {
      const blend = 1 - smoothstep(1.5, 12, Math.max(0, rd.edgeDist));
      const roadNat = this._naturalHeight(rd.cx, rd.cz);
      // Clamp road elevation gently in city/airport zones
      let targetRoadH = roadNat;
      const cM = rectBlend(rd.cx, rd.cz, -12, 206, -152, 102, 34);
      if (cM > 0.001) targetRoadH = THREE.MathUtils.lerp(targetRoadH, 0.0, cM);
      const aM = rectBlend(rd.cx, rd.cz, -75, 315, 218, 298, 26);
      if (aM > 0.001) targetRoadH = THREE.MathUtils.lerp(targetRoadH, 0.85, aM);
      const pM = rectBlend(rd.cx, rd.cz, 248, 415, -175, 30, 24);
      if (pM > 0.001) targetRoadH = THREE.MathUtils.lerp(targetRoadH, 0.65, pM);
      const oM = discBlend(rd.cx, rd.cz, -145, -245, 22, 28);
      if (oM > 0.001) targetRoadH = THREE.MathUtils.lerp(targetRoadH, 48.0, oM);
      h = THREE.MathUtils.lerp(h, targetRoadH, blend * 0.88);
    }

    // 6. River channel & Northern Eclipse Dam reservoir carving
    const riv = queryRiver(x, z);
    if (riv.dist < riv.width + 18) {
      const bank = 1 - smoothstep(riv.width * 0.45, riv.width + 18, riv.dist);
      const bedY = -2.6;
      h = THREE.MathUtils.lerp(h, bedY, bank);
    }
    const lakeMask = discBlend(x, z, 118, -325, 38, 26);
    if (lakeMask > 0.001) {
      h = THREE.MathUtils.lerp(h, -2.5, lakeMask);
    }

    return h;
  }

  sampleNormal(x, z, out = new THREE.Vector3()) {
    const eps = 1.2;
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hD = this.sampleHeight(x, z - eps);
    const hU = this.sampleHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  sampleGround(x, z) {
    const height = this.sampleHeight(x, z);
    const onRunway = x >= -65 && x <= 305 && z >= 236 && z <= 278;
    const rd = queryRoad(x, z);
    let surface = 'dirt';
    if (onRunway || (rd && rd.edgeDist < 0 && rd.kind !== 'dirt')) surface = 'concrete';
    else if (height < this.seaLevel + 0.1) surface = 'water';
    else if (height < 1.35) surface = 'sand';
    return { height, onRunway, surface, normal: this.sampleNormal(x, z) };
  }

  /**
   * Computes vertex biome weights [grass, sand, rock, urban/dirt] for multi-biome PBR splatting.
   */
  sampleSplat(x, z, h, ny) {
    const slope = 1 - clamp(ny, 0, 1);
    const cityMask = rectBlend(x, z, -18, 212, -158, 108, 30);
    const portMask = rectBlend(x, z, 244, 420, -180, 35, 22);
    const airportMask = rectBlend(x, z, -75, 315, 218, 298, 20);
    const urban = Math.max(cityMask, portMask, airportMask);

    // Sand near sea level and along riverbanks
    const sand = clamp(1 - smoothstep(this.seaLevel + 0.3, 2.2, h), 0, 1) * (1 - urban * 0.9);
    // Steep slopes & high peaks -> exposed granite rock
    const rock = clamp(smoothstep(0.14, 0.38, slope) + smoothstep(28, 52, h) * 0.7, 0, 1);
    // Grass/moss everywhere else outside urban pads
    const grass = clamp((1 - sand) * (1 - rock) * (1 - urban * 0.88), 0, 1);
    const sum = grass + sand + rock + urban + 1e-5;
    return [grass / sum, sand / sum, rock / sum, urban / sum];
  }

  /**
   * Exports a column-major Float32Array matching Rapier's `heightfield(nrows, ncols, heights, scale)`
   * where `nrows = nz` (along Z) and `ncols = nx` (along X), verified in Node against Rapier WASM.
   */
  exportHeightfield(nx = 256, nz = 256) {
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
          const depthK = clamp((this.seaLevel - h) / 8, 0, 1);
          d[i] = Math.round(24 - depthK * 12);
          d[i + 1] = Math.round(52 - depthK * 24);
          d[i + 2] = Math.round(68 - depthK * 26);
          d[i + 3] = 255;
        } else {
          // Subtle topographic contour shading
          const nrm = this.sampleNormal(wx, wz);
          const shade = clamp(0.65 + (nrm.x * -0.45 + nrm.z * -0.35), 0.4, 1.25);
          const contour = (Math.abs((h % 8) - 4) > 3.7) ? 0.9 : 1.0;
          let r = 42, g = 52, b = 42;
          if (h < 1.3) { r = 92; g = 86; b = 68; } // coastal sand
          else if (h > 32) { r = 74; g = 72; b = 68; } // mountain rock
          else if (rectBlend(wx, wz, -15, 210, -155, 105, 12) > 0.5) { r = 48; g = 52; b = 55; } // city
          d[i] = Math.min(255, Math.round(r * shade * contour));
          d[i + 1] = Math.min(255, Math.round(g * shade * contour));
          d[i + 2] = Math.min(255, Math.round(b * shade * contour));
          d[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Overlay river & connected road network
    const toX = (wx) => ((wx - minX) / spanX) * W;
    const toY = (wz) => ((wz - minZ) / spanZ) * H;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#1b475a';
    ctx.lineWidth = Math.max(3, (18 / spanX) * W);
    ctx.beginPath();
    ISLAND_RIVER.forEach(([rx, rz], idx) => (idx === 0 ? ctx.moveTo(toX(rx), toY(rz)) : ctx.lineTo(toX(rx), toY(rz))));
    ctx.stroke();

    for (const rd of ISLAND_ROADS) {
      ctx.strokeStyle = rd.kind === 'dirt' ? '#5e5340' : '#353e42';
      ctx.lineWidth = Math.max(1.5, (rd.width / spanX) * W);
      ctx.beginPath();
      rd.pts.forEach(([rx, rz], idx) => (idx === 0 ? ctx.moveTo(toX(rx), toY(rz)) : ctx.lineTo(toX(rx), toY(rz))));
      ctx.stroke();
    }
  }
}

/**
 * Multi-biome PBR terrain material using existing WebP scan maps + vertex splat attribute
 * (grass, sand, rock, urban/dirt) + Materials.applyUnify wetness & puddles.
 */
export function createTerrainMaterial(assets, materials) {
  const groundSet = assets?.materialsets?.Ground110;
  const rubbleMap = assets?.textures?.['maps/ashfall/rubble_diff_1k.webp'];
  const rubbleNorm = assets?.textures?.['maps/ashfall/rubble_nor_gl_1k.webp'];
  const concreteSet = assets?.materialsets?.Concrete034;

  const mat = new THREE.MeshStandardMaterial({
    name: 'ashfall_terrain',
    color: 0xffffff,
    map: groundSet?.map || null,
    normalMap: groundSet?.normalMap || null,
    roughnessMap: groundSet?.roughnessMap || null,
    roughness: 0.92,
    metalness: 0.03,
    normalScale: new THREE.Vector2(1.15, 1.15),
  });

  mat.userData.terrainMaps = {
    rubbleMap: rubbleMap || groundSet?.map || null,
    rubbleNorm: rubbleNorm || groundSet?.normalMap || null,
    concreteMap: concreteSet?.map || groundSet?.map || null,
  };

  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tRubble = { value: mat.userData.terrainMaps.rubbleMap };
    sh.uniforms.tConcrete = { value: mat.userData.terrainMaps.concreteMap };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec3 vTerPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat;\nvTerPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tRubble;\nuniform sampler2D tConcrete;\nvarying vec4 vSplat;\nvarying vec3 vTerPos;')
      .replace('#include <map_fragment>', /* glsl */`
        #include <map_fragment>
        {
          vec2 uvMacro = vTerPos.xz * 0.045;
          vec2 uvDet = vTerPos.xz * 0.16;
          vec3 rub = texture2D(tRubble, uvDet).rgb;
          vec3 conc = texture2D(tConcrete, uvDet).rgb;
          vec3 mac = texture2D(tRubble, uvMacro).rgb;
          float var = 0.85 + 0.3 * mac.r;
          vec3 grassCol = vec3(0.24, 0.31, 0.19) * var * mix(0.75, 1.15, rub.g);
          vec3 sandCol  = vec3(0.56, 0.50, 0.38) * mix(0.85, 1.15, mac.g);
          vec3 rockCol  = rub * vec3(0.46, 0.45, 0.43) * mix(0.75, 1.25, texture2D(tRubble, vTerPos.xy * 0.09 + vTerPos.zy * 0.09).r);
          vec3 urbanCol = mix(conc * vec3(0.52, 0.50, 0.47), rub * vec3(0.55, 0.52, 0.48), 0.45);
          vec4 w = vSplat / max(vSplat.x + vSplat.y + vSplat.z + vSplat.w, 1e-4);
          diffuseColor.rgb = grassCol * w.x + sandCol * w.y + rockCol * w.z + urbanCol * w.w;
        }
      `);
  };
  mat.customProgramCacheKey = () => 'ashfall_terrain_splat_v1';
  materials?.applyUnify?.(mat, { grime: 0.45, wet: 0.85, puddle: 1, rmin: 0.48, sat: 0.88, contact: 0, streaks: 0 });
  return mat;
}

/**
 * Chunked Terrain Streamer with 3 LOD levels, edge skirts (crack-free LOD transitions),
 * and frustum culling tuned for integrated GPUs.
 */
export class TerrainStreamer {
  constructor(gen, mat, parentGroup, gridN = 8) {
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
          box: new THREE.Box3(new THREE.Vector3(x0, -15, z0), new THREE.Vector3(x0 + cw, 95, z0 + cd)),
          lods: [null, null, null], // built lazily on demand!
          activeLod: -1,
        };
        this.chunks.push(chunk);
      }
    }
  }

  _buildChunkMesh(chunk, segs) {
    const { x0, z0, cw, cd } = chunk;
    const n = segs + 1;
    const vertCount = n * n + n * 4; // main grid + 4 edge skirts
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
      uv[vi * 2] = wx * 0.12; uv[vi * 2 + 1] = wz * 0.12;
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

    // Add 3m downward skirts along the 4 edges to eliminate LOD T-junction cracks
    const skirtDrop = 3.0;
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
    addSkirt((k) => k);                          // North (iz = 0)
    addSkirt((k) => segs * n + (segs - k));      // South (iz = segs)
    addSkirt((k) => (segs - k) * n);             // West  (ix = 0)
    addSkirt((k) => k * n + segs);               // East  (ix = segs)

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

  /** Pre-build the coarse LOD2 pass (~1 ms total) so the whole island is immediately visible from the C-130. */
  prewarmCoarse() {
    for (const c of this.chunks) {
      if (!c.lods[2]) c.lods[2] = this._buildChunkMesh(c, 10);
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

    const d0 = 260 * lodScale;
    const d1 = 620 * lodScale;
    const segCounts = [44, 22, 10];
    let builtThisFrame = 0;

    for (const c of this.chunks) {
      const inView = this._frustum.intersectsBox(c.box);
      const dist = Math.hypot(c.cx - cx, c.cz - cz);
      const wantLod = dist < d0 ? 0 : dist < d1 ? 1 : 2;

      if (!inView && dist > 180) {
        if (c.activeLod >= 0 && c.lods[c.activeLod]) c.lods[c.activeLod].visible = false;
        continue;
      }

      if (!c.lods[wantLod]) {
        // Amortize high-detail chunk builds (at most 1 per frame) so streaming never hitches FPS!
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
