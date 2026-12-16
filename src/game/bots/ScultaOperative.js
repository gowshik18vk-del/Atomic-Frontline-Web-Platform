import * as THREE from 'three';
import { clamp, damp, DEG } from '../../core/MathUtil.js';
import { rigidLodTemplate, addMergedShadowProxy } from '../../render/Lod.js';
import { POSES } from '../weapons/GunModels.js';
import { applyWeaponSkin } from '../Progression.js';
import { BotRagdoll } from './BotRagdoll.js';

/**
 * Joint pivot coordinates in model space (Y-up, +Z forward, 1.80 m standing height).
 * Matches `operative_sculta.glb` part bounds.
 */
const JOINTS = {
  hips: [0, 0.92, 0],
  torso: [0, 1.02, 0],
  head: [0, 1.48, 0],
  arm_l: [-0.225, 1.39, 0],
  forearm_l: [-0.235, 1.13, 0],
  hand_l: [-0.235, 0.89, 0],
  arm_r: [0.225, 1.39, 0],
  forearm_r: [0.235, 1.13, 0],
  hand_r: [0.235, 0.89, 0],
  thigh_l: [-0.10, 0.88, 0],
  shin_l: [-0.098, 0.48, 0],
  boot_l: [-0.10, 0.11, 0],
  thigh_r: [0.10, 0.88, 0],
  shin_r: [0.098, 0.48, 0],
  boot_r: [0.10, 0.11, 0],
};

function makePivot(name, worldPos, parent) {
  const g = new THREE.Group();
  g.name = `pivot_${name}`;
  const pPos = new THREE.Vector3();
  parent.getWorldPosition(pPos);
  g.position.set(worldPos[0] - pPos.x, worldPos[1] - pPos.y, worldPos[2] - pPos.z);
  parent.add(g);
  g.updateMatrixWorld(true);
  return g;
}

function attachPart(mesh, pivot, worldPos) {
  if (!mesh) return;
  mesh.position.set(-worldPos[0], -worldPos[1], -worldPos[2]);
  mesh.rotation.set(0, 0, 0);
  mesh.scale.set(1, 1, 1);
  pivot.add(mesh);
}

/**
 * Builds an articulated hierarchical rig from the 15 named parts of `operative_sculta.glb`.
 */
export function buildScultaOperativeRig(gltfScene, team = 'friendly') {
  const root = new THREE.Group();
  root.name = 'sculta_operative_root';

  const parts = {};
  gltfScene.traverse((o) => {
    if (o.isMesh || o.isGroup) {
      const key = (o.name || '').replace(/\.\d+$/, '');
      if (JOINTS[key] && !parts[key]) parts[key] = o;
    }
  });

  // Clone meshes cleanly so each bot instance has independent materials/transforms
  const cloned = {};
  for (const [k, src] of Object.entries(parts)) {
    const c = src.clone(true);
    c.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.material = m.material.clone();
        if (team === 'enemy' && m.material.name !== 'optic_glow') {
          if (m.material.name === 'bdu_fabric') m.material.color.setRGB(0.16, 0.14, 0.15);
          else if (m.material.name === 'ceramic_armor') m.material.color.setRGB(0.20, 0.17, 0.18);
        } else if (team === 'enemy' && m.material.name === 'optic_glow') {
          m.material.color.setRGB(0.95, 0.25, 0.15);
          m.material.emissive.setRGB(0.85, 0.15, 0.08);
        }
      }
    });
    cloned[k] = c;
  }

  root.updateMatrixWorld(true);

  const hips = makePivot('hips', JOINTS.hips, root);
  attachPart(cloned.hips, hips, JOINTS.hips);

  const torso = makePivot('torso', JOINTS.torso, hips);
  attachPart(cloned.torso, torso, JOINTS.torso);

  const head = makePivot('head', JOINTS.head, torso);
  attachPart(cloned.head, head, JOINTS.head);

  const armL = makePivot('arm_l', JOINTS.arm_l, torso);
  attachPart(cloned.arm_l, armL, JOINTS.arm_l);
  const forearmL = makePivot('forearm_l', JOINTS.forearm_l, armL);
  attachPart(cloned.forearm_l, forearmL, JOINTS.forearm_l);
  const handL = makePivot('hand_l', JOINTS.hand_l, forearmL);
  attachPart(cloned.hand_l, handL, JOINTS.hand_l);

  const armR = makePivot('arm_r', JOINTS.arm_r, torso);
  attachPart(cloned.arm_r, armR, JOINTS.arm_r);
  const forearmR = makePivot('forearm_r', JOINTS.forearm_r, armR);
  attachPart(cloned.forearm_r, forearmR, JOINTS.forearm_r);
  const handR = makePivot('hand_r', JOINTS.hand_r, forearmR);
  attachPart(cloned.hand_r, handR, JOINTS.hand_r);

  const thighL = makePivot('thigh_l', JOINTS.thigh_l, hips);
  attachPart(cloned.thigh_l, thighL, JOINTS.thigh_l);
  const shinL = makePivot('shin_l', JOINTS.shin_l, thighL);
  attachPart(cloned.shin_l, shinL, JOINTS.shin_l);
  const bootL = makePivot('boot_l', JOINTS.boot_l, shinL);
  attachPart(cloned.boot_l, bootL, JOINTS.boot_l);

  const thighR = makePivot('thigh_r', JOINTS.thigh_r, hips);
  attachPart(cloned.thigh_r, thighR, JOINTS.thigh_r);
  const shinR = makePivot('shin_r', JOINTS.shin_r, thighR);
  attachPart(cloned.shin_r, shinR, JOINTS.shin_r);
  const bootR = makePivot('boot_r', JOINTS.boot_r, shinR);
  attachPart(cloned.boot_r, bootR, JOINTS.boot_r);

  // Team armband on left upper arm for instant friend/foe readability
  const bandMat = new THREE.MeshStandardMaterial({
    color: team === 'friendly' ? 0x22c55e : 0xef4444,
    emissive: team === 'friendly' ? 0x16a34a : 0xdc2626,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.045, 16), bandMat);
  band.position.set(0, -0.11, 0);
  armL.add(band);

  return {
    root,
    pivots: {
      hips, torso, head,
      armL, forearmL, handL,
      armR, forearmR, handR,
      thighL, shinL, bootL,
      thighR, shinR, bootR,
    },
    baseHipsY: JOINTS.hips[1],
  };
}

