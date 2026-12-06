import * as THREE from 'three';
import { queryRiver, queryRoad } from './RoadNetwork.js';

function createBarkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3b2d22';
  g.fillRect(0, 0, 256, 256);
  let s = 313;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * 256, y = rnd() * 256, h = 14 + rnd() * 44, w = 2 + rnd() * 4;
    g.fillStyle = rnd() > 0.45 ? 'rgba(22,15,10,0.42)' : 'rgba(92,74,56,0.28)';
    g.fillRect(x, y, w, h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

function createFoliageTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#2d4428';
  g.fillRect(0, 0, 256, 256);
  let s = 887;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 3 + rnd() * 9;
    const tone = rnd();
    g.fillStyle = tone > 0.65 ? 'rgba(72,102,52,0.45)' : tone > 0.3 ? 'rgba(42,66,34,0.5)' : 'rgba(22,36,18,0.45)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function mergeTwo(a, b) {
  const posA = a.attributes.position.array, nrmA = a.attributes.normal.array, uvA = a.attributes.uv.array;
  const posB = b.attributes.position.array, nrmB = b.attributes.normal.array, uvB = b.attributes.uv.array;
  const idxA = a.index ? a.index.array : [...Array(a.attributes.position.count).keys()];
  const idxB = b.index ? b.index.array : [...Array(b.attributes.position.count).keys()];
  const off = a.attributes.position.count;
  const pos = new Float32Array(posA.length + posB.length);
  pos.set(posA, 0); pos.set(posB, posA.length);
  const nrm = new Float32Array(nrmA.length + nrmB.length);
  nrm.set(nrmA, 0); nrm.set(nrmB, nrmA.length);
  const uv = new Float32Array(uvA.length + uvB.length);
  uv.set(uvA, 0); uv.set(uvB, uvA.length);
  const idx = new Uint32Array(idxA.length + idxB.length);
  idx.set(idxA, 0);
  for (let i = 0; i < idxB.length; i++) idx[idxA.length + i] = idxB[i] + off;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/**
 * Instanced multi-species forest, rocks & wind-animated foliage system for Ashfall Island.
 * Uses only a handful of draw calls across hundreds of trees & boulders, and scales density
 * cleanly across LOW / MEDIUM / HIGH graphics presets.
 */
export class VegetationSystem {
  constructor(terrain, physics, materials, parentGroup) {
    this.terrain = terrain;
    this.physics = physics;
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'Ashfall_Vegetation';
    parentGroup.add(this.group);

    this.batches = []; // { mesh, maxCount }
    this.canopies = []; // { x, y, z, rSq } for AI foliage line-of-sight occlusion
    this.windUniform = { value: new THREE.Vector3(2.2, 0, 0.9) };
    this.timeUniform = { value: 0 };

    this._buildAll();
  }

  _windMat(baseMat, swayScale = 0.08) {
    const uTime = this.timeUniform, uWind = this.windUniform;
    baseMat.onBeforeCompile = (sh) => {
      sh.uniforms.uVegTime = uTime;
      sh.uniforms.uVegWind = uWind;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uVegTime;\nuniform vec3 uVegWind;')
        .replace('#include <begin_vertex>', /* glsl */`
          #include <begin_vertex>
          {
            float hFrac = clamp(position.y / 6.0, 0.0, 1.5);
            vec4 instW = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              instW = instanceMatrix * instW;
            #endif
            float ph = uVegTime * 1.6 + instW.x * 0.25 + instW.z * 0.21;
            float sway = (sin(ph) * 0.65 + sin(ph * 2.3) * 0.35) * hFrac * hFrac * ${swayScale.toFixed(3)};
            transformed.x += uVegWind.x * sway;
            transformed.z += uVegWind.z * sway;
          }
        `);
    };
    baseMat.customProgramCacheKey = () => `veg_wind_${swayScale}`;
    return baseMat;
  }

  _buildAll() {
    const barkTex = createBarkTexture();
    const leafTex = createFoliageTexture();

    const matBark = new THREE.MeshStandardMaterial({
      name: 'veg_bark', map: barkTex, color: 0x8e7966, roughness: 0.94, metalness: 0.02,
    });
    const matPine = this._windMat(new THREE.MeshStandardMaterial({
      name: 'veg_pine', map: leafTex, color: 0x385437, roughness: 0.88, metalness: 0.02,
    }), 0.055);
    const matOak = this._windMat(new THREE.MeshStandardMaterial({
      name: 'veg_oak', map: leafTex, color: 0x4f683a, roughness: 0.86, metalness: 0.02,
    }), 0.075);
    const matRock = new THREE.MeshStandardMaterial({
      name: 'veg_rock',
      map: this.materials?.assets?.materialsets?.CliffRock?.map || this.materials?.assets?.textures?.['maps/ashfall/rubble_diff_1k.webp'] || null,
      normalMap: this.materials?.assets?.materialsets?.CliffRock?.normalMap || null,
      color: 0x86847e, roughness: 0.92, metalness: 0.04,
    });
    this.materials?.applyUnify?.(matBark, 'prop');
    this.materials?.applyUnify?.(matPine, 'prop');
    this.materials?.applyUnify?.(matOak, 'prop');
    this.materials?.applyUnify?.(matRock, 'prop');

    // Multi-tier conifer geometry
    const pineTrunk = new THREE.CylinderGeometry(0.16, 0.32, 4.2, 6);
    pineTrunk.translate(0, 2.1, 0);
    const c1 = new THREE.ConeGeometry(2.3, 4.6, 7); c1.translate(0, 4.8, 0);
    const c2 = new THREE.ConeGeometry(1.75, 4.0, 7); c2.translate(0, 7.2, 0);
    const c3 = new THREE.ConeGeometry(1.1, 3.0, 7); c3.translate(0, 9.4, 0);
    const pineCrown = mergeTwo(mergeTwo(c1, c2), c3);

    // Broadleaf oak geometry
    const oakTrunk = new THREE.CylinderGeometry(0.22, 0.38, 3.6, 7);
    oakTrunk.translate(0, 1.8, 0);
    const oc1 = new THREE.DodecahedronGeometry(2.2, 1); oc1.scale(1.15, 0.85, 1.15); oc1.translate(0, 4.6, 0);
    const oc2 = new THREE.DodecahedronGeometry(1.5, 1); oc2.translate(1.1, 4.1, 0.6);
    const oakCrown = mergeTwo(oc1, oc2);

    // Displaced rock boulder geometry
    const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
      const k = 0.85 + 0.28 * Math.sin(vx * 3.1 + vz * 2.7) * Math.cos(vy * 2.9);
      rp.setXYZ(i, vx * k, vy * k * 0.72, vz * k);
    }
    rockGeo.computeVertexNormals();

    // Deterministic scatter across Redwood Forest, Blackridge slopes, Northern Ridge, Rural farms, City parks
    let s = 51507;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pines = [], oaks = [], rocks = [];

    const isClearZone = (x, z) => {
      // Keep roads, river, airport runway, city buildings, military base, refinery, solar array & harbors clear
      if (x > -95 && x < 395 && z > 248 && z < 388) return true; // Northstar Airport
      if (x > -12 && x < 208 && z > -154 && z < 104) return true; // Central City
      if (x > 356 && x < 595 && z > -198 && z < 48) return true; // Ironport Harbor
      if (x > -520 && x < -320 && z > -55 && z < 135) return true; // Sentinel Military Base
      if (x > 460 && x < 660 && z > -520 && z < -320) return true; // Crimson Oil Refinery
      if (x > -675 && x < -485 && z > -265 && z < -95) return true; // Solar Research Array
      if (x > -825 && x < -645 && z > 140 && z < 300) return true; // Westport Submarine Docks
      if (x > 18 && x < 225 && z > 698 && z < 828) return true; // Southern Resort
      if (Math.hypot(x - 190, z + 565) < 68) return true; // Dam reservoir
      if (Math.hypot(x + 320, z + 420) < 40) return true; // Blackridge Observatory
      if (Math.hypot(x + 40, z + 760) < 34) return true; // Snow Outpost
      if (Math.hypot(x - 820, z - 100) < 42) return true; // Cliff Fortress
      if (queryRiver(x, z).dist < 26) return true;
      const rd = queryRoad(x, z);
      if (rd && rd.edgeDist < 6.5) return true;
      return false;
    };

    const { minX, maxX, minZ, maxZ } = this.terrain.bounds;
    for (let i = 0; i < 6500; i++) {
      const x = minX + 60 + rnd() * (maxX - minX - 120);
      const z = minZ + 60 + rnd() * (maxZ - minZ - 120);
      if (isClearZone(x, z)) continue;

      const y = this.terrain.sampleHeight(x, z);
      if (y < 1.2 || y > 78) continue;
      const nrm = this.terrain.sampleNormal(x, z);
      if (nrm.y < 0.74) {
        if (rnd() < 0.35 && rocks.length < 420) {
          rocks.push({ x, y: y - 0.25, z, scale: 0.75 + rnd() * 2.4, rot: rnd() * Math.PI * 2 });
        }
        continue;
      }

      const inRedwood = Math.hypot(x + 410, z - 420) < 340;
      const inMountain = Math.hypot(x + 350, z + 430) < 310 || Math.hypot(x + 40, z + 760) < 230;
      const inRural = Math.hypot(x - 540, z - 420) < 260;
      const prob = inRedwood ? 0.82 : inMountain ? 0.44 : inRural ? 0.30 : 0.24;
      if (rnd() > prob) continue;

      const scale = (inRedwood ? 0.95 : 0.78) + rnd() * 0.72;
      const rot = rnd() * Math.PI * 2;
      if (inRedwood || inMountain || rnd() < 0.6) {
        if (pines.length < 1100) {
          pines.push({ x, y: y - 0.15, z, scale, rot });
          this.canopies.push({ x, y: y + 4.8 * scale, z, r: 2.35 * scale, rSq: (2.35 * scale) ** 2 });
        }
      } else if (oaks.length < 540) {
        oaks.push({ x, y: y - 0.15, z, scale, rot });
        this.canopies.push({ x, y: y + 4.4 * scale, z, r: 2.45 * scale, rSq: (2.45 * scale) ** 2 });
      }
    }

    for (let i = 0; i < 520 && rocks.length < 480; i++) {
      const x = minX + 70 + rnd() * (maxX - minX - 140);
      const z = minZ + 70 + rnd() * (maxZ - minZ - 140);
      if (isClearZone(x, z)) continue;
      const y = this.terrain.sampleHeight(x, z);
      if (y > -0.2 && (y < 2.6 || y > 28)) {
        rocks.push({ x, y: y - 0.2, z, scale: 0.8 + rnd() * 2.5, rot: rnd() * Math.PI * 2 });
      }
    }

    const addInst = (geo, mat, list, name, castShadow = false, addColliderRadius = 0) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.name = name;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sV = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        v.set(it.x, it.y, it.z);
        q.setFromAxisAngle(up, it.rot);
        sV.setScalar(it.scale);
        m4.compose(v, q, sV);
        mesh.setMatrixAt(i, m4);
        if (addColliderRadius > 0 && this.physics) {
          this.physics.addStaticBox(
            new THREE.Vector3(it.x, it.y + 2.2 * it.scale, it.z),
            new THREE.Vector3(addColliderRadius * it.scale, 2.2 * it.scale, addColliderRadius * it.scale),
            q,
            { surface: addColliderRadius > 0.6 ? 'concrete' : 'wood' },
          );
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.batches.push({ mesh, maxCount: list.length });
    };

    addInst(pineTrunk, matBark, pines, 'veg_pine_trunks', false, 0.32);
    addInst(pineCrown, matPine, pines, 'veg_pine_crowns', true, 0);
    addInst(oakTrunk, matBark, oaks, 'veg_oak_trunks', false, 0.36);
    addInst(oakCrown, matOak, oaks, 'veg_oak_crowns', true, 0);
    addInst(rockGeo, matRock, rocks, 'veg_boulders', false, 0.95);
  }

  setDensity(ratio = 1.0, castTreeShadows = true) {
    const r = Math.max(0.15, Math.min(1.25, ratio));
    for (const b of this.batches) {
      b.mesh.count = Math.max(1, Math.min(b.maxCount, Math.round(b.maxCount * Math.min(1, r))));
      if (b.mesh.name === 'veg_pine_crowns' || b.mesh.name === 'veg_oak_crowns') {
        b.mesh.castShadow = castTreeShadows;
      }
    }
  }

  update(dt, windVec) {
    this.timeUniform.value += dt;
    if (windVec) this.windUniform.value.copy(windVec);
  }

  /** Fast segment-vs-canopy check so AI bots cannot shoot straight through dense forest canopies. */
  isFoliageBlocked(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 1e-4) return false;
    const minX = Math.min(a.x, b.x) - 5, maxX = Math.max(a.x, b.x) + 5;
    const minZ = Math.min(a.z, b.z) - 5, maxZ = Math.max(a.z, b.z) + 5;
    let hits = 0;
    for (let i = 0; i < this.canopies.length; i++) {
      const c = this.canopies[i];
      if (c.x < minX || c.x > maxX || c.z < minZ || c.z > maxZ) continue;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / lenSq));
      const px = a.x + dx * t - c.x;
      const py = a.y + dy * t - c.y;
      const pz = a.z + dz * t - c.z;
      if (px * px + py * py + pz * pz <= c.rSq) {
        if (++hits >= 1) return true;
      }
    }
    return false;
  }
}
