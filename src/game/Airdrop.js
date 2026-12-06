import * as THREE from 'three';
import { damp, clamp } from '../core/MathUtil.js';
import { MOVE } from './Player.js';
import { FlightPhysics } from './FlightPhysics.js';
import { AircraftModel } from './AircraftModel.js';

const FWD = new THREE.Vector3(0, 0, -1);
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Configurable insertion corridor across the playable island.
 * Scaled dynamically when the level expands (e.g. Ashfall 1.2 km island).
 */
export const DEFAULT_FLIGHT_PATH = Object.freeze([
  V(-220, 210, -320), V(-60, 210, -180), V(110, 210, -20), V(260, 210, 140), V(440, 210, 320),
]);

function V(x, y, z) { return new THREE.Vector3(x, y, z); }

/**
 * Complete battle-royale insertion + player-controllable 6-DOF aircraft system:
 *  - Fixed-timestep (60 Hz) aerodynamic C-130J insertion & autopilot corridor flight
 *  - Optional manual Pilot Mode ([P] aboard C-130 or [F] to board parked AF-29 on Northstar runway)
 *  - Wind-coupled skydive free fall, steerable parachute, and seamless touchdown hand-off.
 */
export class Airdrop {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;

    this.active = false;
    this.phase = 'idle'; // 'idle' | 'aircraft' | 'freefall' | 'chute' | 'landing'
    this.pilotMode = false;
    this.cockpitView = false;
    this.parachuteDeployed = false;
    this.altitude = 210;
    this.groundY = 0;
    this.time = 0;
    this.waypointIdx = 1;
    this.flightSpeed = 54;
    this.flightPath = DEFAULT_FLIGHT_PATH.map((p) => p.clone());
    this.landingTarget = null;
    this.viewBlend = 0;
    this.exitT = 0;
    this.landT = 0;
    this._groundProbe = 0;
    this._promptText = '';

    // Flight physics & detailed 3D C-130J model
    this.flightPhys = new FlightPhysics('c130');
    this.aircraftModel = new AircraftModel('c130', (m) => game.materials?.applyUnify?.(m, 'prop'));
    this.plane = this.aircraftModel.root;
    this.plane.visible = false;
    this.scene.add(this.plane);
    this.aircraftModel.attachContrails(this.scene);

    // Compatibility references for any tests/code reading propellers or strobes
    this.propellers = this.aircraftModel.propellers;
    this.strobes = this.aircraftModel.strobes;

    // Flyable AF-29 Peregrine parked at Northstar Airport (spawned on Ashfall map)
    this.reconPhys = new FlightPhysics('recon');
    this.reconModel = new AircraftModel('recon', (m) => game.materials?.applyUnify?.(m, 'prop'));
    this.reconModel.root.visible = false;
    this.scene.add(this.reconModel.root);
    this.reconModel.attachContrails(this.scene);
    this.activeAircraft = 'c130'; // 'c130' | 'recon'

    this.chute = null;
    this.botDrops = [];
    this._c130Active = false;
    this._botChuteGeo = new THREE.SphereGeometry(3.6, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this._botChuteGeo.scale(1.15, 0.72, 1.15);
    this._botChuteMats = [
      new THREE.MeshStandardMaterial({ color: 0xb94a38, roughness: 0.85, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x3b5875, roughness: 0.85, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x6b7048, roughness: 0.85, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0xc2933a, roughness: 0.85, side: THREE.DoubleSide }),
    ];
    this._planeVel = new THREE.Vector3();
    this._dir = new THREE.Vector3(0, 0, -1);
    this._followDir = new THREE.Vector3(0, 0, -1);
    this._tmp = new THREE.Vector3();
    this._steerFwd = new THREE.Vector3();
    this._steerRight = new THREE.Vector3();
    this._baseFlightPath = DEFAULT_FLIGHT_PATH.map((p) => p.clone());

    this._createParachute();
  }

  get currentPhys() {
    return this.activeAircraft === 'recon' ? this.reconPhys : this.flightPhys;
  }

  get currentModel() {
    return this.activeAircraft === 'recon' ? this.reconModel : this.aircraftModel;
  }

  get planePos() {
    return this.currentModel?.root ? this.currentModel.root.position : null;
  }

  isGroundedAircraft() {
    return this.active && this.phase === 'aircraft' && this.currentPhys.grounded;
  }

  // ------------------------------------------------------------------ flight corridor & airport plane
  setFlightPath(points, speed = 54) {
    if (!Array.isArray(points) || points.length < 2) return;
    this.flightPath = points.map((p) => (p.isVector3 ? p.clone() : V(p.x, p.y, p.z)));
    this._baseFlightPath = this.flightPath.map((p) => p.clone());
    this.flightSpeed = Math.max(24, speed);
  }

  getFlightPath() { return this.flightPath.map((p) => p.clone()); }

  /** Place the flyable AF-29 Peregrine on Northstar Airport runway when Ashfall is active. */
  spawnRunwayAircraft(pos, yaw = -Math.PI / 2) {
    this.reconPhys.reset(pos, yaw, 0, true);
    this.reconModel.root.visible = true;
    this.reconModel.syncFromPhysics(this.reconPhys, this.time, false, false);
  }

  hideRunwayAircraft() {
    if (this.reconModel) {
      this.reconModel.root.visible = false;
      this.reconModel.detachContrails();
    }
  }

