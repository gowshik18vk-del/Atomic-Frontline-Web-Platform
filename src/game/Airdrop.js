import * as THREE from 'three';
import { damp, clamp } from '../core/MathUtil.js';
import { MOVE } from './Player.js';

const FWD = new THREE.Vector3(0, 0, -1);
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The Ashfall island's collidable ground box. `src/world/Level.js` builds it as a single
 * `ashfallRubble` box 340 x 320 centred on x=110 / z=0, so the solid ground spans
 * x in [-60, 280] and z in [-160, 160]. Everything outside is ocean (visual only, no collider),
 * so a landing outside these bounds drops the player into the void.
 */
const ISLAND = Object.freeze({ minX: -56, maxX: 276, minZ: -156, maxZ: 156 });

/**
 * Configurable insertion corridor across the playable island. The same point list drives the 3D
 * aircraft, the tactical-map flight route and the aircraft marker, so the two can never drift apart.
 */
export const DEFAULT_FLIGHT_PATH = Object.freeze([
  V(4, 168, -172), V(72, 168, -130), V(152, 168, -82), V(172, 168, 4),
  V(104, 168, 82), V(98, 168, 148), V(222, 168, 176),
]);

function V(x, y, z) { return new THREE.Vector3(x, y, z); }

/**
 * Complete battle-royale insertion: boarding + aircraft ingress, jump/exit, third-person free fall,
 * steerable parachute and a controlled hand-off to the existing ground controller.
 *
 * Lifecycle (p.deploymentState mirrors the phase for the existing damage/fall guards):
 *   idle -> aircraft -> deployment(freefall) -> airborne(chute) -> landing -> on-foot
 * No match state is reset by this class: Match, zone, loot and bots keep running throughout.
 */
export class Airdrop {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;

    this.active = false;
    this.phase = 'idle';
    this.parachuteDeployed = false;
    this.altitude = 168;
    this.groundY = 0;
    this.time = 0;
    this.flightT = 0;
    this.flightSpeed = 30; // metres / second along the corridor
    this.flightPath = DEFAULT_FLIGHT_PATH.map((p) => p.clone());
    this.landingTarget = null;
    this.viewBlend = 0;
    this.exitT = 0;
    this.landT = 0;
    this._groundProbe = 0;
    this._promptText = '';

    this.plane = null;
    this.chute = null;
    this.propellers = [];
    this.strobes = [];
    this._planeVel = new THREE.Vector3();
    this._dir = new THREE.Vector3(0, 0, -1);
    this._followDir = new THREE.Vector3(0, 0, -1);
    this._tmp = new THREE.Vector3();

