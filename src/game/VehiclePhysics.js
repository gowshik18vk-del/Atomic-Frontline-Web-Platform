import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';
import { G } from '../core/Physics.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * 4x4 Tactical Recon Vehicle with fixed-timestep (60 Hz) 4-wheel raycast spring-damper
 * suspension, Ackermann steering, tire grip/drift physics, water buoyancy, and 3D PBR mesh.
 */
export class TacticalVehicle {
  static FIXED_DT = 1 / 60;

  constructor(game, spawnPos, yaw = 0) {
    this.game = game;
    this.scene = game.renderer.scene;

    this.mass = 1650;
    this.inertia = new THREE.Vector3(2400, 3200, 1200);
    this.position = spawnPos.clone();
    this.velocity = new THREE.Vector3();
    this.orientation = new THREE.Quaternion().setFromAxisAngle(_up, yaw);
    this.angularVelocity = new THREE.Vector3();

    this.wheelBase = 2.8;
    this.trackWidth = 1.75;
    this.wheelRadius = 0.42;
    this.restLength = 0.42;
    this.springK = 28500;
    this.damperK = 4800;

    this.wheels = [
      { local: new THREE.Vector3(-0.92, 0.45, -1.42), front: true, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(0.92, 0.45, -1.42), front: true, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(-0.92, 0.45, 1.38), front: false, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(0.92, 0.45, 1.38), front: false, comp: 0, spin: 0, steer: 0, grounded: false },
    ];

    this.steerAngle = 0;
    this.speed = 0;
    this.driver = null;
    this._accum = 0;
    this._buildMesh();
    this.syncMesh();
  }

