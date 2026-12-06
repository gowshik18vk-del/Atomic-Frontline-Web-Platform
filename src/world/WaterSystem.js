import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';

/**
 * Generates a lightweight 256x256 R8 depth texture from TerrainGenerator so the water shader
 * renders shallow coastal turquoise absorption and animated shoreline foam at near-zero GPU cost.
 */
function buildDepthTexture(terrain, size = 256) {
  const data = new Uint8Array(size * size);
  const { minX, minZ, width, depth, seaLevel } = terrain.bounds;
  for (let iz = 0; iz < size; iz++) {
    const wz = minZ + (iz / (size - 1)) * depth;
    for (let ix = 0; ix < size; ix++) {
      const wx = minX + (ix / (size - 1)) * width;
      const h = terrain.sampleHeight(wx, wz);
      const waterDepth = clamp((seaLevel - h) / 6.0, 0, 1);
      data[iz * size + ix] = Math.round(waterDepth * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Realistic animated water shader with wind-driven wave normals, Schlick Fresnel sky reflection,
 * sun specular glitter, shallow water color absorption, and animated shoreline foam.
 */
export class WaterSystem {
  constructor(terrain, parentGroup) {
    this.terrain = terrain;
    this.seaLevel = terrain.bounds.seaLevel;
    this.depthTex = buildDepthTexture(terrain, 512);

    const b = terrain.bounds;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uQuality: { value: 1 },
        uWind: { value: new THREE.Vector2(1.0, 0.4) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.35, 0.7).normalize() },
        uSunCol: { value: new THREE.Color(1.0, 0.78, 0.55) },
        uSkyCol: { value: new THREE.Color(0.36, 0.48, 0.58) },
        uFogCol: { value: new THREE.Color(0.43, 0.41, 0.39) },
        uFogDensity: { value: 0.0018 },
        uRain: { value: 0.0 },
        uDepthTex: { value: this.depthTex },
        uBoundsMin: { value: new THREE.Vector2(b.minX, b.minZ) },
        uBoundsSize: { value: new THREE.Vector2(b.width, b.depth) },
      },
      vertexShader: /* glsl */`
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform float uQuality;
        uniform vec2 uWind;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uSkyCol;
        uniform vec3 uFogCol;
        uniform float uFogDensity;
        uniform float uRain;
        uniform sampler2D uDepthTex;
        uniform vec2 uBoundsMin;
        uniform vec2 uBoundsSize;
        varying vec3 vWorldPos;

        float wave(vec2 p, vec2 d, float f, float sp) {
          return sin(dot(p, d) * f + uTime * sp);
        }

        vec3 waterNormal(vec2 p) {
          vec2 wdir = normalize(uWind + vec2(0.01));
          float h1 = wave(p, wdir, 0.38, 1.4) * 0.45 + wave(p, vec2(-wdir.y, wdir.x), 0.72, 1.9) * 0.25;
          if (uQuality > 0.5) {
            h1 += wave(p, vec2(0.6, 0.8), 1.65, 2.7) * 0.14 + wave(p, vec2(-0.7, 0.5), 3.1, 3.6) * 0.07;
          }
          float eps = 0.25;
          float hx = wave(p + vec2(eps, 0.0), wdir, 0.38, 1.4) * 0.45 + wave(p + vec2(eps, 0.0), vec2(-wdir.y, wdir.x), 0.72, 1.9) * 0.25;
          float hz = wave(p + vec2(0.0, eps), wdir, 0.38, 1.4) * 0.45 + wave(p + vec2(0.0, eps), vec2(-wdir.y, wdir.x), 0.72, 1.9) * 0.25;
          if (uQuality > 0.5) {
            hx += wave(p + vec2(eps, 0.0), vec2(0.6, 0.8), 1.65, 2.7) * 0.14;
            hz += wave(p + vec2(0.0, eps), vec2(0.6, 0.8), 1.65, 2.7) * 0.14;
          }
          vec3 n = normalize(vec3((h1 - hx) * 0.55, 1.0, (h1 - hz) * 0.55));
          return n;
        }

        void main() {
          vec2 uvMap = clamp((vWorldPos.xz - uBoundsMin) / uBoundsSize, 0.0, 1.0);
          float depthN = texture2D(uDepthTex, uvMap).r;
          // Edges outside the island bounds are deep open sea
          if (vWorldPos.x < uBoundsMin.x || vWorldPos.x > uBoundsMin.x + uBoundsSize.x ||
              vWorldPos.z < uBoundsMin.y || vWorldPos.z > uBoundsMin.y + uBoundsSize.y) {
            depthN = 1.0;
          }

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = waterNormal(vWorldPos.xz);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          fresnel = clamp(0.04 + 0.92 * fresnel, 0.0, 1.0);

          vec3 shallowCol = vec3(0.11, 0.27, 0.28);
          vec3 deepCol = vec3(0.035, 0.10, 0.14);
          vec3 baseCol = mix(shallowCol, deepCol, smoothstep(0.04, 0.55, depthN));

          vec3 R = reflect(-V, N);
          vec3 reflCol = mix(uSkyCol * 0.55, uSkyCol * 1.15, smoothstep(-0.1, 0.6, R.y));
          float sunSpec = pow(max(dot(R, uSunDir), 0.0), uQuality > 0.5 ? 160.0 : 64.0) * (1.2 + uQuality * 0.6);

          vec3 col = mix(baseCol, reflCol, fresnel) + uSunCol * sunSpec;

          // Shoreline & riverbank foam
          if (uQuality > 0.5 && depthN > 0.002 && depthN < 0.24) {
            float shoreWave = sin(depthN * 42.0 - uTime * 2.2) * 0.5 + 0.5;
            float foamMask = (1.0 - smoothstep(0.01, 0.16, depthN)) * (0.45 + 0.55 * shoreWave);
            col = mix(col, vec3(0.76, 0.81, 0.82), foamMask * 0.65);
          }

          // Distance exponential fog + horizon blend matching world atmosphere
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          float edgeFade = smoothstep(1300.0, 2200.0, dist);
          col = mix(col, uFogCol, clamp(max(fogFactor, edgeFade), 0.0, 1.0));

          float alpha = smoothstep(0.0, 0.035, depthN + 0.02);
          gl_FragColor = vec4(col, clamp(0.78 + depthN * 0.22, 0.72, 0.98) * alpha);
        }
      `,
      transparent: true,
      depthWrite: true,
    });

    const oceanGeo = new THREE.PlaneGeometry(5800, 5800, 1, 1);
    oceanGeo.rotateX(-Math.PI / 2);
    this.ocean = new THREE.Mesh(oceanGeo, this.mat);
    this.ocean.position.set(b.centerX, this.seaLevel, b.centerZ);
    this.ocean.name = 'Ashfall_OceanWater';
    this.ocean.receiveShadow = false;
    parentGroup.add(this.ocean);
  }

  update(dt, scene, sunDir, sunCol, skyCol, windVec, rainAmount, quality = 1) {
    const u = this.mat.uniforms;
    u.uTime.value += dt;
    u.uQuality.value = quality;
    if (windVec) u.uWind.value.set(windVec.x, windVec.z);
    if (sunDir) u.uSunDir.value.copy(sunDir);
    if (sunCol) u.uSunCol.value.copy(sunCol);
    if (skyCol) u.uSkyCol.value.copy(skyCol);
    if (scene?.fog) {
      u.uFogCol.value.copy(scene.fog.color);
      u.uFogDensity.value = scene.fog.density || 0.0018;
    }
    u.uRain.value = rainAmount || 0;
  }

  dispose() {
    this.ocean.geometry.dispose();
    this.mat.dispose();
    this.depthTex.dispose();
  }
}