  setLandingTarget(x, z) {
    const b = this.game.level?.getMapBounds?.() || { minX: -500, maxX: 720, minZ: -600, maxZ: 600 };
    this.landingTarget = V(clamp(x, b.minX, b.maxX), 0, clamp(z, b.minZ, b.maxZ));
<<<<<<< Updated upstream
    this._routeThroughZone();
=======
    // Route C-130 autopilot corridor through the player's selected drop zone
    if (this.active && this.phase === 'aircraft' && this.activeAircraft === 'c130') {
      const flyY = this.flightPath[0]?.y ?? 250;
      const startPt = this.flightPath[0]?.clone() ?? this.flightPhys.position.clone();
      const endPt = this.flightPath[this.flightPath.length - 1]?.clone() ?? V(1060, flyY, 910);
      this.flightPath = [startPt, V(this.landingTarget.x, flyY, this.landingTarget.z), endPt];
      this.waypointIdx = 1;
    }
>>>>>>> Stashed changes
    return this.landingTarget.clone();
  }

  clearLandingTarget() {
    this.landingTarget = null;
    // Restore the level's insertion corridor.
    if (this._baseFlightPath?.length >= 2) {
      this.flightPath = this._baseFlightPath.map((p) => p.clone());
      this.waypointIdx = 1;
    }
  }

  /**
   * Insertion corridor for a map that does not define one.
   *
   * The built-in default corridor was sized for the 1.2 km Ashfall island
   * (-360, 215, -420) → (520, 215, 390), and because `startDrop()` only replaced the corridor when
   * the level provided one, the corridor of the *previous* match was kept for every other map.
   * The "Airdrop Warzone" lobby map is only 340 × 320 m, so the C-130 flew completely outside its
   * playable area there: a player who jumped out descended past the ground plane, fell into the
   * void, died of fall damage and - because the respawn of a Battle Royale map re-inserts the
   * player - was dropped into another C-130 ride.
   *
   * The corridor is therefore built from the map's own bounds: one straight line through the
   * middle of the map, along the same heading as the default corridor, with both ends inside the
   * map.
   */
  _corridorForMap() {
    const base = this._baseFlightPath?.length >= 2 ? this._baseFlightPath : DEFAULT_FLIGHT_PATH;
    const a = base[0];
    const b = base[base.length - 1];
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
    if (dir.lengthSq() < 1e-3) dir.set(1, 0, 1);
    dir.normalize();
    const alt = a.y ?? 210;
    // Ask for the map of the current match explicitly: the level's active map is only the same
    // thing when the level has already been switched, and a stale map would size the corridor for
    // the wrong island.
    const mapKey = this.game.selectedMap || this.game.level?.activeMap;
    const bounds = this.game.level?.getMapBounds?.(mapKey)
      || this.game.level?.getMapBounds?.();
    if (!bounds) return [a.clone(), b.clone()];
    const cx = bounds.centerX ?? (bounds.minX + bounds.maxX) / 2;
    const cz = bounds.centerZ ?? (bounds.minZ + bounds.maxZ) / 2;
    // Keep both ends of the corridor inside the map. The margin has to cover the drift of the
    // descent (the player leaves the aircraft with 0.55 x its speed and lands ~60 m downrange)
    // plus the perimeter ridges.
    const margin = 80;
    const halfX = Math.max(60, (bounds.maxX - bounds.minX) / 2 - margin);
    const halfZ = Math.max(60, (bounds.maxZ - bounds.minZ) / 2 - margin);
    const half = Math.min(
      halfX / Math.max(0.2, Math.abs(dir.x)),
      halfZ / Math.max(0.2, Math.abs(dir.z)),
    );
    const centre = new THREE.Vector3(cx, alt, cz);
    const p0 = centre.clone().addScaledVector(dir, -half);
    const p1 = centre.clone().addScaledVector(dir, half);
    p0.y = alt;
    p1.y = alt;
    return [p0, p1];
  }

