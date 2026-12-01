import * as THREE from 'three';
import {
  smokeAtlas, glowTex, tracerTex, bulletHoleTextures, bloodTex, scorchTex, muzzleFlashAtlas,
} from './ProcTex.js';
import { G } from '../core/Physics.js';
import { rand } from '../core/MathUtil.js';
import { fxQuality, TEAM_TRACER } from '../config/WeaponFx.js';

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _refl = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion(), _ts = new THREE.Vector3(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _tmid = new THREE.Vector3();

// Per-surface impact look: dust colour/amount, chip colour/count.
const SURF = {
  concrete: { color: [0.72, 0.7, 0.66], chip: [0.42, 0.41, 0.39], puffs: 4, puffSpeed: 1, alpha: 0.32, size: 1, life: 1, grav: 0.15, chips: 5, chipSize: 1 },
  brick: { color: [0.66, 0.46, 0.38], chip: [0.42, 0.22, 0.16], puffs: 4, puffSpeed: 1, alpha: 0.34, size: 1, life: 1, grav: 0.15, chips: 6, chipSize: 1.1 },
  plaster: { color: [0.86, 0.85, 0.82], chip: [0.8, 0.79, 0.76], puffs: 5, puffSpeed: 1.1, alpha: 0.38, size: 1.1, life: 1.1, grav: 0.1, chips: 5, chipSize: 0.9 },
  wood: { color: [0.55, 0.43, 0.3], chip: [0.45, 0.32, 0.2], puffs: 2, puffSpeed: 0.8, alpha: 0.25, size: 0.8, life: 0.8, grav: 0.3, chips: 7, chipSize: 1.3 },
  metal: { color: [0.6, 0.6, 0.6], chip: [0.3, 0.3, 0.3], puffs: 1, puffSpeed: 0.6, alpha: 0.18, size: 0.6, life: 0.6, grav: 0.1, chips: 0, chipSize: 1 },
  dirt: { color: [0.5, 0.42, 0.32], chip: [0.3, 0.24, 0.17], puffs: 4, puffSpeed: 1.2, alpha: 0.42, size: 1.1, life: 1, grav: 0.8, chips: 7, chipSize: 1.2 },
  glass: { color: [0.85, 0.9, 0.92], chip: [0.7, 0.8, 0.85], puffs: 1, puffSpeed: 0.5, alpha: 0.12, size: 0.5, life: 0.5, grav: 0.1, chips: 9, chipSize: 0.8 },
  water: { color: [0.58, 0.7, 0.76], chip: [0.72, 0.82, 0.86], puffs: 6, puffSpeed: 1.4, alpha: 0.5, size: 1.2, life: 0.7, grav: 2.4, chips: 4, chipSize: 0.8 },
  fabric: { color: [0.55, 0.5, 0.42], chip: [0.4, 0.36, 0.3], puffs: 3, puffSpeed: 0.8, alpha: 0.3, size: 0.9, life: 1, grav: 0.4, chips: 2, chipSize: 0.8 },
  foliage: { color: [0.35, 0.42, 0.25], chip: [0.2, 0.3, 0.12], puffs: 2, puffSpeed: 0.6, alpha: 0.2, size: 0.8, life: 0.8, grav: 0.5, chips: 6, chipSize: 1.2 },
};

/**
 * GPU-instanced camera-facing particle system. All per-particle state lives in typed arrays;
 * one draw call per system. Supports atlas frames, rotation, size/alpha over life, gravity, drag,
 * optional velocity-stretched rendering (sparks).
 */
class ParticleSystem {
  constructor(scene, { max = 1500, texture, atlas = 1, blending = THREE.NormalBlending, stretch = false, lit = false, depthWrite = false, softness = 0 }) {
    this.max = max;
    this.count = 0;
    this.atlas = atlas;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.rotV = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.alpha0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.frame = new Float32Array(max);
    this.fadeIn = new Float32Array(max);
    this.collide = new Uint8Array(max);
    this.floor = new Float32Array(max);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage); // size, rot, frame
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iVel', this.aVel);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iMisc', this.aMisc);
    geo.instanceCount = 0;
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
        atlas: { value: atlas },
        stretch: { value: stretch ? 1 : 0 },
        ambient: { value: new THREE.Color(1, 1, 1) },
        fogColor: { value: new THREE.Color() },
        fogDensity: { value: 0 },
      },
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iCol; attribute vec3 iMisc;
        uniform float stretch;
        varying vec2 vUv; varying vec4 vCol; varying float vFog;
        uniform float atlas;
        void main() {
          float size = iMisc.x; float rot = iMisc.y; float frame = iMisc.z;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          vec2 corner = position.xy;
          if (stretch > 0.5) {
            vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
            vec2 d = vv.xy; float l = length(d);
            vec2 dir = l > 1e-4 ? d / l : vec2(0.0, 1.0);
            vec2 perp = vec2(-dir.y, dir.x);
            float len = size + l * 0.03;
            mv.xy += dir * corner.y * len + perp * corner.x * size * 0.35;
          } else {
            float c = cos(rot), s = sin(rot);
            mv.xy += mat2(c, s, -s, c) * corner * size;
          }
          gl_Position = projectionMatrix * mv;
          float fx = mod(frame, atlas), fy = floor(frame / atlas);
          vUv = (uv + vec2(fx, atlas - 1.0 - fy)) / atlas;
          vCol = iCol;
          vFog = -mv.z;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 ambient; uniform vec3 fogColor; uniform float fogDensity;
        varying vec2 vUv; varying vec4 vCol; varying float vFog;
        void main() {
          vec4 t = texture2D(map, vUv);
          vec4 c = vec4(t.rgb * vCol.rgb * ambient, t.a * vCol.a);
          float f = 1.0 - exp(-fogDensity * fogDensity * vFog * vFog);
          c.rgb = mix(c.rgb, fogColor, f * ${lit ? '1.0' : '0.0'});
          if (c.a < 0.003) discard;
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite,
      blending,
    });
    this.lit = lit;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = blending === THREE.AdditiveBlending ? 12 : 10;
    scene.add(this.mesh);
  }

  spawn(o) {
    let i;
    if (this.count < this.max) i = this.count++;
    else i = (Math.random() * this.max) | 0;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx || 0; this.v[i * 3 + 1] = o.vy || 0; this.v[i * 3 + 2] = o.vz || 0;
    this.life[i] = 0;
    this.maxLife[i] = o.life || 1;
    this.size0[i] = o.size0 ?? 0.2;
    this.size1[i] = o.size1 ?? this.size0[i];
    this.rot[i] = o.rot ?? Math.random() * Math.PI * 2;
    this.rotV[i] = o.rotV ?? 0;
    const c = o.color || [1, 1, 1];
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2];
    this.alpha0[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.frame[i] = o.frame ?? ((Math.random() * this.atlas * this.atlas) | 0);
    this.fadeIn[i] = o.fadeIn ?? 0;
    this.collide[i] = o.collide !== undefined && o.collide !== false ? 1 : 0;
    this.floor[i] = typeof o.collide === 'number' ? o.collide : -1e9;
  }

  update(dt, groundY = null) {
    let n = this.count;
    for (let i = 0; i < n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        // Swap-remove.
        n--;
        this._copy(n, i);
        i--;
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.collide[i] && this.p[i * 3 + 1] < this.floor[i]) {
        // Bounce on the floor captured at spawn (cheap, no per-frame raycasts).
        this.p[i * 3 + 1] = this.floor[i];
        this.v[i * 3 + 1] *= -0.3; this.v[i * 3] *= 0.45; this.v[i * 3 + 2] *= 0.45;
        this.rotV[i] *= 0.5;
      }
      this.rot[i] += this.rotV[i] * dt;
    }
    this.count = n;
    const P = this.aPos.array, V = this.aVel.array, C = this.aCol.array, M = this.aMisc.array;
    for (let i = 0; i < n; i++) {
      const t = this.life[i] / this.maxLife[i];
      P[i * 3] = this.p[i * 3]; P[i * 3 + 1] = this.p[i * 3 + 1]; P[i * 3 + 2] = this.p[i * 3 + 2];
      V[i * 3] = this.v[i * 3]; V[i * 3 + 1] = this.v[i * 3 + 1]; V[i * 3 + 2] = this.v[i * 3 + 2];
      C[i * 4] = this.col[i * 4]; C[i * 4 + 1] = this.col[i * 4 + 1]; C[i * 4 + 2] = this.col[i * 4 + 2];
      const fi = this.fadeIn[i] > 0 ? Math.min(1, t / this.fadeIn[i]) : 1;
      C[i * 4 + 3] = this.alpha0[i] * fi * (1 - t) * (1 - t * 0.3);
      M[i * 3] = this.size0[i] + (this.size1[i] - this.size0[i]) * Math.sqrt(t);
      M[i * 3 + 1] = this.rot[i];
      M[i * 3 + 2] = this.frame[i];
    }
    this.geo.instanceCount = n;
    this.aPos.needsUpdate = this.aVel.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    this.aPos.clearUpdateRanges?.();
  }

  _copy(from, to) {
    if (from === to) return;
    for (let k = 0; k < 3; k++) { this.p[to * 3 + k] = this.p[from * 3 + k]; this.v[to * 3 + k] = this.v[from * 3 + k]; }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from]; this.size1[to] = this.size1[from];
    this.rot[to] = this.rot[from]; this.rotV[to] = this.rotV[from];
    this.alpha0[to] = this.alpha0[from]; this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
    this.frame[to] = this.frame[from]; this.fadeIn[to] = this.fadeIn[from]; this.collide[to] = this.collide[from]; this.floor[to] = this.floor[from];
  }
}

