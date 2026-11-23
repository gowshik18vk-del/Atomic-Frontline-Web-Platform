import * as THREE from 'three';
import { damp, DEG, clamp } from '../core/MathUtil.js';
import { MOVE } from './Player.js';

/**
 * Airdrop & Skydiving System for Map 2 ("AIRDROP WARZONE").
 * Features:
 * - Military C-130 Hercules transport aircraft flying in the high sky with dual spinning propellers and flashing beacon strobes.
 * - Freefall skydiving from 125m with altimeter HUD.
 * - Steerable 3D military parachute canopy with suspension cords.
 * - Smooth landing transition into ground combat.
 */
export class Airdrop {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;
    this.active = false;
    this.parachuteDeployed = false;
    this.altitude = 125;
    this.plane = null;
    this.chute = null;
    this.propellers = [];
    this.strobes = [];
    this.flightSpeed = 48; // m/s
    this.time = 0;

    this._createPlane();
    this._createParachute();
  }

  _createPlane() {
    const plane = new THREE.Group();
    plane.name = 'C130_Transport';

    const matBody = new THREE.MeshStandardMaterial({ color: 0x3d493a, roughness: 0.55, metalness: 0.25 });
    const matCockpit = new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 0.2, metalness: 0.85 });
    const matProp = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.75 });
    const matWing = new THREE.MeshStandardMaterial({ color: 0x364033, roughness: 0.5 });

    // Fuselage
    const fuseGeo = new THREE.CylinderGeometry(2.4, 2.1, 28, 16);
    fuseGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuseGeo, matBody);
    plane.add(fuselage);

    // Nose
    const noseGeo = new THREE.SphereGeometry(2.4, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    noseGeo.rotateX(-Math.PI / 2);
    const nose = new THREE.Mesh(noseGeo, matCockpit);
    nose.position.z = -14;
    plane.add(nose);

    // Wings
    const wingGeo = new THREE.BoxGeometry(40, 0.45, 5.2);
    const wings = new THREE.Mesh(wingGeo, matWing);
    wings.position.set(0, 1.2, -1);
    plane.add(wings);

    // Tail Fin
    const finGeo = new THREE.BoxGeometry(0.35, 6.2, 5.4);
    const fin = new THREE.Mesh(finGeo, matWing);
    fin.position.set(0, 4.2, 11);
    plane.add(fin);

    // Horizontal Stabilizers
    const stabGeo = new THREE.BoxGeometry(14, 0.35, 3.2);
    const stab = new THREE.Mesh(stabGeo, matWing);
    stab.position.set(0, 4.8, 12.5);
    plane.add(stab);

    // 4 Turboprop Engines & Propellers
    const engineGeo = new THREE.CylinderGeometry(0.85, 0.85, 4.2, 12);
    engineGeo.rotateX(Math.PI / 2);
    const propGeo = new THREE.CylinderGeometry(2.2, 2.2, 0.05, 12);
    propGeo.rotateX(Math.PI / 2);

    [-12, -5.5, 5.5, 12].forEach((x) => {
      const eng = new THREE.Mesh(engineGeo, matBody);
      eng.position.set(x, 0.4, -2.6);
      plane.add(eng);

      const prop = new THREE.Mesh(propGeo, matProp);
      prop.position.set(x, 0.4, -4.8);
      plane.add(prop);
      this.propellers.push(prop);
    });

    // Strobe navigation lights
    const stL = new THREE.PointLight(0xff2222, 2.5, 24);
    stL.position.set(-20, 1.2, -1);
    plane.add(stL);

    const stR = new THREE.PointLight(0x22ff44, 2.5, 24);
    stR.position.set(20, 1.2, -1);
    plane.add(stR);

    const stTail = new THREE.PointLight(0xffffff, 4, 30);
    stTail.position.set(0, 7.5, 13);
    plane.add(stTail);

    this.strobes.push(stL, stR, stTail);

    plane.position.set(0, 135, -40);
    plane.visible = false;
    this.scene.add(plane);
    this.plane = plane;
  }

  _createParachute() {
    const chute = new THREE.Group();
    chute.name = 'Parachute_Canopy';

    // Hemispherical Canopy
    const canopyGeo = new THREE.SphereGeometry(4.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    canopyGeo.scale(1.2, 0.75, 1.2);
    const matCanopy = new THREE.MeshStandardMaterial({
      color: 0x4a5d3e,
      roughness: 0.8,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const canopyMesh = new THREE.Mesh(canopyGeo, matCanopy);
    chute.add(canopyMesh);

    // Center military star / stripe
    const ringGeo = new THREE.RingGeometry(1.2, 2.4, 16);
    ringGeo.rotateX(-Math.PI / 2);
    const matDecal = new THREE.MeshBasicMaterial({ color: 0xd9b76c, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, matDecal);
    ring.position.y = 2.9;
    chute.add(ring);

    // 8 Suspension Lines linking canopy rim to player harness
    const linesMat = new THREE.LineBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0.7 });
    const points = [];
    const rimCount = 8;
    const rimRadius = 4.2;
    for (let i = 0; i < rimCount; i++) {
      const ang = (i / rimCount) * Math.PI * 2;
      const rx = Math.cos(ang) * rimRadius;
      const rz = Math.sin(ang) * rimRadius;
      // Canopy rim point
      points.push(new THREE.Vector3(rx, 0.2, rz));
      // Harness anchor point
      points.push(new THREE.Vector3(0, -4.5, 0));
    }
    const linesGeo = new THREE.BufferGeometry().setFromPoints(points);
    const cords = new THREE.LineSegments(linesGeo, linesMat);
    chute.add(cords);

    chute.position.set(0, 4.6, 0);
    chute.visible = false;
    this.scene.add(chute);
    this.chute = chute;
  }

  startDrop() {
    clearTimeout(this._landTimer);
    this.active = true;
    this.parachuteDeployed = false;
    this.altitude = 125;
    this.time = 0;

    const p = this.game.player;
    p.position.set(110, 125, -20);
    p.velocity.set(0, -18, 12);
    p.alive = true;
    p.health = p.maxHealth;
    p.grounded = false;
    p.wasGrounded = false;
    p.airTime = 0;
    // startDrop bypasses Player.spawn, so clear any movement state left from the previous life. Dying mid-mantle
    // would otherwise keep the mantle active: the first alive frame lerps the player back to the old ledge and
    // cancels the deployment. A stale slide/crouch similarly corrupts freefall height and steering.
    p.mantle = null;
    p.crouching = false;
    p.sliding = false;
    p.slideCooldown = 0;
    p.jumpChain = 0;
    p.pitch = 0;
    p.setHeight(MOVE.standHeight);
    p.eyeHeight.x = p.eyeHeight.target = MOVE.eyeStand;
    p.deploymentState = 'deployment';
    p.deploymentImmunity = 8.0;
    p._syncBody?.();

    if (this.plane) {
      this.plane.position.set(110, 132, -35);
      this.plane.visible = true;
    }
    if (this.chute) this.chute.visible = false;

    this.game.hud?.setAirdrop(true, this.altitude);
    this.game.hud?.prompt('AIRDROP DEPLOYMENT: PRESS [SPACE] OR TAP TO OPEN PARACHUTE');
    this.game.audio?.ui('streak');
  }

  deployParachute() {
    if (!this.active || this.parachuteDeployed) return;
    this.parachuteDeployed = true;
    const p = this.game.player;
    p.deploymentState = 'airborne';
    p.velocity.y = Math.max(-5.5, p.velocity.y);
    if (this.chute) {
      this.chute.visible = true;
      this.chute.scale.set(0.1, 0.1, 0.1);
    }
    this.game.hud?.prompt('PARACHUTE DEPLOYED · USE WASD / JOYSTICK TO STEER');
    this.game.audio?.click('cloth', null, 1.2);
    this.game.audio?.ui('medal');
  }

  update(dt) {
    if (!this.active) return;
    // Freeze the drop while paused / out of a match: otherwise steering damps glide momentum to zero (input is
    // cleared on pointer unlock) and touchdown can fire mid-pause, restoring health and advancing the lifecycle.
    if (!this.game.started || this.game.paused) return;
    const p = this.game.player;
    // A dead player cannot continue the descent; cancel so the next respawn redeploys cleanly instead of
    // grounding instantly and "touching down" a player who never dropped.
    if (!p.alive) { this.cancel(); return; }
    this.time += dt;
    this.altitude = Math.max(0, p.position.y);

    // Update Plane in Sky
    if (this.plane && this.plane.visible) {
      this.plane.position.z += this.flightSpeed * dt;
      for (const pr of this.propellers) pr.rotation.z += 45 * dt;
      // Strobe flash
      const flash = Math.sin(this.time * 8) > 0.6;
      for (const st of this.strobes) st.intensity = flash ? 3.5 : 0.3;
      if (this.plane.position.z > 250) this.plane.visible = false;
    }

    // Auto deploy chute if low altitude
    if (!this.parachuteDeployed && this.altitude < 32 && this.altitude > 2) {
      this.deployParachute();
    }

    // Parachute Aerodynamics & Steering
    if (this.parachuteDeployed && !p.grounded) {
      // Clamp vertical fall to smooth glide speed
      p.velocity.y = damp(p.velocity.y, -5.5, 4.5, dt);

      // Horizontal steer control
      const inp = this.game.input;
      const fwd = p.forward();
      const rgt = p.right();

      let steerX = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
      let steerZ = (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0);
      if (inp.touchActive && inp.moveVector) {
        steerX = inp.moveVector.x;
        steerZ = -inp.moveVector.y;
      }

      const glideSpeed = 11.0;
      p.velocity.x = damp(p.velocity.x, fwd.x * (steerZ * glideSpeed) + rgt.x * (steerX * 7), 5, dt);
      p.velocity.z = damp(p.velocity.z, fwd.z * (steerZ * glideSpeed) + rgt.z * (steerX * 7), 5, dt);

      // Follow player and bank canopy
      if (this.chute) {
        this.chute.position.copy(p.position).add(new THREE.Vector3(0, 4.5, 0));
        this.chute.rotation.y = p.yaw;
        const bankRoll = -steerX * 0.28;
        const pitchAngle = steerZ * 0.15;
        this.chute.rotation.z = damp(this.chute.rotation.z, bankRoll, 6, dt);
        this.chute.rotation.x = damp(this.chute.rotation.x, pitchAngle, 6, dt);
        // Expand chute scale smoothly on deploy
        this.chute.scale.x = damp(this.chute.scale.x, 1.0, 7, dt);
        this.chute.scale.y = damp(this.chute.scale.y, 1.0, 7, dt);
        this.chute.scale.z = damp(this.chute.scale.z, 1.0, 7, dt);
      }
    }

    // Touchdown Detection
    if (p.grounded || (p.position.y <= 1.2 && this.time > 1.5)) {
      this.touchdown();
    }

    this.game.hud?.setAirdrop(this.active, this.altitude);
  }

  touchdown() {
    if (!this.active) return;
    this.active = false;
    this.parachuteDeployed = false;
    const p = this.game.player;
    p.deploymentState = 'landing';
    p.deploymentImmunity = 3.0;
    p.velocity.set(0, 0, 0);
    p.health = p.maxHealth;
    if (this.chute) this.chute.visible = false;
    this.game.hud?.setAirdrop(false);
    this.game.hud?.prompt('TOUCHDOWN IN WARZONE · WEAPONS HOT');
    this.game.audio?.footstep(null, 'concrete', 1.0);
    this.game.audio?.click('cloth', null, 0.8);
    this.game.fpcam?.addTrauma(0.12);
    // Tracked so a fast death + redeploy (startDrop) can cancel it; otherwise it flips the new drop's state to
    // 'on-foot' mid-freefall and wipes the parachute prompt.
    this._landTimer = setTimeout(() => {
      p.deploymentState = 'on-foot';
      this.game.hud?.prompt('');
    }, 1800);
  }

  /** Abort an in-progress drop (e.g. the player died mid-descent). Leaves no landing timer behind. */
  cancel() {
    clearTimeout(this._landTimer);
    this.active = false;
    this.parachuteDeployed = false;
    if (this.chute) this.chute.visible = false;
    if (this.plane) this.plane.visible = false;
    this.game.hud?.setAirdrop(false);
  }
}