/**
 * Biomechanical procedural locomotion solver (Idle / Walk / Run).
 * - Walk: inverted-pendulum hip rise at mid-stance, heel-strike knee bend, swing toe clearance, ankle roll.
 * - Run: forward athletic lean, flight-phase compression hip bob, heel-to-butt knee flexion, counter-arm drive.
 */
export class OperativeGaitAnimator {
  constructor(rig) {
    this.rig = rig;
    this.phase = 0;
    this.idleTime = 0;
    this.runBlend = 0;
    this.moveBlend = 0;
  }

  /**
   * @param {number} dt      delta seconds
   * @param {number} speed   ground speed in m/s (0 = idle, ~1.6 = walk, ~4.5+ = run)
   * @param {number} crouch  0..1 crouch factor
   * @param {number} aimPitch radians
   * @param {boolean} backward true if backpedaling
   */
  update(dt, speed, crouch = 0, aimPitch = 0, backward = false) {
    const p = this.rig.pivots;
    const sp = Math.max(0, speed);
    const targetMove = clamp((sp - 0.12) / 0.45, 0, 1);
    const targetRun = clamp((sp - 2.3) / 1.4, 0, 1);
    this.moveBlend = damp(this.moveBlend, targetMove, 10, dt);
    this.runBlend = damp(this.runBlend, targetRun, 8, dt);

    const m = this.moveBlend;
    const r = this.runBlend;
    const w = 1 - r;

    // Stride-matched phase advance so feet never skate
    const stride = THREE.MathUtils.lerp(1.38, 2.55, r);
    if (m > 0.01) {
      this.phase += ((sp / stride) * Math.PI * 2 * dt) * (backward ? -1 : 1);
      this.phase %= Math.PI * 2;
      if (this.phase < 0) this.phase += Math.PI * 2;
    }
    this.idleTime += dt;

    const ph = this.phase;
    const phR = ph + Math.PI;

    // --- 1. Hips: vertical bob + lateral weight shift + pelvic yaw/roll ---
    // Walk: highest at mid-stance (-cos(2*ph)), Run: lowest at mid-stance absorption (+cos(2*ph))
    const walkBob = -Math.cos(ph * 2) * 0.022 * w;
    const runBob = Math.cos(ph * 2) * 0.042 * r;
    const idleBreath = Math.sin(this.idleTime * 2.1) * 0.005 * (1 - m);
    const crouchDrop = crouch * 0.34;
    p.hips.position.y = this.rig.baseHipsY + (walkBob + runBob) * m + idleBreath - crouchDrop;
    p.hips.position.x = Math.sin(ph) * (0.018 * w + 0.012 * r) * m;

    const pelvicYaw = Math.sin(ph) * (0.09 * w + 0.16 * r) * m;
    const pelvicRoll = Math.cos(ph) * (0.04 * w + 0.06 * r) * m;
    p.hips.rotation.set(crouch * 0.18, pelvicYaw, pelvicRoll);

    // --- 2. Torso & Head: forward lean + counter-rotation ---
    const fwdLean = (0.04 * w + 0.24 * r) * m + crouch * 0.22;
    const chestCounterYaw = -pelvicYaw * 0.65;
    p.torso.rotation.set(fwdLean, chestCounterYaw, -pelvicRoll * 0.45);
    p.head.rotation.set(-fwdLean * 0.55 + clamp(aimPitch, -0.5, 0.5), -chestCounterYaw * 0.35, 0);

    // --- 3. Legs (Left & Right, 180\u00b0 out of phase) ---
    this._solveLeg(p.thighL, p.shinL, p.bootL, ph, m, r, crouch);
    this._solveLeg(p.thighR, p.shinR, p.bootR, phR, m, r, crouch);

    // --- 4. Arms: tactical ready/sprint swing ---
    const armSwingL = Math.sin(phR) * (0.32 * w + 0.72 * r) * m;
    const armSwingR = Math.sin(ph) * (0.28 * w + 0.65 * r) * m;
    const idleElbow = -0.35 * (1 - m);

    p.armL.rotation.set(armSwingL - 0.12 * m, 0, -0.08 - 0.04 * r);
    p.forearmL.rotation.set(idleElbow - (0.55 * w + 1.15 * r) * m - Math.max(0, -Math.sin(phR)) * 0.25 * r, 0, 0);
    p.handL.rotation.set(0, 0, 0);

    p.armR.rotation.set(armSwingR - 0.15 * m, 0, 0.08 + 0.04 * r);
    p.forearmR.rotation.set(idleElbow - (0.65 * w + 1.25 * r) * m - Math.max(0, -Math.sin(ph)) * 0.25 * r, 0, 0);
    p.handR.rotation.set(0, 0, 0);
  }