  /**
   * Reroute the insertion corridor through the selected drop zone.
   *
   * The corridor of the 1.2 km Ashfall island can be 800 m away from the zone the player marked on
   * the tactical map, and a parachute can only glide a few hundred metres, so the selected zone was
   * never reachable: the landing was 694 m off target.
   *
   * The corridor is flown as one straight line, so the zone is put ON that line: the line keeps the
   * corridor's heading and is slid sideways until it passes through the zone. The C-130 keeps its
   * heading (a heavy aircraft at insertion speed needs a ~600 m turn radius, so it cannot be asked
   * to make a 180 degree turn in flight) and crosses the zone on every pass.
   *
   * The aircraft is also put on the new line straight away, exactly like the corridor loop does
   * when the aircraft reaches the end of the line: the player marks the zone while the aircraft is
   * still at the far end of the old corridor, and it has to arrive over the zone now.
   */
  _routeThroughZone() {
    const t = this.landingTarget;
    const base = this._baseFlightPath?.length >= 2 ? this._baseFlightPath : this.flightPath;
    if (!t || base.length < 2) return;
    const a = base[0], b = base[base.length - 1];
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
    if (dir.lengthSq() < 1e-3) dir.set(1, 0, 1);
    dir.normalize();
    const alt = a.y ?? 210;

    // The aircraft may leave the map (that is what the airspace guard in _updateAircraft is for),
    // but the corridor must stay inside that airspace, so the legs are shortened rather than
    // clamped: clamping the ends would move the line off the zone.
    const bounds = this.game.level?.getMapBounds?.() || null;
    const pad = 260;
    const inside = (p) => !bounds
      || (p.x >= bounds.minX - pad && p.x <= bounds.maxX + pad
        && p.z >= bounds.minZ - pad && p.z <= bounds.maxZ + pad);
    const leg = 620;
    let out = leg, inb = leg;
    const p0 = t.clone(), p1 = t.clone();
    while (out > 120) {
      p1.copy(t).addScaledVector(dir, out); p1.y = alt;
      if (inside(p1)) break;
      out -= 40;
    }
    while (inb > 120) {
      p0.copy(t).addScaledVector(dir, -inb); p0.y = alt;
      if (inside(p0)) break;
      inb -= 40;
    }
    p1.copy(t).addScaledVector(dir, out); p1.y = alt;
    p0.copy(t).addScaledVector(dir, -inb); p0.y = alt;

    this.flightPath = [p0, p1];
    this.waypointIdx = 1;

    // Put the aircraft on the new line. This is the same move the corridor loop makes when the
    // aircraft reaches the end of the line, so the insertion keeps its established behaviour.
    const d = p1.clone().sub(p0).setY(0);
    if (d.lengthSq() > 1e-3) {
      d.normalize();
      this.flightPhys.reset(p0, Math.atan2(-d.x, -d.z), this.flightSpeed, false);
    }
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
    this.activeAircraft = 'c130';
    this.pilotMode = false;
    this.cockpitView = false;
    this.parachuteDeployed = false;
    this.time = 0;
    this.waypointIdx = 1;
    this.viewBlend = 0;
    this.exitT = 0;
    this.landT = 0;
    this.groundY = 0;
    this._groundProbe = 0;
<<<<<<< Updated upstream

    // Sync flight corridor from level if the map defines a custom corridor
    const lvlPath = this.game.level?.getFlightPath?.();
    if (lvlPath && lvlPath.length >= 2) this.setFlightPath(lvlPath, 56);
    else this.setFlightPath(this._corridorForMap(), 56);

    // A drop zone chosen in the previous match must not survive into this one: the marker stayed
    // selected (and was still shown in the HUD banner and still steered the next drop) because
    // startDrop() only overwrote the target when one was passed.
    this.clearLandingTarget();
    if (target) this.setLandingTarget(target.x, target.z);
=======
    this.landingTarget = null;
    if (target) this.setLandingTarget(target.x, target.z);

    // Sync flight corridor from level if the map defines a custom corridor
    const lvlPath = this.game.level?.getFlightPath?.();
    const isAshfall = this.game.selectedMap === 'ashfall';
    if (lvlPath && lvlPath.length >= 2) this.setFlightPath(lvlPath, isAshfall ? 74 : 56);
    this._c130Active = true;
>>>>>>> Stashed changes

    const startPt = this.flightPath[0];
    const nextPt = this.flightPath[1] || startPt.clone().add(FWD);
    const dir = nextPt.clone().sub(startPt).setY(0).normalize();
    const yaw = Math.atan2(-dir.x, -dir.z);
    this.flightPhys.reset(startPt, yaw, this.flightSpeed, false);
    this.aircraftModel.attachContrails(this.scene);
    this.plane.visible = true;
    this.aircraftModel.syncFromPhysics(this.flightPhys, 0, true, false);

    const p = this.game.player;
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

    this._syncPlayerToAircraft();
    if (this.chute) {
      this.chute.visible = false;
      this.chute.scale.setScalar(1);
    }
    this._setHud(true);
    this.game.audio?.ui('streak');
    this._prompt('C-130J INBOUND · [SPACE] JUMP · [P] PILOT FLIGHT · [M] DROP MAP', 4500);
  }

  /** Second-Chance BR parachute redeploy over the safe zone (leaves active botDrops untouched). */
  startRedeploy(targetPos) {
    clearTimeout(this._landTimer);
    const tx = targetPos?.x ?? 110;
    const tz = targetPos?.z ?? 0;
    const gy = this._sampleGround(tx, tz).height;
    this.active = true;
    this.phase = 'chute';
    this.activeAircraft = 'c130';
    this.pilotMode = false;
    this.cockpitView = false;
    this.parachuteDeployed = true;
    this.time = 3;
    this.exitT = 2;
    this.landT = 0;
    this.groundY = gy;
    this._groundProbe = 0;
    this.viewBlend = 1;
    this.setLandingTarget(tx, tz);

    const p = this.game.player;
    p.alive = true;
    p.health = p.maxHealth;
    p.grounded = false;
    p.wasGrounded = false;
    p.airTime = 0;
    p.mantle = null;
    p.crouching = false;
    p.sliding = false;
    p.slideCooldown = 0;
    p.pitch = 0;
    p.setHeight(MOVE.standHeight);
    p.eyeHeight.x = p.eyeHeight.target = MOVE.eyeStand;
    p.deploymentState = 'airborne';
    p.deploymentImmunity = 6.0;
    p.position.set(tx, Math.max(gy + 125, 130), tz);
    p.velocity.set(0, -6.5, 0);
    p._syncBody?.();
    if (this.chute) {
      this.chute.visible = true;
      this.chute.scale.setScalar(1);
    }
    this._setHud(true);
    this.game.audio?.click('cloth', null, 1.2);
    this.game.audio?.ui('streak');
    this._prompt('SECOND CHANCE REDEPLOY · FINAL LIFE · STEER WITH WASD', 4000);
  }

