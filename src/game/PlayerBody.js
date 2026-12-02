import * as THREE from 'three';
import { damp } from '../core/MathUtil.js';

/**
 * Full-body awareness for the first-person player: the bots' character rig (same mesh, same
 * retargeted clips and gait-phase locomotion) placed under the camera. Everything above the chest
 * is discarded in the colour pass (per-fragment world-height clip), so looking down shows legs,
 * hips and belly but never the inside of the head; the shadow pass uses the unclipped full body,
 * so the player casts a complete, correctly animated shadow.
 */
export class PlayerBody {
  constructor(game) {
    this.game = game;
    const ch = game.charTemplate.instance(0);
    ch._lodInterval = () => 0; // always full rate (it's right under the camera)
    ch.footLock = false; // bot foot-lock IK off: the player actor carries no airborne state
    this.ch = ch;
    this.clipY = { value: 1e9 };
    const patched = new Map();
    ch.root.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const patch = (m) => {
        if (!m || m.isMeshDepthMaterial || m.isMeshDistanceMaterial) return m;
        if (patched.has(m)) return patched.get(m);
        const c = m.clone();
        const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
        c.onBeforeCompile = (sh, r) => {
          prev?.call(c, sh, r);
          sh.uniforms.pbClipY = this.clipY;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vPBWorldY;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvPBWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float pbClipY; varying float vPBWorldY;')
            .replace('void main() {', 'void main() {\n  if (vPBWorldY > pbClipY) discard;');
        };
        c.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|pbclip';
        patched.set(m, c);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(patch) : patch(o.material);
    });
    game.renderer.scene.add(ch.root);
    this.actor = {
      alive: true, position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0,
      crouch: 0, jumpY: 0, weapon: null, game, aimUp: false,
    };
    this.crouch = 0;
  }

  update(dt) {
    const g = this.game, p = g.player, ch = this.ch;
    const show = !!(p.alive && g.started);
    ch.root.visible = show;
    if (!show) return;
    const a = this.actor;
    const ad = g.airdrop;
    const inserting = !!ad?.active && ad.phase !== 'landing';
    // Stand the body a little behind the eye so looking straight down frames the feet, not the
    // chest (and the clipped edge never comes near the near plane).
    const back = 0.1;
    a.position.set(p.position.x + Math.sin(p.yaw) * back, p.position.y, p.position.z + Math.cos(p.yaw) * back);
    if (inserting) a.velocity.set(0, 0, 0);
    else a.velocity.set(p.velocity.x, 0, p.velocity.z);
    a.yaw = p.yaw;
    a.pitch = 0;
    this.crouch = damp(this.crouch, inserting || p.crouching || p.sliding || p.mantle ? 1 : 0, 10, dt);
    a.crouch = inserting ? 0 : this.crouch;
    // Airborne pose: the character rig's jump layer gives a spread, unsupported silhouette. A
    // parachuting soldier also keeps both arms away from the weapon while the canopy is out.
    a.jumpY = inserting ? 0.18 : 0;
    a.aimUp = !inserting;
    a.weapon = g.currentWeapon;
    // During insertion the FULL body is visible (boarding view / third-person skydive); the normal
    // first-person chest clip returns only after touchdown.
    this.clipY.value = inserting ? 1e9 : p.position.y + p.eyeHeight.x - 0.48;
    ch.update(dt, a);
  }
}
