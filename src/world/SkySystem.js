import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';

/**
 * Dynamic atmospheric sky, procedural FBM cloud layer, stars, and day/night cycle
 * for large open-world Battle Royale maps (Ashfall Island & Airdrop Warzone).
 */
export class SkySystem {
  constructor(scene) {
    this.scene = scene;
    // Start at golden-hour late afternoon (~16:45) and progress smoothly (1 full cycle ~12 minutes)
    this.timeOfDay = 0.70; // 0..1 (0.25 = sunrise, 0.5 = noon, 0.75 = sunset, 0.0 = midnight)
    this.cycleSpeed = 1 / 720;
    this.sunDir = new THREE.Vector3(0.45, 0.3, 0.84).normalize();
    this.sunColor = new THREE.Color(0xf0c496);
    this.skyColor = new THREE.Color(0x6d849a);
    this.fogColor = new THREE.Color(0x6f6a66);
    this.cloudCoverage = 0.48;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uSunCol: { value: this.sunColor.clone() },
        uZenithCol: { value: new THREE.Color(0x284361) },
        uHorizonCol: { value: new THREE.Color(0x7c746e) },
        uCloudCover: { value: this.cloudCoverage },
        uCloudQuality: { value: 1 },
        uNightK: { value: 0 },
        uRain: { value: 0 },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uZenithCol;
        uniform vec3 uHorizonCol;
        uniform float uCloudCover;
        uniform float uCloudQuality;
        uniform float uNightK;
        uniform float uRain;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);

          // Rayleigh-like zenith to horizon gradient
          vec3 sky = mix(uHorizonCol, uZenithCol, pow(h, 0.52));

          // Sun glow & disc
          float sunDot = max(dot(d, uSunDir), 0.0);
          sky += uSunCol * (pow(sunDot, 12.0) * 0.38 + pow(sunDot, 280.0) * 1.4);

          // Faint stars at night
          if (uNightK > 0.05 && d.y > 0.08) {
            float st = hash(floor(d.xz / max(0.15, d.y) * 180.0));
            float star = step(0.9965, st) * smoothstep(0.08, 0.35, d.y) * uNightK;
            sky += vec3(0.85, 0.9, 1.0) * star * 0.9;
          }

          // Volumetric-look animated FBM cloud layer fading seamlessly into the atmospheric horizon
          if (d.y > 0.0 && uCloudQuality >= 0.0) {
            vec2 uv = d.xz / (d.y + 0.22) * 1.15 + vec2(uTime * 0.011, uTime * 0.004);
            float n = uCloudQuality > 0.5 ? fbm(uv) : noise(uv * 1.5);
            float cov = clamp(uCloudCover + uRain * 0.25, 0.15, 0.85);
            float cloud = smoothstep(1.0 - cov, 1.0 - cov + 0.35, n);
            float horizonFade = smoothstep(0.0, 0.22, d.y);
            cloud *= horizonFade;
            float lit = 0.55 + 0.45 * clamp(dot(normalize(d + vec3(0.0, 0.35, 0.0)), uSunDir), 0.0, 1.0);
            vec3 cloudBase = mix(uHorizonCol * 0.94, vec3(0.90, 0.91, 0.94) * (1.0 - uNightK * 0.78), lit);
            cloudBase += uSunCol * pow(sunDot, 8.0) * 0.32;
            cloudBase = mix(uHorizonCol, cloudBase, horizonFade);
            sky = mix(sky, cloudBase, cloud * 0.68);
          }

          // Ground horizon darkening below y = 0
          if (d.y < 0.0) {
            sky = mix(uHorizonCol, uHorizonCol * 0.38, smoothstep(0.0, -0.15, d.y));
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1450, 32, 20), this.mat);
    this.mesh.name = 'Ashfall_DynamicSky';
    this.mesh.renderOrder = -2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  setVisible(vis) {
    this.mesh.visible = vis;
  }

  update(dt, camera, level, rainAmount = 0, cloudQuality = 1, renderer = null) {
    if (!this.mesh.visible) return;
    if (camera) {
      this.mesh.position.set(camera.position.x, 0, camera.position.z);
      const targetScale = Math.max(0.75, (camera.far * 0.8) / 1450);
      this.mesh.scale.setScalar(targetScale);
    }
    this.mat.uniforms.uTime.value += dt;
    this.mat.uniforms.uCloudQuality.value = cloudQuality;
    this.mat.uniforms.uRain.value = rainAmount;

    this.timeOfDay = (this.timeOfDay + dt * this.cycleSpeed) % 1;
    const sunAngle = (this.timeOfDay - 0.25) * Math.PI * 2; // 0 at sunrise, PI/2 at noon, PI at sunset
    const el = Math.sin(sunAngle);
    const az = -0.55 + Math.cos(sunAngle) * 0.85;
    const clampedEl = Math.max(el, 0.14); // keep directional shadow sun slightly above horizon or switch to moonlight
    this.sunDir.set(Math.cos(az) * Math.cos(clampedEl), Math.sin(clampedEl), Math.sin(az) * Math.cos(clampedEl)).normalize();

    const dayK = clamp((el + 0.12) / 0.45, 0, 1);
    const goldenK = clamp(1 - Math.abs(el - 0.18) / 0.28, 0, 1) * (1 - rainAmount * 0.5);
    const nightK = clamp(1 - (el + 0.15) / 0.25, 0, 1);

    // Atmospheric palette (restrained military realism, zero neon)
    const zenithDay = new THREE.Color(0x2e4e72);
    const zenithGold = new THREE.Color(0x283649);
    const zenithNight = new THREE.Color(0x0b121c);
    const zenith = zenithNight.clone().lerp(zenithDay, dayK).lerp(zenithGold, goldenK * 0.6);

    const horDay = new THREE.Color(0x8899a8);
    const horGold = new THREE.Color(0x8f745c);
    const horNight = new THREE.Color(0x161f2b);
    const horizon = horNight.clone().lerp(horDay, dayK).lerp(horGold, goldenK * 0.72);
    if (rainAmount > 0.1) {
      zenith.lerp(new THREE.Color(0x3a4046), rainAmount * 0.45);
      horizon.lerp(new THREE.Color(0x565a5e), rainAmount * 0.5);
    }

    this.sunColor.setHex(0xe8eef5)
      .lerp(new THREE.Color(0xffb474), goldenK * 0.85)
      .lerp(new THREE.Color(0x7088b0), nightK);
    this.skyColor.copy(horizon);
    this.fogColor.copy(horizon);

    const u = this.mat.uniforms;
    u.uSunDir.value.copy(this.sunDir);
    u.uSunCol.value.copy(this.sunColor);
    u.uZenithCol.value.copy(zenith);
    u.uHorizonCol.value.copy(horizon);
    u.uNightK.value = nightK;

    if (level) {
      level.sunDir = this.sunDir.clone();
      if (level.sun) {
        level.sun.color.copy(this.sunColor);
        level.sun.intensity = THREE.MathUtils.lerp(0.85, 3.6, dayK) * (1 - rainAmount * 0.3);
      }
      if (level.hemi) {
        level.hemi.color.copy(zenith).lerp(new THREE.Color(0x9ab0c4), 0.35);
        level.hemi.groundColor.setHex(0x3e3a34).multiplyScalar(0.35 + 0.65 * dayK);
        level.hemi.intensity = THREE.MathUtils.lerp(0.24, 0.44, dayK);
      }
    }
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.fogColor);
    }
    if (this.scene.background?.isColor) {
      this.scene.background.copy(this.fogColor);
    }
    renderer?.setSun?.(this.sunDir, this.sunColor);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