  _solveLeg(thigh, shin, boot, ph, m, r, crouch) {
    const w = 1 - r;
    // Swing forward is negative X rotation
    const hipSwing = -Math.sin(ph) * (0.42 * w + 0.78 * r) * m;
    // Knee bends backward (positive X rotation) during swing phase (cos(ph) < 0 -> swing)
    const swingLift = Math.max(0, -Math.cos(ph));
    const impactBend = Math.max(0, Math.sin(ph)) * (0.18 * w + 0.30 * r);
    const kneeBend = (swingLift * (0.85 * w + 1.42 * r) + impactBend) * m + crouch * 0.75;

    // Ankle: dorsiflex at heel strike, plantarflex at toe-off
    const anklePitch = (-Math.sin(ph) * (0.22 * w + 0.35 * r) - swingLift * 0.15) * m - crouch * 0.35;

    thigh.rotation.set(hipSwing - crouch * 0.45, 0, 0);
    shin.rotation.set(kneeBend, 0, 0);
    boot.rotation.set(anklePitch, 0, 0);
  }
}


const _hbV = new THREE.Vector3();
const _hbV2 = new THREE.Vector3();

export class ScultaCharacterTemplate {
  constructor(gltf, gunModels) {
    this.gltf = gltf;
    this.scene = gltf.scene;
    this.gunModels = gunModels;
    this.camera = null;
  }

  instance(team) {
    return new ScultaCharacter(this, team);
  }
}

export class ScultaCharacter {
  constructor(tpl, team) {
    this.tpl = tpl;
    this.team = team;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';

    const side = team === 0 ? 'friendly' : 'enemy';
    this.rig = buildScultaOperativeRig(tpl.scene, side);
    this.model = this.rig.root;
    // glTF faces +Z; game yaw 0 looks toward -Z
    this.model.rotation.y = Math.PI;
    this.root.add(this.model);

    this.gait = new OperativeGaitAnimator(this.rig);
    this.ragdoll = null;
    this.weaponObj = null;
    this.weaponId = null;
    this.weaponSkinId = null;
    this.muzzleObj = null;
    this.fireKick = 0;
    this.hitJerk = 0;
    this._lastHitImpulse = null;
    this._frame = 0;
    this._hbFrame = -1;
    this._hb = null;
  }