/**
 * One-draw-call camera-facing tracer ribbons. A single instanced quad is expanded in the vertex shader
 * around each segment, with a white-hot head and a warm additive tail. Per-shot state lives in typed
 * arrays and the pool never allocates once constructed.
 */
class TracerPool {
  constructor(scene, capacity = 320) {
    this.capacity = capacity;
    this.maxActive = capacity;
    this.count = 0;
    this.next = 0;

    this.origin = new Float32Array(capacity * 3);
    this.dir = new Float32Array(capacity * 3);
    this.len = new Float32Array(capacity);
    this.travel = new Float32Array(capacity);
    this.speed = new Float32Array(capacity);
    this.width = new Float32Array(capacity);
    this.streak = new Float32Array(capacity);
    this.color = new Float32Array(capacity * 3);
    this.maxDist = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);

    this.aA = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aB = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage); // half width, alpha
    geo.setAttribute('iA', this.aA);
    geo.setAttribute('iB', this.aB);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iMisc', this.aMisc);
    geo.instanceCount = 0;
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: /* glsl */`
        attribute vec3 iA; attribute vec3 iB; attribute vec4 iCol; attribute vec2 iMisc;
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          vec3 seg = iB - iA;
          float len = length(seg);
          vec3 dir = len > 1e-5 ? seg / len : vec3(0.0, 0.0, -1.0);
          vec3 centre = mix(iA, iB, position.x);
          vec3 toCam = normalize(cameraPosition - centre);
          vec3 side = cross(dir, toCam);
          float sideLen = length(side);
          side = sideLen > 1e-5 ? side / sideLen : vec3(1.0, 0.0, 0.0);
          vec3 p = centre + side * position.y * iMisc.x;
          vUv = uv;
          vCol = iCol;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          float edge = pow(max(0.0, 1.0 - abs(vUv.y * 2.0 - 1.0)), 1.7);
          float head = smoothstep(0.02, 0.98, vUv.x);
          vec3 col = mix(vCol.rgb, vec3(1.0), pow(head, 5.0) * 0.92);
          float glow = edge * (0.3 + 0.7 * head);
          gl_FragColor = vec4(col * glow * vCol.a * 3.4, 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.mesh.name = 'tracerPool';
    scene.add(this.mesh);
  }

  setMax(n) {
    this.maxActive = Math.max(1, Math.min(this.capacity, n | 0));
    if (this.next >= this.maxActive) this.next = 0;
    for (let i = this.maxActive; i < this.capacity; i++) this.active[i] = 0;
  }

  spawn(from, to, { color = null, width = 0.055, streak = 4.5, speed = 340, maxDist = 300 } = {}) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.25) return;
    let slot = -1;
    for (let k = 0; k < this.maxActive; k++) {
      const i = (this.next + k) % this.maxActive;
      if (!this.active[i]) { slot = i; break; }
    }
    if (slot < 0) slot = this.next; // hard cap: recycle the oldest slot
    this.next = (slot + 1) % this.maxActive;
    const o = slot * 3;
    this.origin[o] = from.x; this.origin[o + 1] = from.y; this.origin[o + 2] = from.z;
    this.dir[o] = dx / len; this.dir[o + 1] = dy / len; this.dir[o + 2] = dz / len;
    this.len[slot] = len;
    this.travel[slot] = 0;
    this.speed[slot] = speed;
    this.streak[slot] = Math.min(len, streak);
    this.width[slot] = width;
    this.maxDist[slot] = maxDist;
    const c = color || [1.0, 0.66, 0.24];
    this.color[o] = c[0]; this.color[o + 1] = c[1]; this.color[o + 2] = c[2];
    this.active[slot] = 1;
  }

  update(dt, camera) {
    const A = this.aA.array, B = this.aB.array, C = this.aCol.array, M = this.aMisc.array;
    const cam = camera.position;
    let n = 0;
    for (let i = 0; i < this.maxActive; i++) {
      if (!this.active[i]) continue;
      this.travel[i] += this.speed[i] * dt;
      const L = this.len[i], S = this.streak[i];
      const head = Math.min(this.travel[i], L);
      const tail = Math.max(0, this.travel[i] - S);
      if (tail >= L || head - tail < 0.02) { this.active[i] = 0; continue; }
      const o = i * 3;
      const ox = this.origin[o], oy = this.origin[o + 1], oz = this.origin[o + 2];
      const dx = this.dir[o], dy = this.dir[o + 1], dz = this.dir[o + 2];
      const mx = ox + dx * (head + tail) * 0.5;
      const my = oy + dy * (head + tail) * 0.5;
      const mz = oz + dz * (head + tail) * 0.5;
      const dist = Math.hypot(mx - cam.x, my - cam.y, mz - cam.z);
      if (dist > this.maxDist[i]) { this.active[i] = 0; continue; }
      // Fade in when the streak leaves the muzzle and out as its tail catches the impact point.
      const inA = Math.min(1, tail / 0.45);
      const outA = Math.min(1, (L - tail) / Math.min(S, 1.4));
      const alpha = Math.max(0, Math.min(inA, outA));
      if (alpha <= 0.001) { this.active[i] = 0; continue; }
      const q = n * 3;
      A[q] = ox + dx * tail; A[q + 1] = oy + dy * tail; A[q + 2] = oz + dz * tail;
      B[q] = ox + dx * head; B[q + 1] = oy + dy * head; B[q + 2] = oz + dz * head;
      const cq = n * 4;
      C[cq] = this.color[o]; C[cq + 1] = this.color[o + 1]; C[cq + 2] = this.color[o + 2]; C[cq + 3] = alpha;
      M[n * 2] = this.width[i] * 0.5 * (1 + Math.min(1.4, dist * 0.02)); // slightly thicker near the camera
      M[n * 2 + 1] = alpha;
      n++;
    }
    this.count = n;
    this.geo.instanceCount = n;
    this.aA.needsUpdate = this.aB.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
  }
}

/** Ring-buffer of oriented decal quads (instanced) – cheap bullet holes / scorch. */
class DecalPool {
  constructor(scene, material, max = 200, sizeRange = [0.08, 0.12], atlas = 1) {
    this.capacity = max;
    this.maxActive = max;
    this.next = 0;
    this.atlas = atlas;
    this.life = 22;
    this.age = new Float32Array(max);
    this.alive = new Uint8Array(max);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('iFade', this.fade);
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.sizeRange = sizeRange;
    const frames = atlas > 1 ? new THREE.InstancedBufferAttribute(new Float32Array(max), 1) : null;
    if (frames) { this.frames = frames; geo.setAttribute('iFrame', frames); }
    material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float iFade;\nvarying float vDecalFade;\n' + (atlas > 1 ? 'attribute float iFrame;' : ''))
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vDecalFade = iFade;
          ${atlas > 1 ? `
          float fx = mod(iFrame, ${atlas.toFixed(1)}); float fy = floor(iFrame / ${atlas.toFixed(1)});
          #ifdef USE_MAP
            vMapUv = (vMapUv + vec2(fx, fy)) / ${atlas.toFixed(1)};
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = (vNormalMapUv + vec2(fx, fy)) / ${atlas.toFixed(1)};
          #endif` : ''}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDecalFade;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= vDecalFade;');
    };
    material.customProgramCacheKey = () => `decalFade${atlas}`;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
  }

  setMax(n) {
    this.maxActive = Math.max(1, Math.min(this.capacity, n | 0));
    if (this.next >= this.maxActive) this.next = 0;
    if (this.mesh.count > this.maxActive) this.mesh.count = this.maxActive;
    for (let i = this.maxActive; i < this.capacity; i++) this.alive[i] = 0;
  }

  add(point, normal, size) {
    const s = size ?? rand(this.sizeRange[0], this.sizeRange[1]);
    this._q.setFromUnitVectors(this._z, normal);
    const spin = new THREE.Quaternion().setFromAxisAngle(this._z, Math.random() * Math.PI * 2);
    this._q.multiply(spin);
    this._s.set(s, s, s);
    _o.copy(point).addScaledVector(normal, 0.004 + Math.random() * 0.002);
    this._m.compose(_o, this._q, this._s);
    const i = this.next;
    this.mesh.setMatrixAt(i, this._m);
    this.age[i] = 0; this.alive[i] = 1;
    this.fade.array[i] = 1;
    if (this.frames) { this.frames.array[i] = (Math.random() * this.atlas * this.atlas) | 0; this.frames.needsUpdate = true; }
    this.next = (this.next + 1) % this.maxActive;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }

  update(dt) {
    if (!this.mesh.count) return;
    let dirty = false;
    for (let i = 0; i < this.mesh.count; i++) {
      if (!this.alive[i]) continue;
      this.age[i] += dt;
      const t = this.age[i];
      const f = t < this.life * 0.72 ? 1 : Math.max(0, 1 - (t - this.life * 0.72) / (this.life * 0.28));
      this.fade.array[i] = f;
      dirty = true;
      if (f <= 0) this.alive[i] = 0;
    }
    if (dirty) this.fade.needsUpdate = true;
  }
}