  _buildMesh() {
    const root = new THREE.Group();
    root.name = 'Tactical_4x4';

    const mats = this.game.materials;
    const matBody = new THREE.MeshStandardMaterial({ color: 0x4b5340, roughness: 0.62, metalness: 0.34 });
    const matTrim = new THREE.MeshStandardMaterial({ color: 0x1d2022, roughness: 0.58, metalness: 0.55 });
    const matGlass = new THREE.MeshStandardMaterial({ color: 0x17242b, roughness: 0.1, metalness: 0.9 });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.88, metalness: 0.08 });
    mats?.applyUnify?.(matBody, 'prop');
    mats?.applyUnify?.(matTrim, 'prop');

    const chassis = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = cast;
      m.receiveShadow = true;
      chassis.add(m);
      return m;
    };

    // Lower tub + hood + cabin + rear utility bed + rollbar
    add(new THREE.BoxGeometry(1.92, 0.58, 4.35), matBody, 0, 0.62, 0);
    add(new THREE.BoxGeometry(1.82, 0.38, 1.45), matBody, 0, 0.92, -1.35);
    add(new THREE.BoxGeometry(1.76, 0.68, 1.65), matBody, 0, 1.24, 0.12);
    add(new THREE.PlaneGeometry(1.56, 0.58), matGlass, 0, 1.28, -0.72, -0.35, 0, 0, false);
    add(new THREE.BoxGeometry(1.98, 0.22, 0.26), matTrim, 0, 0.55, -2.22); // Front bullbar
    add(new THREE.BoxGeometry(1.98, 0.22, 0.22), matTrim, 0, 0.55, 2.22);  // Rear bumper
    // Spare tire on tailgate
    const spareGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 14);
    spareGeo.rotateX(Math.PI / 2);
    add(spareGeo, matTire, 0, 0.95, 2.24, 0, 0, 0, false);

    // Headlights
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
    for (const s of [-0.68, 0.68]) {
      add(new THREE.BoxGeometry(0.24, 0.14, 0.06), hlMat, s, 0.85, -2.18, 0, 0, 0, false);
    }

    root.add(chassis);
    this.chassis = chassis;

    // 4 Independent Wheel Assemblies
    const tireGeo = new THREE.CylinderGeometry(this.wheelRadius, this.wheelRadius, 0.28, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.30, 10);
    rimGeo.rotateZ(Math.PI / 2);

    this.wheelMeshes = [];
    for (const w of this.wheels) {
      const steerGrp = new THREE.Group();
      steerGrp.position.copy(w.local);
      const spinGrp = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, matTire);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, matTrim);
      spinGrp.add(tire, rim);
      steerGrp.add(spinGrp);
      root.add(steerGrp);
      this.wheelMeshes.push({ steerGrp, spinGrp });
    }

    this.root = root;
    this.scene.add(root);
  }

  setVisible(vis) {
    if (this.root) this.root.visible = vis;
  }

  enter(player) {
    this.driver = player;
    player.deploymentState = 'vehicle';
    player.grounded = false;
  }

  exit() {
    if (!this.driver) return;
    const p = this.driver;
    this.driver = null;
    const side = new THREE.Vector3(-1.95, 0.35, 0).applyQuaternion(this.orientation).add(this.position);
    const g = this.game.level?.sampleGround?.(side.x, side.z);
    if (g) side.y = Math.max(side.y, g.height + 0.05);
    p.position.copy(side);
    p.velocity.set(0, 0, 0);
    p.deploymentState = 'on-foot';
    p.grounded = true;
    p._syncBody?.();
  }

  update(dt, inp) {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this._accum += clampedDt;
    const h = TacticalVehicle.FIXED_DT;
    let steps = 0;

    let throttle = 0, steer = 0, brake = false;
    if (this.driver && inp) {
      throttle = (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0);
      steer = (inp.is('left') ? 1 : 0) - (inp.is('right') ? 1 : 0);
      brake = inp.is('jump');
    } else {
      brake = true;
    }

    while (this._accum >= h && steps < 8) {
      this._substep(h, throttle, steer, brake);
      this._accum -= h;
      steps++;
    }

    this.syncMesh();

    if (this.driver) {
      this.driver.position.copy(this.position).add(new THREE.Vector3(0, 0.5, 0));
      this.driver.velocity.copy(this.velocity);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.orientation);
      this.driver.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.driver._syncBody?.();
    }
  }

  _substep(dt, throttle, steerInput, brake) {
    const targetSteer = steerInput * 0.48;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 8);

    const fwd = _v1.set(0, 0, -1).applyQuaternion(this.orientation).normalize();
    const up = _v2.set(0, 1, 0).applyQuaternion(this.orientation).normalize();
    const right = _v3.set(1, 0, 0).applyQuaternion(this.orientation).normalize();
    _invQ.copy(this.orientation).conjugate();

    const F = new THREE.Vector3(0, -this.mass * 9.81, 0);
    const T = new THREE.Vector3();

    const seaLevel = this.game.level?.ashfallWorld?.bounds?.seaLevel ?? -0.75;
    if (this.position.y < seaLevel + 0.15) {
      const sub = clamp((seaLevel + 0.35 - this.position.y) / 1.1, 0, 1);
      F.y += this.mass * 9.81 * sub * 1.15; // Buoyancy
      F.addScaledVector(this.velocity, -sub * 950); // Hydrodynamic drag
    }

    const fwdSpeed = this.velocity.dot(fwd);
    this.speed = fwdSpeed;

    let anyGrounded = false;
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const worldMount = w.local.clone().applyQuaternion(this.orientation).add(this.position);
      const rayDir = up.clone().negate();
      const maxLen = this.restLength + this.wheelRadius;

      // Combine terrain heightfield sample + Rapier static box/bridge raycast
      let hitDist = Infinity;
      const gSample = this.game.level?.sampleGround?.(worldMount.x, worldMount.z);
      if (gSample) {
        const dTerr = worldMount.y - gSample.height;
        if (dTerr <= maxLen) hitDist = Math.min(hitDist, Math.max(0.05, dTerr));
      }
      const rayHit = this.game.physics?.raycast(worldMount, rayDir, maxLen, G.WORLD);
      if (rayHit && rayHit.distance < hitDist) {
        hitDist = rayHit.distance;
      }

      if (hitDist <= maxLen) {
        anyGrounded = true;
        w.grounded = true;
        const comp = clamp(maxLen - hitDist, 0, this.restLength);
        const velComp = (comp - w.comp) / dt;
        w.comp = comp;

        const fn = Math.max(0, comp * this.springK + velComp * this.damperK);
        const rWorld = worldMount.clone().sub(this.position);
        const omegaW = this.angularVelocity.clone().applyQuaternion(this.orientation);
        const ptVel = omegaW.cross(rWorld).add(this.velocity);

        w.steer = w.front ? this.steerAngle : 0;
        const wFwd = fwd.clone().applyAxisAngle(up, w.steer);
        const wRight = right.clone().applyAxisAngle(up, w.steer);

        const vLong = ptVel.dot(wFwd);
        const vLat = ptVel.dot(wRight);
        w.spin += (vLong / this.wheelRadius) * dt;

        // AWD engine drive + rolling/brake resistance + lateral cornering tire grip
        let fLong = 0;
        if (brake) {
          fLong = clamp(-vLong * 1800, -fn * 0.9, fn * 0.9);
        } else if (Math.abs(throttle) > 0.05) {
          const maxSpd = throttle > 0 ? 28 : 11;
          const fade = clamp(1 - Math.abs(vLong) / maxSpd, 0, 1);
          fLong = throttle * 4200 * fade;
        } else {
          fLong = clamp(-vLong * 220, -fn * 0.12, fn * 0.12);
        }

        const fLat = clamp(-vLat * 2600, -fn * 1.1, fn * 1.1);
        const fWheel = up.clone().multiplyScalar(fn)
          .addScaledVector(wFwd, fLong)
          .addScaledVector(wRight, fLat);

        F.add(fWheel);
        T.add(new THREE.Vector3().crossVectors(rWorld, fWheel).applyQuaternion(_invQ));
      } else {
        w.grounded = false;
        w.comp = Math.max(0, w.comp - dt * 2.5);
        w.steer = w.front ? this.steerAngle : 0;
      }
    }

    // Air drag & anti-roll stabilization
    F.addScaledVector(this.velocity, -42);
    if (anyGrounded) {
      // Gentle upright stabilizing torque prevents annoying permanent rollovers
      const worldUpBody = _up.clone().applyQuaternion(_invQ);
      T.z += -worldUpBody.x * 4200;
      T.x += worldUpBody.z * 2600;
    }
    T.x -= this.angularVelocity.x * 1600;
    T.y -= this.angularVelocity.y * 1800;
    T.z -= this.angularVelocity.z * 1800;

    this.velocity.addScaledVector(F, dt / this.mass);
    this.position.addScaledVector(this.velocity, dt);

    // Keep chassis above terrain floor
    const centerGround = this.game.level?.sampleGround?.(this.position.x, this.position.z);
    if (centerGround && this.position.y < centerGround.height + 0.25) {
      this.position.y = centerGround.height + 0.25;
      if (this.velocity.y < 0) this.velocity.y = 0;
    }

    this.angularVelocity.x += (T.x / this.inertia.x) * dt;
    this.angularVelocity.y += (T.y / this.inertia.y) * dt;
    this.angularVelocity.z += (T.z / this.inertia.z) * dt;
    this.angularVelocity.clampLength(0, 4.0);

    const angSpd = this.angularVelocity.length();
    if (angSpd > 1e-6) {
      const axis = _v1.copy(this.angularVelocity).divideScalar(angSpd);
      _q1.setFromAxisAngle(axis, angSpd * dt);
      this.orientation.multiply(_q1).normalize();
    }
  }

  syncMesh() {
    this.root.position.copy(this.position);
    this.root.quaternion.copy(this.orientation);
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const wm = this.wheelMeshes[i];
      wm.steerGrp.position.y = w.local.y - (this.restLength - w.comp) * 0.65;
      wm.steerGrp.rotation.y = w.steer;
      wm.spinGrp.rotation.x = -w.spin;
    }
  }
}