  attachWeapon(bot) {
    const id = bot.weapon.id;
    const skin = bot.isPlayer ? bot.game?.progression?.equippedSkinFor(id) : null;
    if (this.weaponId === id && this.weaponSkinId === skin && this.weaponObj) return;
    if (this.weaponObj) this.weaponObj.parent?.remove(this.weaponObj);
    this.weaponObj = null;
    this.muzzleObj = null;
    this.weaponId = id;
    this.weaponSkinId = skin;

    const src = this.tpl.gunModels?.src?.[bot.weapon.stats.model];
    if (!src) return;
    const gun = rigidLodTemplate(src, 3000, 0.006, /^(SpareMagazine|Magazine)$/).clone(true);
    if (skin) applyWeaponSkin(gun, skin);
    gun.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = !o.isSkinnedMesh; } });
    const spare = gun.getObjectByName('SpareMagazine');
    if (spare) spare.visible = false;
    addMergedShadowProxy(gun, 600);

    const s = 0.47;
    const wrap = new THREE.Group();
    wrap.add(gun);
    gun.scale.setScalar(s);
    const pose = POSES[bot.weapon.stats.pose] || POSES.m4a1;
    const gp = pose.primary;
    gun.position.set(-gp[0] * s, -gp[1] * s, -gp[2] * s);
    this.weaponObj = wrap;
    this.muzzleObj = gun.getObjectByName('MuzzleDeviceTip') || gun.getObjectByName('MuzzleSocket') || null;
    if (!this.muzzleObj) {
      wrap.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(gun);
      const m = new THREE.Object3D();
      m.position.set(0, 0.03 / s, bb.min.z / s);
      gun.add(m);
      this.muzzleObj = m;
    }
    // Mount weapon to right hand pivot (rotated so gun points forward along +Z in model space)
    wrap.position.set(0, -0.04, 0.06);
    wrap.rotation.set(0, Math.PI, 0);
    this.rig.pivots.handR.add(wrap);
  }

  onFire() {
    this.fireKick = 1;
  }

  onHit(bot, info) {
    this.hitJerk = 1;
    if (info?.dir) {
      this._lastHitImpulse = info.dir.clone().normalize();
    }
  }

  update(dt, bot) {
    this._frame++;
    if (!bot.alive && !bot.downed) {
      if (!this.ragdoll && bot.game?.physics) {
        this.ragdoll = new BotRagdoll(bot.game.physics, this.rig, bot.position, bot.yaw, this._lastHitImpulse);
      }
      if (this.ragdoll) {
        this.ragdoll.sync(dt, this.root);
      } else {
        this.root.position.copy(bot.position);
        this.root.rotation.set(-Math.PI * 0.48, bot.yaw, 0);
      }
      return;
    }

    if (this.ragdoll) {
      this.ragdoll.dispose();
      this.ragdoll = null;
      this.root.quaternion.identity();
    }

    const groundY = bot.game?.level?.sampleGround?.(bot.position.x, bot.position.z)?.height;
    const baseY = Number.isFinite(groundY) && Math.abs(groundY - bot.position.y) < 0.45 ? groundY : bot.position.y;
    this.root.position.set(bot.position.x, baseY + (bot.jumpY || 0), bot.position.z);
    this.root.rotation.set(0, bot.yaw, 0);

    const sp = Math.hypot(bot.velocity.x, bot.velocity.z);
    const fwdX = -Math.sin(bot.yaw);
    const fwdZ = -Math.cos(bot.yaw);
    const backward = sp > 0.3 && (bot.velocity.x * fwdX + bot.velocity.z * fwdZ) < -0.2;
    const crouch = bot.downed ? 0.85 : (bot.crouch || 0);

    this.fireKick = Math.max(0, this.fireKick - dt * 10);
    this.hitJerk = Math.max(0, this.hitJerk - dt * 6);
    const aimPitch = (bot.aimPitch || 0) + this.fireKick * 0.04 - this.hitJerk * 0.08;

    this.gait.update(dt, sp, crouch, aimPitch, backward);

    if (this.weaponObj) {
      this.weaponObj.rotation.x = clamp(-aimPitch * 0.65, -0.6, 0.6);
    }
  }

  hitboxes() {
    if (this._hbFrame === this._frame && this._hb) return this._hb;
    this._hbFrame = this._frame;
    this.root.updateMatrixWorld(true);
    if (!this._hb) {
      const mk = (part, r, mult) => ({ part, a: new THREE.Vector3(), b: new THREE.Vector3(), r, mult });
      this._hb = [
        mk('head', 0.14, 1.5),
        mk('torso', 0.22, 1.0),
        mk('legs', 0.10, 0.85),
        mk('legs', 0.10, 0.85),
        mk('arms', 0.07, 0.85),
        mk('arms', 0.07, 0.85),
      ];
    }
    const p = this.rig.pivots;
    const wp = (obj, out) => out.setFromMatrixPosition(obj.matrixWorld);
    const hb = this._hb;

    wp(p.head, _hbV);
    hb[0].a.copy(_hbV).add(_hbV2.set(0, 0.05, 0));
    hb[0].b.copy(_hbV).add(_hbV2.set(0, 0.24, 0));

    wp(p.hips, hb[1].a);
    wp(p.head, hb[1].b);
    hb[1].b.y -= 0.05;

    wp(p.thighL, hb[2].a);
    wp(p.bootL, hb[2].b);
    wp(p.thighR, hb[3].a);
    wp(p.bootR, hb[3].b);

    wp(p.armL, hb[4].a);
    wp(p.handL, hb[4].b);
    wp(p.armR, hb[5].a);
    wp(p.handR, hb[5].b);
    return hb;
  }

  dispose() {
    this.ragdoll?.dispose();
    this.ragdoll = null;
  }
}