    this._rebuildPath();
    this._createPlane();
    this._createParachute();
  }

  // ------------------------------------------------------------------ flight corridor
  _rebuildPath() {
    const pts = this.flightPath;
    this._segLens = [];
    this._pathLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = pts[i].distanceTo(pts[i + 1]);
      this._segLens.push(len);
      this._pathLen += len;
    }
  }

  /** Replace the ingress corridor. `points` is an array of THREE.Vector3 (or {x,y,z}). */
  setFlightPath(points, speed = this.flightSpeed) {
    if (!Array.isArray(points) || points.length < 2) return;
    this.flightPath = points.map((p) => (p.isVector3 ? p.clone() : V(p.x, p.y, p.z)));
    this.flightSpeed = Math.max(6, speed);
    this._rebuildPath();
  }

  getFlightPath() { return this.flightPath.map((p) => p.clone()); }
  get planePos() { return this.plane ? this.plane.position : null; }

  /** Position + tangent at normalised distance `u` (0..1) along the corridor. */
  samplePath(u) {
    let d = clamp(u, 0, 1) * this._pathLen;
    for (let i = 0; i < this._segLens.length; i++) {
      const len = this._segLens[i];
      if (d <= len || i === this._segLens.length - 1) {
        const t = len > 0 ? clamp(d / len, 0, 1) : 0;
        return {
          pos: this.flightPath[i].clone().lerp(this.flightPath[i + 1], t),
          dir: this.flightPath[i + 1].clone().sub(this.flightPath[i]).normalize(),
        };
      }
      d -= len;
    }
    return { pos: this.flightPath[0].clone(), dir: FWD.clone() };
  }

  /** Set the selected drop zone from a tactical-map click or squad waypoint. */
  setLandingTarget(x, z) {
    this.landingTarget = V(clamp(x, -45, 265), 0, clamp(z, -145, 145));
    return this.landingTarget.clone();
  }

  clearLandingTarget() { this.landingTarget = null; }

  // ------------------------------------------------------------------ 3D aircraft
  _createPlane() {
    const plane = new THREE.Group();
    plane.name = 'C130_Transport';

    const matBody = new THREE.MeshStandardMaterial({ color: 0x4a5443, roughness: 0.62, metalness: 0.28 });
    const matBelly = new THREE.MeshStandardMaterial({ color: 0x2e352b, roughness: 0.7, metalness: 0.3 });
    const matCockpit = new THREE.MeshStandardMaterial({ color: 0x101a1e, roughness: 0.12, metalness: 0.9 });
    const matWing = new THREE.MeshStandardMaterial({ color: 0x3c4636, roughness: 0.58, metalness: 0.3 });
    const matInterior = new THREE.MeshStandardMaterial({ color: 0x4c4a3c, roughness: 0.9, side: THREE.DoubleSide });
    const matBlade = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.55, metalness: 0.4 });
    const matStripe = new THREE.MeshStandardMaterial({ color: 0xb9a66d, roughness: 0.7, emissive: 0x1a1608 });

    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      plane.add(m);
      return m;
    };

    // Fuselage: cylindrical body + tapered nose + belly + tail cone.
    const fuseGeo = new THREE.CylinderGeometry(2.4, 2.1, 28, 18);
    fuseGeo.rotateX(Math.PI / 2);
    add(fuseGeo, matBody, 0, 0, 0);
    const belly = new THREE.CylinderGeometry(2.15, 2.15, 25, 18, 1, true, Math.PI, Math.PI);
    belly.rotateX(Math.PI / 2);
    add(belly, matBelly, 0, -0.3, 0);
    const noseGeo = new THREE.SphereGeometry(2.4, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    noseGeo.rotateX(-Math.PI / 2);
    add(noseGeo, matCockpit, 0, 0, -14);
    const tailCone = new THREE.CylinderGeometry(0.5, 2.1, 5, 14);
    tailCone.rotateX(Math.PI / 2);
    add(tailCone, matBody, 0, 0.2, 15.5);

    // Cockpit glazing (four panels).
    for (const x of [-1.15, 1.15]) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.1), matCockpit);
      glass.position.set(x, 0.85, -12.6);
      glass.rotation.set(-0.35, x < 0 ? -0.35 : 0.35, 0);
      plane.add(glass);
    }

    // Wings with slight dihedral + flaps + wingtip lights housings.
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(19.5, 0.42, 5.2), matWing);
      wing.position.set(s * 9.9, 1.15, -1.2);
      wing.rotation.z = s * 0.045;
      plane.add(wing);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.16, 1.25), matBelly);
      flap.position.set(s * 11.8, 1.25, 1.7);
      plane.add(flap);
    }

    // Empennage.
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 6.1, 5.4), matWing);
    fin.position.set(0, 4.15, 11.5);
    plane.add(fin);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(14, 0.35, 3.2), matWing);
    stab.position.set(0, 4.8, 12.6);
    plane.add(stab);

    // Four turboprops: nacelle, spinner and FOUR real blades each (spinning is now visible).
    const engineGeo = new THREE.CylinderGeometry(0.85, 0.78, 4.2, 14);
    engineGeo.rotateX(Math.PI / 2);
    const bladeGeo = new THREE.BoxGeometry(0.22, 3.9, 0.09);
    for (const x of [-12, -5.5, 5.5, 12]) {
      add(engineGeo, matBody, x, 0.35, -2.7);
      const hub = new THREE.Group();
      hub.position.set(x, 0.35, -4.9);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(bladeGeo, matBlade);
        blade.rotation.z = (b / 4) * Math.PI * 2;
        hub.add(blade);
      }
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 10), matStripe);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.z = -0.45;
      hub.add(spinner);
      plane.add(hub);
      this.propellers.push(hub);
    }

    // Cargo bay: floor, ribs, troop benches and the open rear ramp (real interior geometry).
    add(new THREE.BoxGeometry(3.8, 0.12, 17), matInterior, 0, -1.45, 2.5);
    for (let z = -4; z < 12; z += 3) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.22), matInterior);
      rib.position.set(1.9, 0.05, z);
      plane.add(rib);
      const rib2 = rib.clone(); rib2.position.x = -1.9; plane.add(rib2);
    }
    for (const z of [-2, 2, 6, 10]) {
      for (const s of [-1, 1]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 2.5), matInterior);
        seat.position.set(s * 1.25, -1.1, z);
        plane.add(seat);
      }
    }
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.15, 4.2), matBelly);
    ramp.position.set(0, -1.15, 14.5);
    ramp.rotation.x = 0.32;
    plane.add(ramp);

    // Fuselage identification stripe.
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.16, 0.6), matStripe);
    stripe.position.set(0, 0.9, -8);
    plane.add(stripe);

    // Navigation beacons: emissive bulb + a pooled point light.
    const beacon = (color, x, y, z) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color }));
      bulb.position.set(x, y, z);
      plane.add(bulb);
      const light = new THREE.PointLight(color, 2.5, 26);
      light.position.copy(bulb.position);
      plane.add(light);
      this.strobes.push(light);
    };
    beacon(0xff2b2b, -19.8, 1.25, -1.2);
    beacon(0x35ff5a, 19.8, 1.25, -1.2);
    beacon(0xffffff, 0, 7.3, 13.6);

    plane.position.copy(DEFAULT_FLIGHT_PATH[0]);
    plane.visible = false;
    this.scene.add(plane);
    this.plane = plane;
  }

  // ------------------------------------------------------------------ 3D parachute
  _createParachute() {
    const chute = new THREE.Group();
    chute.name = 'Parachute_Canopy';

    const canopyGeo = new THREE.SphereGeometry(4.2, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    canopyGeo.scale(1.2, 0.78, 1.2);
    const matCanopy = new THREE.MeshStandardMaterial({
      color: 0x4a5d3e, roughness: 0.82, metalness: 0.08, side: THREE.DoubleSide,
    });
    chute.add(new THREE.Mesh(canopyGeo, matCanopy));

    // Alternating olive panels + a centre military star for a readable canopy from below.
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x2f3a2a, roughness: 0.9, side: THREE.DoubleSide });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.1), panelMat);
      panel.position.set(Math.cos(a) * 2.35, 1.95, Math.sin(a) * 2.35);
      panel.lookAt(0, 1.95, 0);
      chute.add(panel);
    }
    const ringGeo = new THREE.RingGeometry(1.15, 2.35, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd9b76c, side: THREE.DoubleSide }));
    ring.position.y = 2.95;
    chute.add(ring);

    const points = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      points.push(V(Math.cos(a) * 4.2, 0.2, Math.sin(a) * 4.2));
      points.push(V(0, -4.5, 0));
    }
    chute.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0xd8d8cf, transparent: true, opacity: 0.72 }),
    ));
    const harness = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 12), matCanopy);
    harness.rotation.x = Math.PI / 2;
    harness.position.y = -4.5;
    chute.add(harness);

    chute.position.set(0, 4.6, 0);
    chute.visible = false;
    this.scene.add(chute);
    this.chute = chute;
  }

  // ------------------------------------------------------------------ lifecycle
  startDrop(target = null) {
    clearTimeout(this._landTimer);
    this.active = true;
    this.phase = 'aircraft';
    this.parachuteDeployed = false;
    this.time = 0;
    this.flightT = 0;
    this.viewBlend = 0;
    this.exitT = 0;
    this.landT = 0;
    this.groundY = 0;
    this._groundProbe = 0;
    // The drop zone is per-match: a target chosen in the previous match must not survive, or the
    // next insertion is silently steered toward a marker the player picked minutes ago.
    if (target) this.setLandingTarget(target.x, target.z);
    else this.clearLandingTarget();

    const p = this.game.player;
    // Full reset: startDrop bypasses Player.spawn, so every stale movement/animation flag must be cleared
    // (a previous life can end mid-mantle/slide and otherwise snaps the player back to the old ledge).
    p.alive = true;
    p.health = p.maxHealth;
    p.grounded = false;
    p.wasGrounded = false;
    p.airTime = 0;
    p.mantle = null;
    p.crouching = false;
    p.sliding = false;
    p.slideCooldown = 0;
    p.jumpChain = 0;
    p.pitch = 0;
    p.setHeight(MOVE.standHeight);
    p.eyeHeight.x = p.eyeHeight.target = MOVE.eyeStand;
    p.deploymentState = 'aircraft';
    p.deploymentImmunity = 12.0;

    this._updateAircraft(0);
    if (this.chute) {
      this.chute.visible = false;
      this.chute.scale.setScalar(1);
    }
    this._setHud(true);
    this.game.audio?.ui('streak');
  }

  /** Exit the aircraft. The JUMP control is intentionally separate from the parachute control. */
  jump() {
    if (!this.active || this.phase !== 'aircraft') return false;
    const p = this.game.player;
    this.phase = 'freefall';
    this.exitT = 0;
    this.parachuteDeployed = false;
    p.deploymentState = 'deployment';
    p.deploymentImmunity = Math.max(p.deploymentImmunity, 8);
    p.grounded = false;
    p.wasGrounded = false;

    // Step out of the starboard paratroop door with the aircraft's momentum + a small outward push.
    const door = this.plane.localToWorld(this._tmp.set(2.6, -0.55, -1.5)).clone();
    p.position.copy(door);
    p.velocity.copy(this._planeVel).addScaledVector(this._right(), 3.2).setY(-3);
    p.yaw = Math.atan2(-this._dir.x, -this._dir.z);
    p._syncBody?.();
    this.game.audio?.click('cloth', null, 1.1);
    this.game.audio?.ui('streak');
    this._prompt('FREE FALL · STEER WITH WASD · SPACE TO DEPLOY', 2500);
    return true;
  }

  deployParachute() {
    if (!this.active || this.phase !== 'freefall' || this.parachuteDeployed) return false;
    this.phase = 'chute';
    this.parachuteDeployed = true;
    const p = this.game.player;
    p.deploymentState = 'airborne';
    p.velocity.y = Math.max(-6.5, p.velocity.y);
    if (this.chute) {
      this.chute.visible = true;
      this.chute.scale.setScalar(0.08);
    }
    this.game.audio?.click('cloth', null, 1.2);
    this.game.audio?.ui('medal');
    this._prompt('PARACHUTE DEPLOYED · WASD TO STEER TO YOUR DROP ZONE', 2600);
    return true;
  }

  touchdown() {
    if (!this.active || this.phase === 'landing') return;
    this.phase = 'landing';
    this.landT = 0;
    this.parachuteDeployed = false;
    const p = this.game.player;
    // The ocean has no collider, so a landing outside the island would drop the player into the
    // void (fall-damage death below the map). Keep the touchdown on solid ground.
    p.position.x = clamp(p.position.x, ISLAND.minX, ISLAND.maxX);
    p.position.z = clamp(p.position.z, ISLAND.minZ, ISLAND.maxZ);
    p.deploymentState = 'landing';
    p.deploymentImmunity = Math.max(p.deploymentImmunity, 3);
    p.velocity.set(0, 0, 0);
    p.health = p.maxHealth;
    if (this.chute) this.chute.visible = false;
    this.game.fpcam?.addTrauma(0.14);
    this.game.audio?.footstep(null, 'dirt', 1.1);
    this.game.audio?.click('cloth', null, 0.8);
    this._prompt('TOUCHDOWN · WEAPONS HOT', 1800);
  }

  /** Abort an in-progress insertion (e.g. the player died mid-descent). */
  cancel() {
    clearTimeout(this._landTimer);
    this.active = false;
    this.phase = 'idle';
    this.parachuteDeployed = false;
    this.viewBlend = 0;
    if (this.chute) this.chute.visible = false;
    if (this.plane) this.plane.visible = false;
    this.game.hud?.setAirdrop(false);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.active) return;
    // Freeze the drop while paused/out of a match: input is cleared on unlock and steering would
    // otherwise bleed momentum into zero and touchdown would fire mid-pause.
    if (!this.game.started || this.game.paused) return;
    const p = this.game.player;
    if (!p.alive) { this.cancel(); return; }
    this.time += dt;

    if (this.phase === 'aircraft') {
      this._updateAircraft(dt);
    } else if (this.phase === 'freefall' || this.phase === 'chute') {
      this._updateDescent(dt);
    } else if (this.phase === 'landing') {
      this.landT += dt;
      this.viewBlend = damp(this.viewBlend, 0, 6, dt);
      if (this.landT > 1.05) {
        this.active = false;
        this.phase = 'idle';
        p.deploymentState = 'on-foot';
        this.viewBlend = 0;
        this.game.hud?.setAirdrop(false);
        this.game.hud?.prompt('');
        if (this.plane) this.plane.visible = false;
      }
    }
    this._setHud(this.active);
  }

  _updateAircraft(dt) {
    const p = this.game.player;
    this.flightT = Math.min(1, this.flightT + (this.flightSpeed * dt) / Math.max(1, this._pathLen));
    const { pos, dir } = this.samplePath(this.flightT);
    this._dir.copy(dir);

    if (this.plane) {
      this.plane.visible = true;
      this.plane.position.copy(pos);
      this.plane.quaternion.setFromUnitVectors(FWD, dir);
      // Bank gently into direction changes; read the tangent a short distance ahead.
      const ahead = this.samplePath(Math.min(1, this.flightT + 0.012)).dir;
      const turn = clamp(ahead.x - dir.x, -0.4, 0.4);
      this.plane.rotateZ(turn * 0.7);
      this.plane.updateMatrixWorld(true);
      this._planeVel.copy(dir).multiplyScalar(this.flightSpeed);
      for (const prop of this.propellers) prop.rotation.z += 42 * dt;
      const flash = Math.sin(this.time * 9) > 0.55;
      for (const st of this.strobes) st.intensity = flash ? 3.6 : 0.25;
      if (this.flightT >= 1) this.flightT = 0; // loop the corridor if the player stays aboard
    }

    // The player rides inside the cargo bay until JUMP; the body is placed at the open door.
    const door = this.plane.localToWorld(this._tmp.set(2.6, -0.55, -1.5));
    p.position.copy(door);
    p.velocity.copy(this._planeVel);
    p.yaw = Math.atan2(-dir.x, -dir.z);
    p.pitch = 0;
    p.grounded = false;
    p._syncBody?.();

    this.altitude = Math.max(0, pos.y);
    this._resolveGround();
  }

  _updateDescent(dt) {
    const p = this.game.player;
    this._resolveGround();
    this.altitude = Math.max(0, p.position.y - this.groundY);

    // Passengers and the aircraft keep moving; the plane simply flies out of the insertion corridor.
    if (this.plane && this.plane.visible) {
      this.flightT = Math.min(1, this.flightT + (this.flightSpeed * dt) / Math.max(1, this._pathLen));
      const { pos, dir } = this.samplePath(this.flightT);
      this.plane.position.copy(pos);
      this.plane.quaternion.setFromUnitVectors(FWD, dir);
      this.plane.updateMatrixWorld(true);
      for (const prop of this.propellers) prop.rotation.z += 42 * dt;
      const flash = Math.sin(this.time * 9) > 0.55;
      for (const st of this.strobes) st.intensity = flash ? 3.6 : 0.25;
    }

    // Steering input is read in BOTH phases. The free-fall prompt promises "STEER WITH WASD", but
    // the free fall used to keep the aircraft's 30 m/s exit speed unchanged for the whole descent,
    // which carried the player ~100 m past the drop zone they had just selected.
    const inp = this.game.input;
    let steerX = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
    let steerZ = (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0);
    if (inp.touchActive && inp.moveVector) {
      steerX = inp.moveVector.x;
      steerZ = -inp.moveVector.y;
    }
    const fwd = p.forward(this._tmp.clone());
    const rgt = p.right(new THREE.Vector3());

    if (this.phase === 'freefall') {
      this.exitT += dt;
      this.viewBlend = damp(this.viewBlend, 1, 4.5, dt);
      // Terminal velocity: keeps a believable, controllable skydive over a 168 m corridor.
      if (p.velocity.y < -46) p.velocity.y = -46;
      // Free-fall steering. Damping toward the steer vector bleeds off the exit speed, and the
      // drop-zone guidance below pulls the glide onto the marker.
      const { tx, tz } = this._steerTarget(fwd, rgt, steerX, steerZ, 20, 14, 26);
      p.velocity.x = damp(p.velocity.x, tx, 3.0, dt);
      p.velocity.z = damp(p.velocity.z, tz, 3.0, dt);
      if (this.altitude <= 55 && this.altitude > 1.5) this.deployParachute();
    } else {
      this.viewBlend = damp(this.viewBlend, 1, 6, dt);
      const { tx, tz } = this._steerTarget(fwd, rgt, steerX, steerZ, 16.5, 11.5, 26);
      p.velocity.x = damp(p.velocity.x, tx, 3.4, dt);
      p.velocity.z = damp(p.velocity.z, tz, 3.4, dt);
      p.velocity.y = damp(p.velocity.y, -6.8, 4.5, dt);

      if (this.chute) {
        this.chute.position.copy(p.position).addScaledVector(UP, 4.5);
        this.chute.rotation.y = p.yaw;
        this.chute.rotation.z = damp(this.chute.rotation.z, -steerX * 0.3, 6, dt);
        this.chute.rotation.x = damp(this.chute.rotation.x, steerZ * 0.17, 6, dt);
        const s = damp(this.chute.scale.x, 1, 5.5, dt);
        this.chute.scale.setScalar(s);
      }
    }

    // Ground contact. AGL comes from a downward physics ray, so elevated roads/overpasses count.
    if ((p.grounded && this.altitude < 1.6) || (this.altitude <= 0.85 && this.time > 2)) this.touchdown();
  }

  /**
   * Desired horizontal velocity for the current descent phase.
   *
   * A skilled player always wins: their WASD input defines the direction. When they are not
   * steering and a drop zone is selected, the glide is pointed at that zone instead, so the
   * behaviour the HUD promises ("a player who selects a destination and does nothing still lands
   * in the right area") actually holds.
   */
  _steerTarget(fwd, rgt, steerX, steerZ, glide, strafe, maxSpeed) {
    let tx = fwd.x * steerZ * glide + rgt.x * steerX * strafe;
    let tz = fwd.z * steerZ * glide + rgt.z * steerX * strafe;
    if (this.landingTarget && Math.abs(steerX) + Math.abs(steerZ) < 0.01) {
      const p = this.game.player;
      const dx = this.landingTarget.x - p.position.x, dz = this.landingTarget.z - p.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.5) {
        const speed = Math.min(maxSpeed, dist * 1.1);
        tx = (dx / dist) * speed;
        tz = (dz / dist) * speed;
      } else {
        tx = 0; tz = 0;
      }
    }
    return { tx, tz };
  }

  _resolveGround() {
    this._groundProbe -= 1;
    if (this._groundProbe > 0) return;
    this._groundProbe = 6; // ~10 Hz at 60 fps
    const p = this.game.player;
    const o = new THREE.Vector3(p.position.x, p.position.y + 1.2, p.position.z);
    const hit = this.game.physics?.raycast(o, DOWN, 400, 1);
    this.groundY = hit ? hit.point.y : 0;
  }

  _right() {
    const p = this.game.player;
    return p.right(new THREE.Vector3()).setY(0).normalize();
  }

  /** Camera description consumed by FPCamera; keeps the third-person view in sync with the world. */
  getView() {
    if (!this.active) return null;
    if (this.phase === 'aircraft') return { mode: 'aircraft', plane: this.plane, blend: 1, dir: this._dir };
    if (this.phase === 'freefall' || this.phase === 'chute' || this.phase === 'landing') {
      const p = this.game.player;
      if (Math.hypot(p.velocity.x, p.velocity.z) > 2) {
        this._followDir.set(p.velocity.x, 0, p.velocity.z).normalize();
      } else {
        this._followDir.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
      }
      return { mode: this.phase, blend: this.viewBlend, dir: this._followDir };
    }
    return null;
  }

  _prompt(text, ms = 2500) {
    this._promptText = text;
    clearTimeout(this._promptTimer);
    this.game.hud?.prompt(text);
    this._promptTimer = setTimeout(() => {
      if (this._promptText === text) this.game.hud?.prompt('');
    }, ms);
  }

  _setHud(active) {
    const hud = this.game.hud;
    if (!hud?.setAirdrop) return;
    hud.setAirdrop(active, this.altitude, {
      phase: this.phase,
      remaining: this.game.actors?.reduce((n, a) => n + (a.alive ? 1 : 0), 0) ?? 0,
      target: this.landingTarget,
      distance: this.landingTarget
        ? Math.hypot(this.game.player.position.x - this.landingTarget.x, this.game.player.position.z - this.landingTarget.z)
        : 0,
    });
  }
}