  /** Board the parked AF-29 Peregrine on Northstar runway (or exit it if parked). */
  boardRunwayAircraft() {
    if (this.active || !this.reconModel.root.visible) return false;
    const p = this.game.player;
    if (!p?.alive) return false;
    if (p.position.distanceTo(this.reconPhys.position) > 7.5) return false;

    this.active = true;
    this.phase = 'aircraft';
    this.activeAircraft = 'recon';
    this.pilotMode = true;
    this.cockpitView = false;
    this.parachuteDeployed = false;
    this.viewBlend = 1;
    p.deploymentState = 'aircraft';
    p.deploymentImmunity = 6.0;
    this.reconModel.attachContrails(this.scene);
    this._syncPlayerToAircraft();
    this._setHud(true);
    this._prompt('AF-29 PEREGRINE · [SHIFT/C] THROTTLE · [WASD] PITCH/ROLL · [Q/E] RUDDER · [G] GEAR · [F] EXIT', 5500);
    return true;
  }

  exitRunwayAircraft() {
    if (!this.active || this.phase !== 'aircraft' || this.activeAircraft !== 'recon') return false;
    if (!this.reconPhys.grounded && this.reconPhys.airspeed > 12) {
      return this.jump(); // mid-air exit deploys into skydive!
    }
    const p = this.game.player;
    const sideExit = this.reconModel.root.localToWorld(this._tmp.set(-3.2, 0.4, -0.5)).clone();
    const gSample = this._sampleGround(sideExit.x, sideExit.z);
    sideExit.y = Math.max(sideExit.y, gSample.height + 0.1);
    p.position.copy(sideExit);
    p.velocity.set(0, 0, 0);
    p.grounded = true;
    p.deploymentState = 'on-foot';
    p._syncBody?.();
    this.active = false;
    this.phase = 'idle';
    this.pilotMode = false;
    this.viewBlend = 0;
    this.game.hud?.setAirdrop(false);
    this.game.hud?.prompt('');
    return true;
  }

  togglePilotMode() {
    if (!this.active || this.phase !== 'aircraft' || this.activeAircraft !== 'c130') return false;
    this.pilotMode = !this.pilotMode;
    this._prompt(
      this.pilotMode
        ? 'PILOT CONTROL ACTIVE · [WASD] PITCH/ROLL · [Q/E] YAW · [SHIFT/C] THROTTLE · [G] GEAR · [V] CAM · [P] AUTOPILOT'
        : 'AUTOPILOT ENGAGED · [SPACE] PARATROOP JUMP',
      4000,
    );
    return this.pilotMode;
  }

  jump() {
    if (!this.active || this.phase !== 'aircraft') return false;
    if (this.activeAircraft === 'recon' && this.reconPhys.grounded && this.reconPhys.groundSpeed < 8) {
      return this.exitRunwayAircraft();
    }
    const p = this.game.player;
    const phys = this.currentPhys;
    const model = this.currentModel;
    this.phase = 'freefall';
    this.pilotMode = false;
    this.exitT = 0;
    this.parachuteDeployed = false;
    p.deploymentState = 'deployment';
    p.deploymentImmunity = Math.max(p.deploymentImmunity, 8);
    p.grounded = false;
    p.wasGrounded = false;

    const exitOffset = this.activeAircraft === 'c130' ? this._tmp.set(0, -1.2, 13.5) : this._tmp.set(0, 1.4, -0.5);
    const door = model.root.localToWorld(exitOffset).clone();
    p.position.copy(door);
    p.velocity.copy(phys.velocity).multiplyScalar(0.55).addScaledVector(this._right(), 3.2).setY(-3);
    p.yaw = Math.atan2(-this._dir.x, -this._dir.z);
    p._syncBody?.();
    this.game.audio?.click('cloth', null, 1.1);
    this.game.audio?.ui('streak');
    this._prompt('FREE FALL · STEER WITH WASD · SPACE TO DEPLOY PARACHUTE', 2500);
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

  _clearBotDrops() {
    for (const d of this.botDrops) {
      if (d.chuteMesh?.parent) d.chuteMesh.parent.remove(d.chuteMesh);
    }
    this.botDrops.length = 0;
  }

  /**
   * Board all Battle Royale NPC bots onto the C-130J flight so they jump, skydive,
   * open visible 3D parachutes, and land across the island just like the player.
   */
  prepareBotDrops(bots) {
    this._clearBotDrops();
    if (!Array.isArray(bots) || !bots.length) return;
    const start = this.flightPath[0];
    const end = this.flightPath[this.flightPath.length - 1];
    const axis = end.clone().sub(start);
    const len = Math.max(1, axis.length());
    const fwd = axis.clone().divideScalar(len);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
    const bounds = this.game.level?.getMapBounds?.(this.game.selectedMap) || { minX: -900, maxX: 1100, minZ: -950, maxZ: 950 };
    const span = Math.min(480, (bounds.maxX - bounds.minX) * 0.34);

    // Group by team so duo/squad bots drop near their teammates
    const teamDrop = new Map();
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      let basePlan = teamDrop.get(bot.team);
      if (!basePlan) {
        const jumpT = 0.04 + ((i * 0.6180339887) % 1) * 0.86;
        const sideDist = (Math.random() * 2 - 1) * span;
        basePlan = { jumpT, sideDist };
        teamDrop.set(bot.team, basePlan);
      }
      const jumpT = clamp(basePlan.jumpT + (Math.random() - 0.5) * 0.06, 0.05, 0.88);
      const sideDist = basePlan.sideDist + (Math.random() - 0.5) * 45;
      const along = start.clone().addScaledVector(fwd, jumpT * len);
      const tx = clamp(along.x + right.x * sideDist, bounds.minX + 90, bounds.maxX - 90);
      const tz = clamp(along.z + right.z * sideDist, bounds.minZ + 90, bounds.maxZ - 90);
      let gy = this._sampleGround(tx, tz).height;
      // Avoid dropping bots into deep ocean: pull toward island center if over water
      let fx = tx, fz = tz;
      if (gy < 0.0) {
        const cx = bounds.centerX ?? 110, cz = bounds.centerZ ?? 0;
        fx = tx * 0.55 + cx * 0.45;
        fz = tz * 0.55 + cz * 0.45;
        gy = this._sampleGround(fx, fz).height;
      }

      const chuteMat = this._botChuteMats[bot.team === this.game.player?.team ? 1 : (i % this._botChuteMats.length)];
      const chuteMesh = new THREE.Mesh(this._botChuteGeo, chuteMat);
      chuteMesh.visible = false;
      this.scene.add(chuteMesh);

      bot.brState = 'aircraft';
      bot.deploymentState = 'aircraft';
      bot.alive = true;
      bot.health = bot.maxHealth;
      if (bot.setUnarmedBR) bot.setUnarmedBR();
      else { bot.armor = 0; bot.grenades = 0; bot.hasGun = false; }
      bot.position.copy(start);
      if (bot.model?.root) bot.model.root.visible = false;

      this.botDrops.push({
        bot,
        state: 'aircraft',
        jumpT,
        target: V(fx, gy, fz),
        fallTime: 0,
        chuteMesh,
      });
    }
    this._c130Active = true;
  }