export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.vehicles = [];
    this.activeVehicle = null;
  }

  spawnAshfallVehicles() {
    if (this.vehicles.length > 0) {
      for (const v of this.vehicles) v.setVisible(true);
      return;
    }
    const lvl = this.game.level;
    const spots = [
      { x: 110, z: 18, yaw: 0.0 },
      { x: 205, z: 274, yaw: -Math.PI * 0.5 },
      { x: 325, z: 208, yaw: -Math.PI * 0.35 },
    ];
    for (const s of spots) {
      const y = (lvl.sampleGround?.(s.x, s.z)?.height ?? 0) + 0.4;
      this.vehicles.push(new TacticalVehicle(this.game, new THREE.Vector3(s.x, y, s.z), s.yaw));
    }
  }

  hideAll() {
    if (this.activeVehicle) {
      this.activeVehicle.exit();
      this.activeVehicle = null;
    }
    for (const v of this.vehicles) v.setVisible(false);
  }

  tryToggle(player) {
    if (this.activeVehicle) {
      this.activeVehicle.exit();
      this.activeVehicle = null;
      this.game.hud?.prompt('');
      return true;
    }
    for (const v of this.vehicles) {
      if (v.root.visible && player.position.distanceTo(v.position) < 4.5) {
        v.enter(player);
        this.activeVehicle = v;
        this.game.hud?.prompt('4x4 RECON · [WASD] DRIVE · [SPACE] BRAKE · [F] EXIT');
        setTimeout(() => this.game.hud?.prompt(''), 3500);
        return true;
      }
    }
    return false;
  }

  getView() {
    if (!this.activeVehicle) return null;
    return { mode: 'vehicle', vehicle: this.activeVehicle.root, blend: 1 };
  }

  update(dt, inp) {
    for (const v of this.vehicles) {
      if (v.root.visible) v.update(dt, v === this.activeVehicle ? inp : null);
    }
  }
}