/** Brass / hull casings with cheap custom physics, pooled instanced meshes (no per-shot allocation). */
class ShellPool {
  constructor(scene, physics, audio, max = 120) {
    this.physics = physics;
    this.audio = audio;
    this.capacity = max;
    this.maxActive = max;
    const geo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 8);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.28 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.items = new Array(max);
    for (let i = 0; i < max; i++) {
      this.items[i] = {
        active: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), rv: new THREE.Vector3(),
        life: 0, bounces: 0, rest: false, scale: 1,
      };
    }
    this.max = max;
    this.next = 0;
    this.activeCount = 0;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
    this._hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  }

  setMax(n) {
    this.maxActive = Math.max(1, Math.min(this.capacity, n | 0));
    if (this.next >= this.maxActive) this.next = 0;
    for (let i = this.maxActive; i < this.capacity; i++) {
      const s = this.items[i];
      if (s.active) { s.active = false; this.mesh.setMatrixAt(i, this._hidden); }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  spawn(pos, vel, big = false) {
    const i = this.next;
    this.next = (this.next + 1) % this.maxActive;
    const s = this.items[i];
    s.active = true;
    s.p.copy(pos);
    s.v.copy(vel);
    s.r.set(Math.random() * 6, Math.random() * 6, 0);
    s.rv.set(rand(-25, 25), rand(-25, 25), rand(-25, 25));
    s.life = 0; s.bounces = 0; s.rest = false; s.scale = big ? 1.6 : 1;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }

  update(dt) {
    let active = 0;
    for (let i = 0; i < this.maxActive; i++) {
      const s = this.items[i];
      if (!s.active) { this.mesh.setMatrixAt(i, this._hidden); continue; }
      s.life += dt;
      if (s.life > 5) {
        s.active = false;
        this.mesh.setMatrixAt(i, this._hidden);
        continue;
      }
      active++;
      if (!s.rest) {
        s.v.y -= 9.81 * dt;
        _o.copy(s.v).multiplyScalar(dt);
        const len = _o.length();
        if (len > 1e-5) {
          const hit = this.physics.raycast(s.p, _d.copy(_o).divideScalar(len), len + 0.01, G.WORLD);
          if (hit) {
            s.p.copy(hit.point).addScaledVector(hit.normal, 0.005);
            const vn = hit.normal.multiplyScalar(s.v.dot(hit.normal));
            s.v.sub(vn).multiplyScalar(0.55).addScaledVector(vn, -0.35);
            s.rv.multiplyScalar(0.6);
            if (s.bounces < 3 && vn.length() > 0.6) this.audio.click('shell', s.p, 0.5 / (1 + s.bounces));
            s.bounces++;
            if (s.v.length() < 0.25 && hit.normal.y > 0.6) { s.rest = true; s.r.x = 0; s.r.z = 0; }
          } else s.p.add(_o);
        }
        s.r.addScaledVector(s.rv, dt);
      }
      this._e.set(s.r.x, s.r.y, s.r.z);
      this._q.setFromEuler(this._e);
      // Shrink out over the last 0.8 s instead of popping.
      const fade = Math.min(1, (5 - s.life) / 0.8);
      this._s.setScalar(s.scale * fade);
      this._m.compose(s.p, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.activeCount = active;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Effects {
  constructor(game) {
    this.game = game;
    const scene = game.renderer.scene;
    this.scene = scene;
    this.smokeTex = smokeAtlas();
    this.glow = glowTex();

<<<<<<< HEAD
    this.smoke = new ParticleSystem(scene, { max: 600, texture: this.smokeTex, atlas: 4, lit: true });
    this.dust = new ParticleSystem(scene, { max: 600, texture: this.smokeTex, atlas: 4, lit: true });
    this.sparks = new ParticleSystem(scene, { max: 500, texture: this.glow, blending: THREE.AdditiveBlending, stretch: true });
    this.flashes = new ParticleSystem(scene, { max: 96, texture: muzzleFlashAtlas(), atlas: 2, blending: THREE.AdditiveBlending });
    this.debris = new ParticleSystem(scene, { max: 300, texture: this.glow, lit: true });
    this.blood = new ParticleSystem(scene, { max: 100, texture: this.smokeTex, atlas: 4 });
    this.fire = new ParticleSystem(scene, { max: 250, texture: this.smokeTex, atlas: 4, blending: THREE.AdditiveBlending });
    this.heat = new ParticleSystem(scene, { max: 80, texture: this.smokeTex, atlas: 4, blending: THREE.AdditiveBlending });
=======
    this.smoke = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true });
    this.dust = new ParticleSystem(scene, { max: 900, texture: this.smokeTex, atlas: 4, lit: true });
    this.sparks = new ParticleSystem(scene, { max: 800, texture: this.glow, blending: THREE.AdditiveBlending, stretch: true });
    this.flashes = new ParticleSystem(scene, { max: 96, texture: muzzleFlashAtlas(), atlas: 2, blending: THREE.AdditiveBlending });
    this.debris = new ParticleSystem(scene, { max: 500, texture: this.glow, lit: true });
    this.blood = new ParticleSystem(scene, { max: 200, texture: this.smokeTex, atlas: 4 });
    this.fire = new ParticleSystem(scene, { max: 400, texture: this.smokeTex, atlas: 4, blending: THREE.AdditiveBlending });
    this.heat = new ParticleSystem(scene, { max: 120, texture: this.smokeTex, atlas: 4, blending: THREE.AdditiveBlending });
>>>>>>> 401b1dd (Update Atomic Frontline)

    // Tracers: one instanced ribbon pool, one shader, hard cap 320.
    this.tracerTex = tracerTex();
    this.tracers = new TracerPool(scene, 320);

    // Decals.
    const holeC = bulletHoleTextures('concrete'), holeM = bulletHoleTextures('metal'), holeW = bulletHoleTextures('wood');
    const decalMat = (t, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1.5, 1.5), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: rough, metalness: metal,
    });
    this.decals = {
      concrete: new DecalPool(scene, decalMat(holeC), 150, [0.07, 0.11], 2),
      metal: new DecalPool(scene, decalMat(holeM, 0.4, 0.8), 80, [0.04, 0.06], 2),
      wood: new DecalPool(scene, decalMat(holeW), 80, [0.05, 0.08], 2),
      blood: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: bloodTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.3,
      }), 0, [0.4, 0.9]),
      scorch: new DecalPool(scene, new THREE.MeshStandardMaterial({
        map: scorchTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1,
      }), 15, [2.5, 3.5]),
    };
    // The blood decal pool is disabled (0) but the class clamps to at least one instance; keep it empty/drawn zero.
    this.decals.blood.mesh.count = 0;