  _updateBotDrops(dt) {
    if (!this.botDrops.length) return;
    const start = this.flightPath[0];
    const end = this.flightPath[this.flightPath.length - 1];
    const axis = end.clone().sub(start);
    const len = Math.max(1, axis.length());
    const fwd = axis.clone().divideScalar(len);
    const pPos = this.flightPhys.position;
    const projT = clamp(pPos.clone().sub(start).dot(fwd) / len, 0, 1);

    let anyInAir = false;
    let anyInPlane = false;
    for (const d of this.botDrops) {
      const bot = d.bot;
      if (!bot.alive) {
        if (d.chuteMesh) d.chuteMesh.visible = false;
        continue;
      }
      if (d.state === 'on-foot') continue;
      anyInAir = true;

      if (d.state === 'aircraft') {
        anyInPlane = true;
        bot.position.copy(pPos);
        if (projT >= d.jumpT || (this.waypointIdx >= this.flightPath.length - 1 && projT > 0.78)) {
          d.state = 'freefall';
          bot.brState = 'freefall';
          bot.deploymentState = 'deployment';
          const door = this.aircraftModel?.root
            ? this.aircraftModel.root.localToWorld(this._tmp.set((Math.random() - 0.5) * 2.5, -1.5, 13.5)).clone()
            : pPos.clone();
          bot.position.copy(door);
          bot.velocity.copy(this.flightPhys.velocity).multiplyScalar(0.35).setY(-6);
          bot.yaw = Math.atan2(-(d.target.x - bot.position.x), -(d.target.z - bot.position.z));
          if (bot.model?.root) {
            bot.model.root.visible = true;
            bot.model.root.position.copy(bot.position);
            bot.model.root.rotation.y = bot.yaw;
          }
        }
        continue;
      }

      const dx = d.target.x - bot.position.x;
      const dz = d.target.z - bot.position.z;
      const hDist = Math.hypot(dx, dz);
      const gy = this._sampleGround(bot.position.x, bot.position.z).height;
      const alt = bot.position.y - gy;

      if (d.state === 'freefall') {
        d.fallTime += dt;
        bot.velocity.y = Math.max(-42, bot.velocity.y - 18 * dt);
        if (hDist > 2) {
          const sp = Math.min(18, hDist);
          bot.velocity.x = damp(bot.velocity.x, (dx / hDist) * sp, 3.0, dt);
          bot.velocity.z = damp(bot.velocity.z, (dz / hDist) * sp, 3.0, dt);
        }
        bot.position.addScaledVector(bot.velocity, dt);
        if (alt <= 85 || d.fallTime >= 2.2) {
          d.state = 'chute';
          bot.brState = 'chute';
          bot.deploymentState = 'airborne';
          if (d.chuteMesh) d.chuteMesh.visible = true;
        }
      } else if (d.state === 'chute') {
        bot.velocity.y = damp(bot.velocity.y, -8.5, 5.0, dt);
        if (hDist > 1.5) {
          const sp = Math.min(18, hDist * 0.9);
          bot.velocity.x = damp(bot.velocity.x, (dx / hDist) * sp, 4.0, dt);
          bot.velocity.z = damp(bot.velocity.z, (dz / hDist) * sp, 4.0, dt);
        } else {
          bot.velocity.x = damp(bot.velocity.x, 0, 5.0, dt);
          bot.velocity.z = damp(bot.velocity.z, 0, 5.0, dt);
        }
        bot.position.addScaledVector(bot.velocity, dt);
        if (d.chuteMesh) {
          d.chuteMesh.position.copy(bot.position).addScaledVector(UP, 4.3);
          d.chuteMesh.rotation.y = bot.yaw;
        }
      }

      if (hDist > 1) bot.yaw = Math.atan2(-dx, -dz);
      if (bot.model?.root) {
        bot.model.root.position.copy(bot.position);
        bot.model.root.rotation.y = bot.yaw;
      }

      if (bot.position.y <= gy + 0.45) {
        d.state = 'on-foot';
        if (d.chuteMesh) d.chuteMesh.visible = false;
        bot.position.set(bot.position.x, Math.max(gy, -0.35), bot.position.z);
        bot.brState = 'on-foot';
        bot.deploymentState = 'on-foot';
        bot.spawnAtDrop?.(bot.position, bot.yaw);
      }
    }

    if (!anyInAir) {
      this._c130Active = false;
      if (!this.active && this.plane) {
        this.plane.visible = false;
        this.aircraftModel?.detachContrails();
      }
    } else if (!anyInPlane && !this.active && this.plane) {
      this.plane.visible = false;
      this.aircraftModel?.detachContrails();
    }
  }

  cancel() {
    clearTimeout(this._landTimer);
    this.active = false;
    this._c130Active = false;
    this.phase = 'idle';
    this.pilotMode = false;
    this.parachuteDeployed = false;
    this.landingTarget = null;
    this.viewBlend = 0;
<<<<<<< Updated upstream
    // The drop zone belongs to the insertion that is being cancelled: leaving it behind would keep
    // the marker on the tactical map of the next (non-BR) match and keep steering the corridor.
    this.clearLandingTarget();
=======
    this._clearBotDrops();
>>>>>>> Stashed changes
    if (this.chute) this.chute.visible = false;
    if (this.plane) this.plane.visible = false;
    this.aircraftModel?.detachContrails();
    this.game.hud?.setAirdrop(false);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    // Even if player is on foot, keep parked/flying recon plane synced to ground if visible
    if (this.reconModel?.root?.visible && (!this.active || this.activeAircraft !== 'recon')) {
      const wind = this.game.ambience?.wind || null;
      this.reconPhys.step(dt, { throttleSet: 0, brake: true }, wind, (x, z) => this._sampleGround(x, z));
      this.reconModel.syncFromPhysics(this.reconPhys, this.time + dt, false, false);
    }

    if (!this.game.started || this.game.paused) return;

    // Keep C-130 flying for dropping NPCs even after the player has jumped or landed
    if (this._c130Active && this.botDrops.length > 0) {
      if (!this.active || (this.phase !== 'aircraft' && this.phase !== 'freefall' && this.phase !== 'chute')) {
        if (this.plane && this.plane.visible && this.activeAircraft === 'c130') {
          const target = this.flightPath[Math.min(this.waypointIdx, this.flightPath.length - 1)];
          if (this.flightPhys.position.distanceTo(target) < 42 && this.waypointIdx < this.flightPath.length - 1) {
            this.waypointIdx++;
          }
          const ctrl = this.flightPhys.computeAutopilot(target, this.flightSpeed);
          this.flightPhys.step(dt, ctrl, this.game.ambience?.wind, (x, z) => this._sampleGround(x, z));
          this.aircraftModel.syncFromPhysics(this.flightPhys, this.time + dt, true, true);
        }
      }
      this._updateBotDrops(dt);
    }

    if (!this.active) return;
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
        const stillInPlane = this.botDrops.some((d) => d.state === 'aircraft');
        if (this.plane && this.activeAircraft === 'c130' && !stillInPlane) {
          this.plane.visible = false;
          this.aircraftModel.detachContrails();
        }
      }
    }
    this._setHud(this.active);
  }

  _readPilotInputs(phys) {
    const inp = this.game.input;
    const pitch = (inp.is('back') ? 1 : 0) - (inp.is('forward') ? 1 : 0);
    const roll = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
    const yaw = (inp.is('leanLeft') ? 1 : 0) - (inp.is('leanRight') ? 1 : 0);
    const throttleDelta = (inp.is('sprint') ? 0.85 : 0) - (inp.is('crouch') ? 0.85 : 0);
    const brake = inp.is('jump') && phys.grounded;

    if (inp.pressed?.has('KeyG')) {
      phys.gearTarget = phys.gearTarget > 0.5 ? 0 : 1;
      this._prompt(`LANDING GEAR ${phys.gearTarget ? 'DOWN' : 'RETRACTED'}`, 1400);
    }
    if (inp.pressed?.has('KeyB')) {
      phys.flaps = phys.flaps > 0.5 ? 0 : 1;
      this._prompt(`FLAPS ${phys.flaps ? 'EXTENDED (TAKEOFF/LAND)' : 'RETRACTED'}`, 1400);
    }
    if (inp.pressed?.has('KeyV')) {
      this.cockpitView = !this.cockpitView;
    }
    return { pitch, roll, yaw, throttleDelta, brake };
  }

  _updateAircraft(dt) {
    const inp = this.game.input;
    if (this.activeAircraft === 'c130' && inp.pressed?.has('KeyP')) {
      this.togglePilotMode();
    }
    if (this.activeAircraft === 'recon' && inp.justPressed?.('interact') && this.time > 0.3) {
      this.exitRunwayAircraft();
      return;
    }

    const phys = this.currentPhys;
    const model = this.currentModel;
    const wind = this.game.ambience?.wind || null;
    let ctrl;
    if (this.pilotMode) {
      ctrl = this._readPilotInputs(phys);
    } else {
      const target = this.flightPath[this.waypointIdx] || this.flightPath[0];
      if (phys.position.distanceTo(target) < 42) {
        this.waypointIdx++;
        if (this.waypointIdx >= this.flightPath.length) {
          this.waypointIdx = 1;
          const startPt = this.flightPath[0];
          const d = this.flightPath[1].clone().sub(startPt).setY(0).normalize();
          phys.reset(startPt, Math.atan2(-d.x, -d.z), this.flightSpeed, false);
        }
      }
      ctrl = phys.computeAutopilot(target, this.flightSpeed);
    }

    phys.step(dt, ctrl, wind, (x, z) => this._sampleGround(x, z));

    // Keep aircraft inside generous world airspace so player can always turn back
    const b = this.game.level?.getMapBounds?.() || { minX: -520, maxX: 740, minZ: -640, maxZ: 640 };
    const pad = 260;
    if (phys.position.x < b.minX - pad || phys.position.x > b.maxX + pad || phys.position.z < b.minZ - pad || phys.position.z > b.maxZ + pad) {
      const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
      const toCenter = _tmpVec(cx - phys.position.x, 0, cz - phys.position.z).normalize();
      const targetYaw = Math.atan2(-toCenter.x, -toCenter.z);
      phys.orientation.slerp(new THREE.Quaternion().setFromAxisAngle(UP, targetYaw), Math.min(1, dt * 1.5));
    }

    model.root.visible = true;
    const rampOpen = this.activeAircraft === 'c130' && !this.pilotMode;
    model.syncFromPhysics(phys, this.time, rampOpen, this.time > 1.0);

    this._dir.set(0, 0, -1).applyQuaternion(phys.orientation).normalize();
    this._planeVel.copy(phys.velocity);
    this._syncPlayerToAircraft();
    this._resolveGround();
    this.altitude = Math.max(0, phys.position.y - this.groundY);
  }

  _syncPlayerToAircraft() {
    const p = this.game.player;
    const phys = this.currentPhys;
    const model = this.currentModel;
    model.root.updateMatrixWorld(true);
    const localSeat = this.activeAircraft === 'c130'
      ? (this.pilotMode ? this._tmp.set(0, 0.75, -12.4) : this._tmp.set(0, -0.6, 8.2))
      : this._tmp.set(0, 0.35, -2.2);
    const seat = model.root.localToWorld(localSeat);
    p.position.copy(seat);
    p.velocity.copy(phys.velocity);
    p.yaw = Math.atan2(-this._dir.x, -this._dir.z);
    p.pitch = 0;
    p.grounded = false;
    p._syncBody?.();
  }

  _updateDescent(dt) {
    const p = this.game.player;
    this._resolveGround();
    this.altitude = Math.max(0, p.position.y - this.groundY);

    // Keep C-130 flying cleanly out along the corridor on autopilot
    if (this.plane && this.plane.visible && this.activeAircraft === 'c130') {
      const target = this.flightPath[Math.min(this.waypointIdx, this.flightPath.length - 1)];
      if (this.flightPhys.position.distanceTo(target) < 42 && this.waypointIdx < this.flightPath.length - 1) {
        this.waypointIdx++;
      }
      const ctrl = this.flightPhys.computeAutopilot(target, this.flightSpeed);
      this.flightPhys.step(dt, ctrl, this.game.ambience?.wind, (x, z) => this._sampleGround(x, z));
      this.aircraftModel.syncFromPhysics(this.flightPhys, this.time, true, true);
    }

    const wind = this.game.ambience?.wind;
    const steer = this._readSteer();
    const steerX = steer.x, steerZ = steer.z;
    const steerMag = Math.abs(steerX) + Math.abs(steerZ);
    const fwd = p.forward(this._steerFwd);
    const rgt = p.right(this._steerRight);

    if (this.phase === 'freefall') {
      this.exitT += dt;
      this.viewBlend = damp(this.viewBlend, 1, 4.5, dt);
      const wx = wind ? wind.x * 0.15 : 0;
      const wz = wind ? wind.z * 0.15 : 0;
      if (this.landingTarget) {
        const dx = this.landingTarget.x - p.position.x, dz = this.landingTarget.z - p.position.z;
        const dist = Math.hypot(dx, dz);
        const speed = dist > 2 ? Math.min(26, dist * 0.85) : 0;
        const tx = dist > 2 ? (dx / dist) * speed : 0;
        const tz = dist > 2 ? (dz / dist) * speed : 0;
        p.velocity.x = damp(p.velocity.x, tx + wx, 2.2, dt);
        p.velocity.z = damp(p.velocity.z, tz + wz, 2.2, dt);
      } else {
        p.velocity.x = damp(p.velocity.x, wx, 0.7, dt);
        p.velocity.z = damp(p.velocity.z, wz, 0.7, dt);
      }
      // Steering: the on-screen prompt promises "FREE FALL · STEER WITH WASD", but the free fall
      // used to read no input at all, so the descent could not be influenced in any way.
      const glide = 30.0, strafe = 22.0;
      if (steerMag > 0.01) {
        const tx = fwd.x * steerZ * glide + rgt.x * steerX * strafe;
        const tz = fwd.z * steerZ * glide + rgt.z * steerX * strafe;
        p.velocity.x = damp(p.velocity.x, tx, 2.4, dt);
        p.velocity.z = damp(p.velocity.z, tz, 2.4, dt);
      } else {
        // No manual input: point the fall at the selected drop zone.
        const g = this._glideToTarget(30);
        if (g) {
          p.velocity.x = damp(p.velocity.x, g.x, 2.0, dt);
          p.velocity.z = damp(p.velocity.z, g.z, 2.0, dt);
        } else {
          // Air resistance: the exit speed (0.55 x the aircraft's ~56 m/s) bleeds off, so the
          // player lands roughly below the aircraft instead of 165 m downrange. On the smaller
          // maps that drift carried the landing off the island and into the void.
          p.velocity.x = damp(p.velocity.x, 0, 0.5, dt);
          p.velocity.z = damp(p.velocity.z, 0, 0.5, dt);
        }
      }
      if (p.velocity.y < -48) p.velocity.y = -48;
      if (this.altitude <= 55 && this.altitude > 1.5) this.deployParachute();
    } else {
      this.viewBlend = damp(this.viewBlend, 1, 6, dt);
      const glide = 18.0, strafe = 12.0;
      const wx = wind ? wind.x * 0.35 : 0;
      const wz = wind ? wind.z * 0.35 : 0;
<<<<<<< Updated upstream
      let tx = fwd.x * steerZ * glide + rgt.x * steerX * strafe + wx;
      let tz = fwd.z * steerZ * glide + rgt.z * steerX * strafe + wz;
      if (steerMag <= 0.01) {
        // The old code damped the horizontal velocity towards ZERO and then added a small assist on
        // top of it. The assist could never win: the damp removed ~3.4*v per second while the
        // assist added at most 9.5 m/s^2, so the steady state was a drift of ~2.8 m/s towards the
        // target - the selected drop zone was never reached (694 m off in the 1.2 km world).
        // Glide towards the target instead, at a speed that scales with the remaining distance.
        const g = this._glideToTarget(26);
        if (g) { tx = g.x; tz = g.z; }
=======
      const tx = fwd.x * steerZ * glide + rgt.x * steerX * strafe + wx;
      const tz = fwd.z * steerZ * glide + rgt.z * steerX * strafe + wz;
      p.velocity.x = damp(p.velocity.x, tx, 3.4, dt);
      p.velocity.z = damp(p.velocity.z, tz, 3.4, dt);
      p.velocity.y = damp(p.velocity.y, -6.8, 4.5, dt);

      if (this.landingTarget && Math.abs(steerX) + Math.abs(steerZ) < 0.01) {
        const dx = this.landingTarget.x - p.position.x, dz = this.landingTarget.z - p.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.5) {
          const speed = Math.min(22, dist * 1.15);
          p.velocity.x = damp(p.velocity.x, (dx / dist) * speed, 5.2, dt);
          p.velocity.z = damp(p.velocity.z, (dz / dist) * speed, 5.2, dt);
        }
>>>>>>> Stashed changes
      }
      p.velocity.x = damp(p.velocity.x, tx, 3.0, dt);
      p.velocity.z = damp(p.velocity.z, tz, 3.0, dt);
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

    if ((p.grounded && this.altitude < 1.6) || (this.altitude <= 0.85 && this.time > 2)) this.touchdown();
  }

  _sampleGround(x, z) {
    if (this.game.level?.sampleGround) {
      return this.game.level.sampleGround(x, z);
    }
    return { height: 0, onRunway: false, surface: 'dirt' };
  }

  /** Steering input: x = strafe (right +), z = forward (+). Keyboard or touch stick. */
  _readSteer() {
    const inp = this.game.input;
    let steerX = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
    let steerZ = (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0);
    if (inp.touchActive && inp.moveVector) {
      steerX = inp.moveVector.x;
      steerZ = -inp.moveVector.y;
    }
    return { x: steerX, z: steerZ };
  }

  /**
   * Horizontal velocity that glides towards the selected drop zone.
   *
   * The speed scales with the remaining distance so the player actually arrives instead of
   * drifting towards it at a fraction of a metre per second, and so the arrival is a smooth
   * deceleration instead of an overshoot: the player leaves the aircraft with the C-130's
   * ~56 m/s and has to bleed it off before the canopy opens.
   * @returns {{x:number,z:number}|null} null when no drop zone is selected.
   */
  _glideToTarget(maxSpeed = 26) {
    const t = this.landingTarget;
    const p = this.game.player;
    if (!t || !p) return null;
    const dx = t.x - p.position.x, dz = t.z - p.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return { x: 0, z: 0 };
    const speed = Math.min(maxSpeed, dist * 0.5);
    return { x: (dx / dist) * speed, z: (dz / dist) * speed };
  }

  _resolveGround() {
    this._groundProbe -= 1;
    if (this._groundProbe > 0) return;
    this._groundProbe = 4;
    const p = this.game.player;
    const sample = this._sampleGround(p.position.x, p.position.z);
    const o = new THREE.Vector3(p.position.x, p.position.y + 1.5, p.position.z);
    const hit = this.game.physics?.raycast(o, DOWN, 500, 1);
    this.groundY = Math.max(sample.height, hit ? hit.point.y : -10);
  }

  _right() {
    const p = this.game.player;
    return p.right(new THREE.Vector3()).setY(0).normalize();
  }

  getView() {
    if (!this.active) return null;
    if (this.phase === 'aircraft') {
      return {
        mode: 'aircraft',
        plane: this.currentModel.root,
        phys: this.currentPhys,
        pilotMode: this.pilotMode,
        cockpit: this.cockpitView,
        kind: this.activeAircraft,
        blend: 1,
        dir: this._dir,
      };
    }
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
    const phys = this.currentPhys;
    hud.setAirdrop(active, this.altitude, {
      phase: this.phase,
      pilotMode: this.pilotMode,
      airspeed: phys ? Math.round(phys.airspeed * 1.94384) : 0, // knots
      throttle: phys ? Math.round(phys.throttle * 100) : 0,
      gear: phys ? phys.gearTarget > 0.5 : true,
      flaps: phys ? phys.flaps > 0.5 : false,
      stalling: phys ? phys.stalling : false,
      remaining: this.game.actors?.reduce((n, a) => n + (a.alive ? 1 : 0), 0) ?? 0,
      target: this.landingTarget,
      distance: this.landingTarget
        ? Math.hypot(this.game.player.position.x - this.landingTarget.x, this.game.player.position.z - this.landingTarget.z)
        : 0,
    });
  }
}

function _tmpVec(x, y, z) { return new THREE.Vector3(x, y, z); }