<<<<<<< HEAD
    this.shells = new ShellPool(scene, game.physics, game.audio, 100);
=======
    this.shells = new ShellPool(scene, game.physics, game.audio, 140);
>>>>>>> 401b1dd (Update Atomic Frontline)

    // Pool of point lights for muzzle flashes / explosions (fixed count to avoid shader recompiles).
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 9, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push({ light: l, life: 0, max: 1, intensity: 0 });
    }
    this.nextLight = 0;
    this.activeLights = 4;

    this.q = fxQuality(game.settings);
    this.particleScale = 1;
    this.smokeScale = 1;
    this.intensity = 1;
    this.applySettings();
  }

  /** Re-read the Visual Effects quality + toggles (live, no shader rebuild). */
  applySettings() {
    const s = this.game.settings || {};
    const q = this.q = fxQuality(s);
    this.particleScale = q.particles;
    this.smokeScale = q.smoke;
    this.intensity = Math.max(0, Math.min(1.5, s.fxIntensity ?? 1));
    this.activeLights = Math.min(this.lights.length, q.lights);
    this.tracers?.setMax(q.tracers);
    const n = q.decals;
    this.decals?.concrete.setMax(Math.round(n * 0.55));
    this.decals?.metal.setMax(Math.round(n * 0.2));
    this.decals?.wood.setMax(Math.round(n * 0.2));
    this.decals?.scorch.setMax(Math.round(n * 0.05));
    this.decals?.blood.setMax(0);
    this.shells?.setMax(q.casings);
    for (let i = this.activeLights; i < this.lights.length; i++) this.lights[i].light.intensity = 0;
  }

  get tracerCount() { return this.tracers.count; }

  stats() {
    const particles = this.smoke.count + this.dust.count + this.sparks.count + this.flashes.count
      + this.debris.count + this.blood.count + this.fire.count + this.heat.count;
    const decals = this.decals.concrete.mesh.count + this.decals.metal.mesh.count + this.decals.wood.mesh.count + this.decals.scorch.mesh.count;
    return {
      tracers: this.tracers.count,
      particles,
      decals,
      casings: this.shells.activeCount,
      lights: this.activeLights,
      quality: this.q.name,
    };
  }

  flashLight(pos, intensity = 30, dur = 0.06, color = 0xffaa55, range = 9) {
    if (!this.activeLights) return;
    const L = this.lights[this.nextLight % this.activeLights];
    this.nextLight = (this.nextLight + 1) % this.activeLights;
    L.light.position.copy(pos);
    L.light.color.set(color);
    L.light.distance = range;
    L.life = 0; L.max = dur; L.intensity = intensity;
    L.light.intensity = intensity;
  }

  /**
   * World-space muzzle flash (player, bots, remote players). Sprites are distance-culled at 150 m;
   * the point light only runs for the player and nearby shooters so it never lights a whole firefight.
   */
  muzzleFlash(pos, dir, scale = 1, suppressed = false, fx = null) {
    const s = this.game.settings || {};
    if (s.fxMuzzle === false) return;
    const flashScale = scale * (fx?.flash ?? 1);
    const camPos = this.game.renderer.camera.position;
    const dist = pos.distanceTo(camPos);
    if (dist > 150) return;
    const dur = fx?.flashDur ?? [0.04, 0.065];
    if (!suppressed) {
      const sprites = Math.max(1, this.q.flashSprites);
      for (let k = 0; k < sprites; k++) {
        const sc = flashScale * (k === 0 ? 1 : 0.6) * (0.8 + Math.random() * 0.45);
        this.flashes.spawn({
          x: pos.x + dir.x * 0.34 + rand(-0.04, 0.04), y: pos.y + dir.y * 0.34 + rand(-0.04, 0.04), z: pos.z + dir.z * 0.34 + rand(-0.04, 0.04),
          life: rand(dur[0], dur[1]), size0: 0.36 * sc, size1: 0.52 * sc,
          color: [3.2, 2.5, 1.7], rotV: rand(-6, 6),
        });
      }
      if (dist < 28) {
        this.flashLight(_o.copy(pos).addScaledVector(dir, 0.28), (fx?.light ?? 18) * this.q.lightScale, 0.055, 0xffb066, fx?.lightRange ?? 9);
      }
    } else {
      // Suppressed: tiny flash, no light.
      this.flashes.spawn({ x: pos.x + dir.x * 0.2, y: pos.y + dir.y * 0.2, z: pos.z + dir.z * 0.2, life: 0.035, size0: 0.1 * flashScale, size1: 0.04, color: [1.6, 1.2, 0.8] });
    }
    // Barrel smoke wisp, denser on the heavier classes.
    const puffs = Math.round((suppressed ? 2 : 1) * this.smokeScale);
    for (let i = 0; i < puffs; i++) {
      this.smoke.spawn({
        x: pos.x + dir.x * 0.15, y: pos.y + dir.y * 0.15, z: pos.z + dir.z * 0.15,
        vx: dir.x * rand(0.5, 1.6) + rand(-0.25, 0.25), vy: dir.y * 1.1 + rand(0.15, 0.5), vz: dir.z * rand(0.5, 1.6) + rand(-0.25, 0.25),
        life: rand(0.55, 1.15), size0: 0.06, size1: 0.42, alpha: 0.13, drag: 2.6, gravity: -0.35, color: [0.9, 0.9, 0.9],
      });
    }
    // Sniper: a visible smoke ring / air ripple.
    if (fx?.trail) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.dust.spawn({
          x: pos.x + dir.x * 0.45 + Math.cos(a) * 0.12, y: pos.y + dir.y * 0.45 + Math.sin(a) * 0.12, z: pos.z + dir.z * 0.45,
          vx: Math.cos(a) * rand(1.2, 2.4) + dir.x * 2, vy: Math.sin(a) * rand(0.6, 1.4), vz: Math.sin(a) * rand(1.2, 2.4) + dir.z * 2,
          life: rand(0.25, 0.5), size0: 0.1, size1: 0.55, alpha: 0.22, color: [0.82, 0.8, 0.78], drag: 4,
        });
      }
    }
  }

  /** Lingering barrel heat/smoke after a long string. */
  barrelHeat(pos, dir, shotIndex, fx = null) {
    if (this.game.settings?.fxMuzzle === false) return;
    if (!fx) return;
    const every = fx.cls === 'LMG' ? 3 : 6;
    if (shotIndex % every !== 0) return;
    this.smoke.spawn({
      x: pos.x, y: pos.y + 0.03, z: pos.z,
      vx: dir.x * 0.3 + rand(-0.1, 0.1), vy: rand(0.25, 0.55), vz: dir.z * 0.3 + rand(-0.1, 0.1),
      life: rand(0.9, 1.6), size0: 0.05, size1: rand(0.3, 0.5), alpha: 0.1 * this.smokeScale, drag: 2.2,
      color: [0.92, 0.92, 0.94],
    });
    if (this.heat && Math.random() < 0.4) {
      this.heat.spawn({
        x: pos.x + dir.x * 0.18, y: pos.y + dir.y * 0.18, z: pos.z + dir.z * 0.18,
        life: 0.18, size0: 0.08, size1: 0.24, alpha: 0.08, color: [1.0, 0.7, 0.35], drag: 3,
      });
    }
  }

  /** Third-person shot package: flash, casing and smoke from the shooter's weapon. */
  thirdPersonShot(pos, dir, stats, fx, { friendly = false } = {}) {
    const camPos = this.game.renderer.camera.position;
    const dist = pos.distanceTo(camPos);
    this.muzzleFlash(pos, dir, stats?.pellets > 1 ? 1.4 : 1, !!stats?.suppressed, fx);
    if (this.game.settings?.fxCasings !== false && fx && fx.casing !== 'none' && dist < 55) this.ejectCasing(pos, dir, fx, false);
    this.barrelHeat(pos, dir, (this.game.time * 10) | 0, fx);
    return { friendly, dist };
  }

  /** World-space casing ejection (third person / remote). */
  ejectCasing(pos, dir, fx, big = false) {
    if (this.game.settings?.fxCasings === false) return;
    const side = _ta.set(dir.z, 0, -dir.x);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    side.normalize();
    const vel = _tb.copy(side).multiplyScalar(rand(2.2, 3.6))
      .add(_tc.set(0, 1, 0).multiplyScalar(rand(1.2, 2.2)))
      .addScaledVector(dir, rand(-0.7, 0.4));
    this.shells.spawn(pos, vel, big || fx?.casing === 'shell');
  }

  tracer(from, to, opts = {}) {
    if (this.game.settings?.fxTracers === false) return;
    if (typeof opts === 'number') opts = { speed: opts }; // legacy (from, to, speed, width)
    let color = opts.color || [1.0, 0.66, 0.24];
    if (this.game.settings?.fxTeamColors && opts.friendly !== undefined) {
      color = opts.friendly ? TEAM_TRACER.friendly.color : TEAM_TRACER.enemy.color;
    }
    this.tracers.spawn(from, to, {
      color, width: opts.width ?? 0.055, streak: opts.streak ?? 4.5,
      speed: opts.speed ?? 340, maxDist: opts.maxDist ?? 300,
    });
  }

  /** Floor height under a point (one raycast per effect, used for debris bounce). */
  _floorAt(p) {
    _o.set(p.x, p.y + 0.05, p.z);
    const hit = this.game.physics.raycast(_o, _down, 6, G.WORLD);
    return hit ? hit.point.y + 0.01 : p.y - 6;
  }

  impact(point, normal, surface = 'concrete', dir = null) {
    const n = normal;
    const p = point;
    const refl = _refl.copy(dir ?? n);
    if (dir) refl.reflect(n);
    const ps = this.particleScale;
    if (surface === 'flesh') {
      // Stylised, age-appropriate hit puff (no blood): a warm kinetic flash + neutral dust.
      this.flashes.spawn({ x: p.x, y: p.y, z: p.z, life: 0.05, size0: 0.16, size1: 0.04, color: [2.6, 2.1, 1.4] });
<<<<<<< HEAD
      for (let i = 0; i < Math.max(1, Math.round(2 * ps)); i++) {
=======
      for (let i = 0; i < Math.max(1, Math.round(4 * ps)); i++) {
>>>>>>> 401b1dd (Update Atomic Frontline)
        this.sparks.spawn({
          x: p.x, y: p.y, z: p.z,
          vx: (dir?.x ?? 0) * rand(1, 3) + rand(-1, 1), vy: rand(0, 2), vz: (dir?.z ?? 0) * rand(1, 3) + rand(-1, 1),
          life: rand(0.18, 0.35), size0: 0.012, alpha: 0.9, color: [2.2, 1.8, 1.1], gravity: 2, drag: 3,
        });
      }
<<<<<<< HEAD
      for (let i = 0; i < Math.max(1, Math.round(2 * ps)); i++) {
=======
      for (let i = 0; i < Math.max(1, Math.round(3 * ps)); i++) {
>>>>>>> 401b1dd (Update Atomic Frontline)
        this.dust.spawn({
          x: p.x, y: p.y, z: p.z, vx: rand(-0.4, 0.4), vy: rand(0, 0.6), vz: rand(-0.4, 0.4),
          life: rand(0.3, 0.55), size0: 0.05, size1: 0.28, alpha: 0.22, color: [0.72, 0.7, 0.66], drag: 4,
        });
      }
      return;
    }
    const C = SURF[surface] || SURF.concrete;
    const decal = this.decals[surface] || this.decals.concrete;
    if (surface === 'glass') {
      decal.add(p, n, 0.05);
<<<<<<< HEAD
      for (let i = 0; i < Math.max(2, Math.round(5 * ps)); i++) {
=======
      for (let i = 0; i < Math.max(2, Math.round(9 * ps)); i++) {
>>>>>>> 401b1dd (Update Atomic Frontline)
        this.debris.spawn({
          x: p.x, y: p.y, z: p.z, vx: refl.x * rand(1, 3) + rand(-1.4, 1.4), vy: rand(0.2, 2.4), vz: refl.z * rand(1, 3) + rand(-1.4, 1.4),
          life: rand(0.5, 1.1), size0: rand(0.01, 0.02), alpha: 0.9, color: [0.82, 0.9, 0.94], gravity: 9.8, drag: 0.5, collide: this._floorAt(p),
        });
      }
    } else if (surface !== 'dirt' && surface !== 'water' && surface !== 'foliage' && surface !== 'fabric') {
      decal.add(p, n);
    } else if (surface === 'dirt') this.decals.concrete.add(p, n, 0.05);

    const floor = n.y > 0.7 ? p.y + 0.01 : this._floorAt(p);
<<<<<<< HEAD
    const puffs = Math.max(1, Math.round(C.puffs * ps * 0.6));
=======
    const puffs = Math.max(1, Math.round(C.puffs * ps));
>>>>>>> 401b1dd (Update Atomic Frontline)
    for (let i = 0; i < puffs; i++) {
      const s = rand(0.6, 2.4) * C.puffSpeed;
      this.dust.spawn({
        x: p.x + n.x * 0.04, y: p.y + n.y * 0.04, z: p.z + n.z * 0.04,
        vx: n.x * s + refl.x * 0.6 + rand(-0.35, 0.35), vy: n.y * s + rand(0, 0.45), vz: n.z * s + refl.z * 0.6 + rand(-0.35, 0.35),
        life: rand(0.7, 1.6) * C.life, size0: 0.05, size1: rand(0.35, 0.7) * C.size, alpha: C.alpha * this.smokeScale, color: C.color, drag: 4, gravity: C.grav,
      });
    }
    if (surface === 'dirt' || surface === 'foliage') {
<<<<<<< HEAD
      for (let i = 0; i < Math.max(1, Math.round(2 * ps)); i++) this.dust.spawn({ x: p.x, y: p.y + 0.02, z: p.z, vx: rand(-0.4, 0.4), vy: rand(2, 4), vz: rand(-0.4, 0.4), life: rand(0.5, 0.9), size0: 0.06, size1: 0.35, alpha: 0.5, color: C.color, drag: 3, gravity: 5 });
    }
    if (surface === 'water') {
      for (let i = 0; i < Math.max(2, Math.round(6 * ps)); i++) {
=======
      for (let i = 0; i < Math.max(1, Math.round(3 * ps)); i++) this.dust.spawn({ x: p.x, y: p.y + 0.02, z: p.z, vx: rand(-0.4, 0.4), vy: rand(2, 4), vz: rand(-0.4, 0.4), life: rand(0.5, 0.9), size0: 0.06, size1: 0.35, alpha: 0.5, color: C.color, drag: 3, gravity: 5 });
    }
    if (surface === 'water') {
      for (let i = 0; i < Math.max(2, Math.round(10 * ps)); i++) {
>>>>>>> 401b1dd (Update Atomic Frontline)
        this.dust.spawn({
          x: p.x, y: p.y, z: p.z, vx: rand(-1.2, 1.2), vy: rand(1.8, 4.5), vz: rand(-1.2, 1.2),
          life: rand(0.35, 0.7), size0: 0.05, size1: 0.22, alpha: 0.55, color: [0.7, 0.8, 0.86], drag: 2.5, gravity: 9.8,
        });
      }
    }
<<<<<<< HEAD
    const chips = Math.max(0, Math.round(C.chips * ps * 0.6));
=======
    const chips = Math.max(0, Math.round(C.chips * ps));
>>>>>>> 401b1dd (Update Atomic Frontline)
    for (let i = 0; i < chips; i++) {
      const s = rand(1.5, 4.5);
      this.debris.spawn({
        x: p.x + n.x * 0.02, y: p.y + n.y * 0.02, z: p.z + n.z * 0.02,
        vx: n.x * s + rand(-1.4, 1.4), vy: n.y * s + rand(0.6, 2.6), vz: n.z * s + rand(-1.4, 1.4),
        life: rand(0.6, 1.3), size0: rand(0.01, 0.022) * C.chipSize, alpha: 1, color: C.chip, gravity: 9.8, drag: 0.6, collide: floor,
      });
    }
<<<<<<< HEAD
    const sparkBase = surface === 'metal' ? 5 + ((Math.random() * 4) | 0) : (surface === 'concrete' || surface === 'brick') && Math.random() < 0.2 ? 2 : 0;
=======
    const sparkBase = surface === 'metal' ? 8 + ((Math.random() * 6) | 0) : (surface === 'concrete' || surface === 'brick') && Math.random() < 0.3 ? 3 : 0;
>>>>>>> 401b1dd (Update Atomic Frontline)
    const sparks = Math.round(sparkBase * ps);
    for (let i = 0; i < sparks; i++) {
      const s = rand(3, 10);
      _d.set(refl.x + rand(-0.7, 0.7), refl.y + rand(-0.3, 0.8), refl.z + rand(-0.7, 0.7)).normalize();
      this.sparks.spawn({
        x: p.x, y: p.y, z: p.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s,
        life: rand(0.12, 0.4), size0: 0.01, alpha: 1, color: [4, 2.3, 0.9], gravity: 9.8, drag: 1.5, collide: floor,
      });
    }
    if (surface === 'metal' || surface === 'concrete' || surface === 'brick') {
      this.flashes.spawn({ x: p.x + n.x * 0.03, y: p.y + n.y * 0.03, z: p.z + n.z * 0.03, life: 0.045, size0: surface === 'metal' ? 0.16 : 0.1, size1: 0.05, color: surface === 'metal' ? [3, 2.4, 1.6] : [1.4, 1.2, 1] });
    }
    if (surface === 'metal') {
      this.flashLight(_o.copy(p).addScaledVector(n, 0.1), 3, 0.04, 0xffbb66, 2);
      // Occasional ricochet streak along the reflected direction.
      if (this.game.settings?.fxTracers !== false && Math.random() < 0.35) {
        _ta.copy(p).addScaledVector(refl, rand(3, 8));
        this.tracer(p, _ta, { color: [1.0, 0.55, 0.18], width: 0.024, streak: 1.6, speed: 300, maxDist: 40 });
      }
    }
  }

  explosion(pos) {
    const floor = this._floorAt(pos);
    this.flashLight(_o.copy(pos).setY(pos.y + 0.6), 520, 0.3, 0xff8a3a, 28);
    // Core flash.
    this.flashes.spawn({ x: pos.x, y: pos.y + 0.5, z: pos.z, life: 0.12, size0: 3.2, size1: 4.5, color: [4, 3, 2] });
    // Fireball: fast-expanding, short-lived additive puffs.
    for (let i = 0; i < 26; i++) {
      _d.set(rand(-1, 1), rand(0.15, 1.3), rand(-1, 1)).normalize();
      const s = rand(2, 9);
      this.fire.spawn({ x: pos.x, y: pos.y + 0.3, z: pos.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s, life: rand(0.18, 0.5), size0: 0.7, size1: rand(1.8, 2.8), alpha: 0.9, color: [3, 1.4, 0.45], drag: 5 });
    }
    // Dark column + lingering smoke.
    for (let i = 0; i < 22; i++) {
      _d.set(rand(-1, 1), rand(0.4, 1.6), rand(-1, 1)).normalize();
      const s = rand(1, 4.5);
      this.smoke.spawn({ x: pos.x, y: pos.y + 0.5, z: pos.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s, life: rand(3.5, 7), size0: 1, size1: rand(4, 6.5), alpha: 0.42, color: [0.2, 0.19, 0.18], drag: 1.7, gravity: -0.22, fadeIn: 0.04 });
    }
    // Ground dust ring rolling outward.
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rand(-0.1, 0.1), s = rand(5, 9);
      this.dust.spawn({ x: pos.x, y: floor + 0.25, z: pos.z, vx: Math.cos(a) * s, vy: rand(0.2, 0.8), vz: Math.sin(a) * s, life: rand(1.6, 2.6), size0: 0.6, size1: rand(2, 3), alpha: 0.4, color: [0.55, 0.5, 0.43], drag: 2.6 });
    }
    // Dirt chunks + sparks.
    for (let i = 0; i < 26; i++) {
      _d.set(rand(-1, 1), rand(0.5, 2), rand(-1, 1)).normalize();
      const s = rand(4, 12);
      this.debris.spawn({ x: pos.x, y: pos.y + 0.2, z: pos.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s, life: rand(0.9, 1.8), size0: rand(0.025, 0.06), alpha: 1, color: [0.16, 0.14, 0.12], gravity: 9.8, drag: 0.3, collide: floor });
    }
    for (let i = 0; i < 36; i++) {
      _d.set(rand(-1, 1), rand(0.2, 1.5), rand(-1, 1)).normalize();
      const s = rand(6, 20);
      this.sparks.spawn({ x: pos.x, y: pos.y + 0.2, z: pos.z, vx: _d.x * s, vy: _d.y * s, vz: _d.z * s, life: rand(0.3, 1.0), size0: 0.02, color: [4, 2, 0.6], gravity: 9.8, drag: 0.8, collide: floor });
    }
    const hit = this.game.physics.raycast(_o.copy(pos).setY(pos.y + 0.5), _down, 2, G.WORLD);
    if (hit) this.decals.scorch.add(hit.point, hit.normal);
  }

  update(dt, camera) {
    // Particle lighting tint follows scene ambience a bit.
    const fog = this.scene.fog;
    for (const sys of [this.smoke, this.dust, this.debris]) {
      if (fog) { sys.mat.uniforms.fogColor.value.copy(fog.color); sys.mat.uniforms.fogDensity.value = fog.density ?? 0; }
    }
    const groundY = null;
    this.smoke.update(dt); this.dust.update(dt); this.sparks.update(dt, groundY); this.flashes.update(dt);
    this.debris.update(dt); this.blood.update(dt); this.fire.update(dt); this.heat.update(dt);
    this.shells.update(dt);
    for (const d of Object.values(this.decals)) d.update(dt);

    for (const L of this.lights) {
      if (L.light.intensity <= 0) continue;
      L.life += dt;
      L.light.intensity = L.life >= L.max ? 0 : L.intensity * (1 - L.life / L.max);
    }

    this.tracers.update(dt, camera);
  }
}
