import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';
import { G } from '../core/Physics.js';
import { simplifiedGeometry } from '../render/Lod.js';
import { IS_ULTRA } from '../config/edition.js';
// Static import is deliberate: the Ultra model builder is side-effect free and the runtime guard
// below leaves the Standard vehicle path untouched.
import { buildUltraVehicleBody, buildUltraVehicleWheel } from '../ultra/UltraVehicleModels.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _invQ = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

const SURFACE_GRIP = Object.freeze({
  concrete: 1.08,
  dirt: 0.92,
  sand: 0.72,
  water: 0.42,
  metal: 0.66,
  wood: 0.78,
  glass: 0.58,
  gravel: 0.8,
});

/** Resolve longitudinal and lateral tire forces against one shared friction budget. */
export function constrainTireForces(longitudinal, lateral, maxForce, out = {}) {
  const safeLongitudinal = Number.isFinite(longitudinal) ? longitudinal : 0;
  const safeLateral = Number.isFinite(lateral) ? lateral : 0;
  const limit = Math.max(0, Number.isFinite(maxForce) ? maxForce : 0);
  const magnitude = Math.hypot(safeLongitudinal, safeLateral);
  const scale = magnitude > limit && magnitude > 1e-8 ? limit / magnitude : 1;
  out.longitudinal = safeLongitudinal * scale;
  out.lateral = safeLateral * scale;
  return out;
}

/** Helper to normalize, decimate for runtime FPS, and center any Poly Haven cached prop onto an oriented mesh group. */
function buildNormalizedProp(propData, targetSize, axisAlign = null, matOverride = null, maxTris = 420) {
  if (!propData?.parts?.length) return null;
  const grp = new THREE.Group();
  for (const part of propData.parts) {
    const geo = maxTris ? simplifiedGeometry(part.geo, maxTris, 0.015) : part.geo;
    const mesh = new THREE.Mesh(geo, matOverride || part.mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);
  }
  const bb = new THREE.Box3().setFromObject(grp);
  const sz = bb.getSize(new THREE.Vector3());
  const c = bb.getCenter(new THREE.Vector3());
  for (const child of grp.children) child.position.sub(c);

  const wrap = new THREE.Group();
  wrap.add(grp);
  if (axisAlign === 'wheel') {
    // Orient thin wheel thickness axis onto local +X so X is axle and YZ is tread circle
    if (sz.y <= sz.x && sz.y <= sz.z) grp.rotation.z = Math.PI / 2;
    else if (sz.z <= sz.x && sz.z <= sz.y) grp.rotation.y = Math.PI / 2;
  }
  wrap.updateMatrixWorld(true);
  const bb2 = new THREE.Box3().setFromObject(wrap);
  const sz2 = bb2.getSize(new THREE.Vector3());
  const curMax = Math.max(sz2.x, sz2.y, sz2.z, 1e-4);
  if (axisAlign === 'wheel') {
    const treadDia = Math.max(sz2.y, sz2.z, 1e-4);
    const s = targetSize / treadDia;
    grp.scale.set(Math.min(0.32 / Math.max(sz2.x, 1e-4), s * 1.15), s, s);
  } else {
    grp.scale.setScalar(targetSize / curMax);
  }
  return wrap;
}

/**
 * 4x4 Tactical Vehicle with fixed-timestep (60 Hz) 4-wheel raycast suspension,
 * surface-aware combined-slip tire forces, anti-roll bars, lateral slip & handbrake drift, turbo boost,
 * horizontal hull collision sweeps, brake/headlights, and two detailed PBR chassis variants:
 *   - 'mrap': Armored 4x4 Tactical Humvee / MRAP w/ sloped armor panels, turret mount, spare tyre & jerrycan
 *   - 'buggy': Open-Frame Fast Attack Recon Buggy w/ tubular exoskeleton rollcage, coilovers & V6 bay
 */
export class TacticalVehicle {
  static FIXED_DT = 1 / 60;

  constructor(game, spawnPos, yaw = 0, variant = 'mrap') {
    this.game = game;
    this.scene = game.renderer.scene;
    this.variant = variant;
    // Ultra: 120–144 Hz vehicle integration with load-sensitive tire grip. Standard stays 60 Hz.
    const hz = Math.min(240, Math.max(60, Number(game?.settings?.physicsHz) || 60));
    this.fixedDt = 1 / hz;
    this.maxSteps = Math.max(8, Math.ceil(hz / 7.5));
    this.highQuality = hz >= 120;

    const isBuggy = variant === 'buggy';
    this.mass = isBuggy ? 1180 : 1780;
    this.inertia = isBuggy
      ? new THREE.Vector3(1750, 2250, 920)
      : new THREE.Vector3(2600, 3400, 1380);
    this.maxSpeedFwd = isBuggy ? 34 : 29;
    this.engineForce = isBuggy ? 4900 : 5400;

    this.position = spawnPos.clone();
    this.velocity = new THREE.Vector3();
    this.orientation = new THREE.Quaternion().setFromAxisAngle(_up, yaw);
    this.angularVelocity = new THREE.Vector3();

    this.wheelBase = isBuggy ? 2.75 : 2.95;
    this.trackWidth = isBuggy ? 1.88 : 1.92;
    this.wheelRadius = isBuggy ? 0.44 : 0.46;
    this.restLength = isBuggy ? 0.50 : 0.46;
    this.springK = isBuggy ? 26000 : 34000;
    this.damperK = isBuggy ? 4300 : 5600;
    this.antiRollK = isBuggy ? 4200 : 5800;

    const wx = isBuggy ? 0.96 : 0.98;
    const fz = isBuggy ? -1.38 : -1.48;
    const rz = isBuggy ? 1.36 : 1.44;
    this.wheels = [
      { local: new THREE.Vector3(-wx, 0.48, fz), front: true, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(wx, 0.48, fz), front: true, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(-wx, 0.48, rz), front: false, comp: 0, spin: 0, steer: 0, grounded: false },
      { local: new THREE.Vector3(wx, 0.48, rz), front: false, comp: 0, spin: 0, steer: 0, grounded: false },
    ];

    this.steerAngle = 0;
    this.speed = 0;
    this.braking = false;
    this.turbo = false;
    this.driver = null;
    this._accum = 0;
    this._dustAccum = 0;
    this._hitCooldown = 0;
    this._hudAccum = 0;
    this._buildMesh();
    this.syncMesh();
  }

  _buildUltraMesh() {
    const root = new THREE.Group();
    root.name = this.variant === 'buggy' ? 'Tactical_Buggy_Ultra' : 'Tactical_4x4_Ultra';
    const quality = Math.max(1, Math.min(3, Number(this.game.settings?.quality) || (this.highQuality ? 2 : 1)));
    const body = buildUltraVehicleBody({
      variant: this.variant,
      mats: this.game.materials,
      highQuality: this.highQuality || quality >= 2,
      quality,
    });
    const materials = body.userData.materials;
    root.add(body);
    this.chassis = body;
    this._brakeMat = body.userData.brakeMaterial || null;

    this.wheelMeshes = [];
    for (const w of this.wheels) {
      const steerGrp = new THREE.Group();
      steerGrp.position.copy(w.local);
      const spinGrp = new THREE.Group();
      const wheelModel = buildUltraVehicleWheel({
        diameter: this.wheelRadius * 2,
        width: this.variant === 'buggy' ? 0.29 : 0.32,
        highQuality: this.highQuality || quality >= 2,
        quality,
        materials,
        variant: this.variant,
      });
      if (w.local.x < 0) wheelModel.rotation.y = Math.PI;
      spinGrp.add(wheelModel);
      steerGrp.add(spinGrp);

      // Visible coilover, damper and triangulated wishbone links.
      const inward = w.local.x < 0 ? 0.24 : -0.24;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.55, 8), materials.chrome);
      strut.position.set(inward, 0.18, 0);
      strut.rotation.z = w.local.x < 0 ? -0.63 : 0.63;
      strut.castShadow = true;
      steerGrp.add(strut);

      const springPoints = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const angle = t * Math.PI * 8;
        springPoints.push(new THREE.Vector3(
          inward + Math.cos(angle) * 0.075,
          0.04 + t * 0.38,
          Math.sin(angle) * 0.075,
        ));
      }
      const spring = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(springPoints), 28, 0.012, 5, false),
        materials.frame,
      );
      spring.castShadow = true;
      steerGrp.add(spring);

      for (const dz of [-0.24, 0.24]) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 6), materials.frame);
        arm.position.set(inward * 0.55, -0.11, dz * 0.5);
        arm.rotation.z = w.local.x < 0 ? -1.1 : 1.1;
        arm.rotation.y = dz > 0 ? 0.45 : -0.45;
        arm.castShadow = true;
        steerGrp.add(arm);
      }

      root.add(steerGrp);
      this.wheelMeshes.push({ steerGrp, spinGrp });
    }

    this.root = root;
    this.scene.add(root);
  }

  _buildMesh() {
    // Ultra's budget profile runs 60 Hz physics but still receives the reduced-detail model kit.
    // The Standard branch below remains the original implementation unchanged.
    const ultraQuality = Math.max(0, Number(this.game.settings?.quality) || 0);
    if (IS_ULTRA && (this.highQuality || ultraQuality >= 1)) {
      this._buildUltraMesh();
      return;
    }

    const root = new THREE.Group();
    root.name = this.variant === 'buggy' ? 'Tactical_Buggy' : 'Tactical_4x4';

    const mats = this.game.materials;
    const isBuggy = this.variant === 'buggy';
    const basePaint = mats?.get(isBuggy ? 'sand' : 'militaryOlive');
    const metalTex = mats?.get('metalSheet');
    const steelTex = mats?.get('steelPlate');

    const matArmor = new THREE.MeshStandardMaterial({
      color: isBuggy ? 0xb49664 : 0x454f3b,
      map: basePaint?.map || metalTex?.map || null,
      normalMap: metalTex?.normalMap || basePaint?.normalMap || null,
      roughnessMap: metalTex?.roughnessMap || null,
      roughness: 0.54,
      metalness: 0.42,
    });
    const matFrame = new THREE.MeshStandardMaterial({
      color: 0x1e2226,
      map: steelTex?.map || null,
      normalMap: steelTex?.normalMap || null,
      roughness: 0.46,
      metalness: 0.72,
    });
    const matChrome = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.25, metalness: 0.88 });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x162730, roughness: 0.08, metalness: 0.85, transparent: true, opacity: 0.62,
    });
    const matSeat = new THREE.MeshStandardMaterial({ color: 0x262421, roughness: 0.85, metalness: 0.08 });
    const matTire = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.88, metalness: 0.06 });
    const matTailOff = new THREE.MeshStandardMaterial({ color: 0x6e1410, emissive: 0x550805, emissiveIntensity: 0.5, roughness: 0.3 });
    this._brakeMat = matTailOff;
    const matHL = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
    const matBeacon = new THREE.MeshBasicMaterial({ color: 0xf5c85c });

    mats?.applyUnify?.(matArmor, 'prop');
    mats?.applyUnify?.(matFrame, 'prop');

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
    const addTube = (ax, ay, az, bx, by, bz, r = 0.042, mat = matFrame) => {
      const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
      const len = a.distanceTo(b);
      if (len < 1e-4) return null;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(_up, b.clone().sub(a).normalize());
      m.castShadow = true;
      chassis.add(m);
      return m;
    };

    if (isBuggy) {
      // Sloped ballistic skid tub & nose cone
      add(new THREE.BoxGeometry(1.42, 0.34, 3.85), matFrame, 0, 0.48, 0.04);
      add(new THREE.BoxGeometry(1.36, 0.24, 1.35), matArmor, 0, 0.72, -1.24, 0.14, 0, 0);
      add(new THREE.BoxGeometry(1.52, 0.22, 0.85), matArmor, 0, 0.78, 1.48); // rear deck
      // Bucket seats + dashboard + steering wheel inside open cage
      for (const sx of [-0.36, 0.36]) {
        add(new THREE.BoxGeometry(0.42, 0.12, 0.44), matSeat, sx, 0.68, 0.18, 0, 0, 0, false);
        add(new THREE.BoxGeometry(0.42, 0.64, 0.12), matSeat, sx, 0.98, 0.38, -0.18, 0, 0, false);
      }
      add(new THREE.BoxGeometry(1.24, 0.18, 0.32), matFrame, 0, 0.92, -0.58);
      add(new THREE.TorusGeometry(0.15, 0.022, 8, 14), matSeat, -0.36, 1.02, -0.36, 0.38, 0, 0, false);
      // Exposed rear engine block + dual slanted chrome exhaust stacks
      add(new THREE.BoxGeometry(0.68, 0.44, 0.65), matChrome, 0, 0.96, 1.36);
      for (const ex of [-0.26, 0.26]) addTube(ex, 0.98, 1.52, ex * 1.15, 1.42, 1.98, 0.042, matChrome);
      // Tubular exoskeleton rollcage & lightbar
      for (const sx of [-0.66, 0.66]) {
        addTube(sx, 0.62, -1.75, sx, 0.96, -0.62, 0.044);
        addTube(sx, 0.96, -0.62, sx * 0.88, 1.62, -0.18, 0.045);
        addTube(sx * 0.88, 1.62, -0.18, sx * 0.88, 1.62, 0.92, 0.045);
        addTube(sx * 0.88, 1.62, 0.92, sx, 0.78, 1.85, 0.044);
        addTube(sx, 0.55, -0.62, sx, 0.55, 1.05, 0.038);
      }
      addTube(-0.58, 1.62, -0.18, 0.58, 1.62, -0.18, 0.044);
      addTube(-0.58, 1.62, 0.92, 0.58, 1.62, 0.92, 0.044);
      addTube(-0.74, 0.54, -2.02, 0.74, 0.54, -2.02, 0.055);
      addTube(-0.74, 0.54, -2.02, -0.58, 0.84, -1.85, 0.04);
      addTube(0.74, 0.54, -2.02, 0.58, 0.84, -1.85, 0.04);
      addTube(-0.58, 0.84, -1.85, 0.58, 0.84, -1.85, 0.04);
      // Roof auxiliary LED spotlights + front & tail lights
      add(new THREE.BoxGeometry(0.92, 0.09, 0.11), matFrame, 0, 1.69, -0.2, 0, 0, 0, false);
      for (const lx of [-0.32, -0.11, 0.11, 0.32]) add(new THREE.BoxGeometry(0.14, 0.06, 0.04), matHL, lx, 1.69, -0.26, 0, 0, 0, false);
      for (const hx of [-0.48, 0.48]) {
        add(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), matHL, hx, 0.76, -1.9, Math.PI / 2, 0, 0, false);
        add(new THREE.BoxGeometry(0.22, 0.1, 0.05), matTailOff, hx, 0.72, 1.94, 0, 0, 0, false);
      }
    } else {
      // Armored 4x4 Tactical Humvee / MRAP: beveled hood + armored cabin + roof weapon mount + bullbar
      const hullShape = new THREE.Shape();
      hullShape.moveTo(-2.22, 0.44);
      hullShape.lineTo(-2.18, 0.94);
      hullShape.lineTo(-1.02, 1.04);
      hullShape.lineTo(-0.52, 1.66);
      hullShape.lineTo(1.22, 1.66);
      hullShape.lineTo(1.52, 1.08);
      hullShape.lineTo(2.22, 1.02);
      hullShape.lineTo(2.24, 0.46);
      hullShape.closePath();
      const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.72, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
      hullGeo.rotateY(Math.PI / 2);
      hullGeo.translate(-0.86, 0, 0);
      add(hullGeo, matArmor, 0, 0, 0);

      // Matte black roof armor + louver hood vents + flared fender arches
      add(new THREE.BoxGeometry(1.76, 0.07, 1.78), matFrame, 0, 1.68, 0.35);
      add(new THREE.BoxGeometry(1.06, 0.05, 0.56), matFrame, 0, 1.03, -1.56);
      add(new THREE.BoxGeometry(1.44, 0.28, 0.08), matFrame, 0, 0.72, -2.21); // grille
      // Armored sloped windshield & side ballistic windows
      add(new THREE.PlaneGeometry(1.54, 0.56), matGlass, 0, 1.38, -0.78, -0.68, 0, 0, false);
      for (const sx of [-0.92, 0.92]) {
        const yRot = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
        add(new THREE.PlaneGeometry(0.76, 0.42), matGlass, sx, 1.36, -0.02, 0, yRot, 0, false);
        add(new THREE.PlaneGeometry(0.68, 0.42), matGlass, sx, 1.36, 0.82, 0, yRot, 0, false);
        // Side step bars & wheel arch flares
        add(new THREE.BoxGeometry(0.16, 0.07, 1.55), matFrame, sx * 1.02, 0.42, 0.02);
        add(new THREE.BoxGeometry(0.22, 0.14, 0.92), matFrame, sx * 0.99, 0.96, -1.48);
        add(new THREE.BoxGeometry(0.22, 0.14, 0.92), matFrame, sx * 0.99, 0.96, 1.44);
      }
      // Heavy front winch bullbar & rear tow bumper
      add(new THREE.BoxGeometry(2.04, 0.22, 0.24), matFrame, 0, 0.54, -2.32);
      add(new THREE.BoxGeometry(0.95, 0.18, 0.18), matChrome, 0, 0.68, -2.35); // winch drum
      addTube(-0.68, 0.64, -2.36, -0.68, 1.06, -2.24, 0.036);
      addTube(0.68, 0.64, -2.36, 0.68, 1.06, -2.24, 0.036);
      addTube(-0.68, 1.06, -2.24, 0.68, 1.06, -2.24, 0.036);
      add(new THREE.BoxGeometry(2.04, 0.24, 0.22), matFrame, 0, 0.54, 2.28);
      // Roof turret cupola + heavy .50 barrel + spotlight bar
      add(new THREE.CylinderGeometry(0.46, 0.5, 0.14, 16), matFrame, 0, 1.76, 0.32);
      add(new THREE.BoxGeometry(0.24, 0.22, 0.42), matFrame, 0, 1.94, 0.12);
      add(new THREE.CylinderGeometry(0.028, 0.034, 1.05, 8), matChrome, 0, 1.95, -0.46, Math.PI / 2, 0, 0);
      add(new THREE.BoxGeometry(1.18, 0.09, 0.12), matFrame, 0, 1.75, -0.48, 0, 0, 0, false);
      for (const lx of [-0.42, -0.14, 0.14, 0.42]) add(new THREE.BoxGeometry(0.18, 0.06, 0.04), matHL, lx, 1.75, -0.55, 0, 0, 0, false);
      // Headlights + amber markers + rear brake lights
      for (const s of [-0.68, 0.68]) {
        add(new THREE.BoxGeometry(0.24, 0.14, 0.06), matHL, s, 0.78, -2.24, 0, 0, 0, false);
        add(new THREE.BoxGeometry(0.12, 0.08, 0.06), matBeacon, s * 1.18, 0.86, -2.24, 0, 0, 0, false);
        add(new THREE.BoxGeometry(0.24, 0.14, 0.06), matTailOff, s, 0.78, 2.27, 0, 0, 0, false);
      }
      // Tailgate mounted Poly Haven Jerrycan & Ammo Box
      const jProp = buildNormalizedProp(this.game.level?.props?.jerrycan, 0.48);
      if (jProp) { jProp.position.set(0.56, 1.02, 2.26); chassis.add(jProp); }
      const aProp = buildNormalizedProp(this.game.level?.props?.ammo, 0.46);
      if (aProp) { aProp.position.set(-0.56, 1.0, 2.24); chassis.add(aProp); }
    }

    // Rear spare wheel assembly using Poly Haven tyre + rim props if available
    const spareWheel = this._buildWheelAssembly(matTire, matChrome, matFrame, 0.82);
    spareWheel.rotation.z = Math.PI / 2;
    spareWheel.rotation.x = Math.PI / 2;
    spareWheel.position.set(0, isBuggy ? 1.18 : 1.0, isBuggy ? 2.02 : 2.34);
    chassis.add(spareWheel);

    root.add(chassis);
    this.chassis = chassis;

    // 4 Independent Suspension & Steering Wheel Assemblies
    this.wheelMeshes = [];
    for (const w of this.wheels) {
      const steerGrp = new THREE.Group();
      steerGrp.position.copy(w.local);
      const spinGrp = new THREE.Group();
      const wheelModel = this._buildWheelAssembly(matTire, matChrome, matFrame, this.wheelRadius * 2);
      if (w.local.x < 0) wheelModel.rotation.y = Math.PI;
      spinGrp.add(wheelModel);
      steerGrp.add(spinGrp);

      // Visible coilover / wishbone arm linking wheel hub toward center chassis
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.56, 6), matChrome);
      strut.position.set(w.local.x < 0 ? 0.25 : -0.25, 0.18, 0);
      strut.rotation.z = w.local.x < 0 ? -0.65 : 0.65;
      steerGrp.add(strut);

      root.add(steerGrp);
      this.wheelMeshes.push({ steerGrp, spinGrp });
    }

    this.root = root;
    this.scene.add(root);
  }

  _buildWheelAssembly(matTire, matChrome, matFrame, diameter) {
    const grp = new THREE.Group();
    const propTris = this.highQuality ? 900 : 420;
    const tyre = buildNormalizedProp(this.game.level?.props?.tyre, diameter, 'wheel', null, propTris);
    const rim = buildNormalizedProp(this.game.level?.props?.wheelRim, diameter * 0.64, 'wheel', matChrome, propTris);
    if (tyre) {
      grp.add(tyre);
      if (rim) grp.add(rim);
      return grp;
    }
    // Fallback multi-spoke lug wheel
    const r = diameter * 0.5;
    const tireGeo = new THREE.CylinderGeometry(r, r, 0.30, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, matTire);
    tireMesh.castShadow = true;
    const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, 0.32, 12);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeo, matFrame);
    grp.add(tireMesh, rimMesh);
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, r * 0.96, 0.045), matChrome);
      spoke.rotation.x = (s / 5) * Math.PI;
      grp.add(spoke);
    }
    return grp;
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
    this.braking = false;
    this.turbo = false;
    const side = new THREE.Vector3(-2.15, 0.35, 0).applyQuaternion(this.orientation).add(this.position);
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
    this._hitCooldown = Math.max(0, this._hitCooldown - clampedDt);
    const h = this.fixedDt;
    let steps = 0;

    let throttle = 0, steer = 0, brake = false, turbo = false;
    if (this.driver && inp) {
      if (inp.touchActive && inp.touchMove && (inp.touchMove.x || inp.touchMove.y)) {
        throttle = inp.touchMove.y;
        steer = -inp.touchMove.x;
      } else {
        throttle = (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0);
        steer = (inp.is('left') ? 1 : 0) - (inp.is('right') ? 1 : 0);
      }
      brake = inp.is('jump');
      turbo = inp.is('sprint') && throttle > 0.2;
    } else {
      brake = true;
    }
    this.braking = brake || throttle < -0.1;
    this.turbo = turbo;

    while (this._accum >= h && steps < this.maxSteps) {
      this._substep(h, throttle, steer, brake, turbo);
      this._accum -= h;
      steps++;
    }

    // Rear tire off-road / drift dust plumes
    const absSp = Math.abs(this.speed);
    if (this.driver && absSp > 5 && (this.wheels[2].grounded || this.wheels[3].grounded)) {
      this._dustAccum += clampedDt * (this.braking || turbo ? 26 : 12);
      if (this._dustAccum >= 1 && this.game.effects?.dust) {
        this._dustAccum = 0;
        for (const w of [this.wheels[2], this.wheels[3]]) {
          if (!w.grounded) continue;
          const wp = w.local.clone().applyQuaternion(this.orientation).add(this.position);
          this.game.effects.dust.spawn({
            x: wp.x, y: wp.y + 0.08, z: wp.z,
            vx: -this.velocity.x * 0.18 + (Math.random() - 0.5) * 1.4,
            vy: 0.7 + Math.random() * 0.9,
            vz: -this.velocity.z * 0.18 + (Math.random() - 0.5) * 1.4,
            life: 0.55 + Math.random() * 0.35,
            size0: 0.32, size1: 1.25,
            alpha: this.braking ? 0.45 : 0.28,
            color: [0.58, 0.53, 0.45],
            drag: 2.8,
          });
        }
      }
    }

    this.syncMesh();

    if (this.driver) {
      this.driver.position.copy(this.position).add(new THREE.Vector3(0, 0.55, 0));
      this.driver.velocity.copy(this.velocity);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.orientation);
      this.driver.yaw = Math.atan2(-fwd.x, -fwd.z);
      this.driver._syncBody?.();

      this._hudAccum += clampedDt;
      if (this._hudAccum > 0.1) {
        this._hudAccum = 0;
        const kmh = Math.round(Math.hypot(this.velocity.x, this.velocity.z) * 3.6);
        const tag = this.variant === 'buggy' ? 'RECON BUGGY' : 'ARMORED 4x4';
        const hint = inp?.touchActive
          ? `${tag} · ${kmh} KM/H${this.turbo ? ' · TURBO' : ''} · STICK DRIVE · JUMP DRIFT · EXIT`
          : `${tag} · ${kmh} KM/H${this.turbo ? ' · TURBO' : ''} · [WASD] DRIVE · [SHIFT] TURBO · [SPACE] DRIFT · [F] EXIT`;
        this.game.hud?.prompt(hint);
      }
    }
  }

  _substep(dt, throttle, steerInput, brake, turbo) {
    // Speed-sensitive Ackermann steering (sharp low-speed turns, stable high-speed lines)
    const maxSteer = clamp(0.52 / (1 + Math.abs(this.speed) * 0.032), 0.16, 0.52);
    const targetSteer = steerInput * maxSteer;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * (this.highQuality ? 11.5 : 9.5));

    const fwd = _v1.set(0, 0, -1).applyQuaternion(this.orientation).normalize();
    const up = _v2.set(0, 1, 0).applyQuaternion(this.orientation).normalize();
    const right = _v3.set(1, 0, 0).applyQuaternion(this.orientation).normalize();
    _invQ.copy(this.orientation).conjugate();

    const F = new THREE.Vector3(0, -this.mass * 9.81, 0);
    const T = new THREE.Vector3();

    const seaLevel = this.game.level?.ashfallWorld?.bounds?.seaLevel ?? -0.75;
    if (this.position.y < seaLevel + 0.15) {
      const sub = clamp((seaLevel + 0.4 - this.position.y) / 1.1, 0, 1);
      F.y += this.mass * 9.81 * sub * 1.18;
      F.addScaledVector(this.velocity, -sub * 980);
    }

    this.speed = this.velocity.dot(fwd);

    let anyGrounded = false;
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const worldMount = w.local.clone().applyQuaternion(this.orientation).add(this.position);
      const rayDir = up.clone().negate();
      const maxLen = this.restLength + this.wheelRadius;

      let hitDist = Infinity;
      const gSample = this.game.level?.sampleGround?.(worldMount.x, worldMount.z);
      let surface = gSample?.surface || 'dirt';
      if (gSample) {
        const dTerr = worldMount.y - gSample.height;
        if (dTerr <= maxLen) hitDist = Math.min(hitDist, Math.max(0.05, dTerr));
      }
      const rayHit = this.game.physics?.raycast(worldMount, rayDir, maxLen, G.WORLD);
      if (rayHit && rayHit.distance < hitDist) {
        hitDist = rayHit.distance;
        surface = rayHit.data?.surface || surface;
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

        let fLong = 0;
        const gripScale = this.highQuality ? 1.08 : 1.0;
        if (brake) {
          fLong = clamp(-vLong * (w.front ? 1400 : 2400) * gripScale, -fn * 0.95, fn * 0.95);
        } else if (Math.abs(throttle) > 0.05) {
          const maxSpd = throttle > 0 ? this.maxSpeedFwd * (turbo ? 1.24 : 1.0) : 13;
          const fade = clamp(1 - Math.abs(vLong) / maxSpd, 0, 1);
          fLong = throttle * this.engineForce * (turbo ? 1.45 : 1.0) * (0.35 + 0.65 * fade);
        } else {
          fLong = clamp(-vLong * 180, -fn * 0.12, fn * 0.12);
        }

        // Handbrake releases rear lateral bite for responsive drift; normal driving keeps strong cornering grip.
        // Both axes still share the contact patch's friction budget: a tire that is braking/accelerating hard
        // cannot also produce unlimited cornering force (the old independent clamps allowed >2x grip).
        const latGrip = (brake && !w.front ? 520 : 3200) * gripScale;
        const maxLatF = (brake && !w.front ? fn * 0.42 : fn * 1.22) * gripScale;
        let fLat = clamp(-vLat * latGrip, -maxLatF, maxLatF);
        const tireLimit = fn * (SURFACE_GRIP[surface] ?? SURFACE_GRIP.dirt) * gripScale;
        w._tireForceResult ||= { longitudinal: 0, lateral: 0 };
        const tireForce = constrainTireForces(fLong, fLat, tireLimit, w._tireForceResult);
        fLong = tireForce.longitudinal;
        fLat = tireForce.lateral;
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

    // Anti-roll bars couple left/right wheel travel for crisp high-speed cornering
    const frontRoll = (this.wheels[0].comp - this.wheels[1].comp) * this.antiRollK;
    const rearRoll = (this.wheels[2].comp - this.wheels[3].comp) * this.antiRollK;
    T.z += frontRoll + rearRoll;

    // Aerodynamic drag & upright stability
    F.addScaledVector(this.velocity, -36);
    if (anyGrounded) {
      const worldUpBody = _up.clone().applyQuaternion(_invQ);
      T.z += -worldUpBody.x * 5200;
      T.x += worldUpBody.z * 3200;
    }
    T.x -= this.angularVelocity.x * 1900;
    T.y -= this.angularVelocity.y * 1950;
    T.z -= this.angularVelocity.z * 2100;

    this.velocity.addScaledVector(F, dt / this.mass);
    this.position.addScaledVector(this.velocity, dt);

    // Horizontal Rapier collision sweeps so vehicles deflect off walls, rocks, and buildings
    if (this.game.physics) {
      const probes = [
        { dir: fwd, dist: 2.32 },
        { dir: fwd.clone().negate(), dist: 2.32 },
        { dir: right, dist: 1.08 },
        { dir: right.clone().negate(), dist: 1.08 },
      ];
      const probeOrig = this.position.clone().addScaledVector(up, 0.85);
      for (const pr of probes) {
        const hit = this.game.physics.raycast(probeOrig, pr.dir, pr.dist, G.WORLD);
        if (hit && Math.abs(hit.normal.y) < 0.6) {
          const pen = pr.dist - hit.distance;
          if (pen > 0) {
            this.position.addScaledVector(hit.normal, pen);
            const vn = this.velocity.dot(hit.normal);
            if (vn < 0) {
              this.velocity.addScaledVector(hit.normal, -vn * 1.25);
              if (this.driver && -vn > 6 && this._hitCooldown <= 0) {
                this._hitCooldown = 0.25;
                this.game.fpcam?.addTrauma(clamp(-vn * 0.03, 0.06, 0.38));
                this.game.audio?.impact(hit.point, hit.data?.surface || 'metal');
              }
            }
          }
        }
      }
    }

    // Keep chassis above terrain floor
    const centerGround = this.game.level?.sampleGround?.(this.position.x, this.position.z);
    if (centerGround && this.position.y < centerGround.height + 0.25) {
      this.position.y = centerGround.height + 0.25;
      if (this.velocity.y < 0) this.velocity.y = 0;
    }

    this.angularVelocity.x += (T.x / this.inertia.x) * dt;
    this.angularVelocity.y += (T.y / this.inertia.y) * dt;
    this.angularVelocity.z += (T.z / this.inertia.z) * dt;
    this.angularVelocity.clampLength(0, 3.8);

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
    if (this._brakeMat) {
      this._brakeMat.emissiveIntensity = this.braking ? 3.2 : (this.driver ? 1.1 : 0.35);
    }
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
    if (this._ashfallSpawned) {
      for (const v of this.ashfallVehicles) v.setVisible(true);
      this.vehicles = this.ashfallVehicles;
      return;
    }
    this._ashfallSpawned = true;
    this.ashfallVehicles = [];
    const lvl = this.game.level;
    const spots = [
      { x: 110, z: 18, yaw: 0.0, variant: 'mrap' },
      { x: 205, z: 332, yaw: -Math.PI * 0.5, variant: 'buggy' },
      { x: 395, z: -65, yaw: 0.2, variant: 'mrap' },
      { x: -355, z: 42, yaw: Math.PI * 0.5, variant: 'mrap' },
      { x: -340, z: 390, yaw: 0.4, variant: 'buggy' },
      { x: 525, z: 375, yaw: -0.6, variant: 'buggy' },
      { x: 500, z: -410, yaw: 0.3, variant: 'mrap' },
      { x: -535, z: -170, yaw: -0.4, variant: 'buggy' },
      { x: 120, z: 715, yaw: 0.0, variant: 'buggy' },
      { x: 135, z: -470, yaw: -0.2, variant: 'mrap' },
      { x: -720, z: 215, yaw: 0.8, variant: 'buggy' },
      { x: 790, z: 85, yaw: -1.1, variant: 'mrap' },
    ];
    for (const s of spots) {
      const y = (lvl.sampleGround?.(s.x, s.z)?.height ?? 0) + 0.4;
      const veh = new TacticalVehicle(this.game, new THREE.Vector3(s.x, y, s.z), s.yaw, s.variant);
      this.ashfallVehicles.push(veh);
    }
    this.vehicles = this.ashfallVehicles;
  }

  spawnAirdropVehicles() {
    if (this._airdropSpawned) {
      for (const v of this.airdropVehicles) v.setVisible(true);
      this.vehicles = this.airdropVehicles;
      return;
    }
    this._airdropSpawned = true;
    this.airdropVehicles = [];
    for (const s of [
      { x: 110, z: 58, yaw: 0.0, variant: 'mrap' },
      { x: 220, z: 0, yaw: Math.PI * 0.5, variant: 'buggy' },
      { x: -30, z: 0, yaw: -Math.PI * 0.5, variant: 'buggy' },
      { x: 110, z: -175, yaw: 0.2, variant: 'mrap' },
    ]) {
      this.airdropVehicles.push(new TacticalVehicle(this.game, new THREE.Vector3(s.x, 0.4, s.z), s.yaw, s.variant));
    }
    this.vehicles = this.airdropVehicles;
  }

  hideAll() {
    if (this.activeVehicle) {
      this.activeVehicle.exit();
      this.activeVehicle = null;
    }
    for (const v of (this.ashfallVehicles || [])) v.setVisible(false);
    for (const v of (this.airdropVehicles || [])) v.setVisible(false);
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
        const tag = v.variant === 'buggy' ? 'RECON BUGGY' : 'ARMORED 4x4';
        this.game.hud?.prompt(`${tag} · [WASD] DRIVE · [SHIFT] TURBO · [SPACE] DRIFT · [F] EXIT`);
        setTimeout(() => this.game.hud?.prompt(''), 3500);
        return true;
      }
    }
    return false;
  }

  getView() {
    if (!this.activeVehicle) return null;
    return { mode: 'vehicle', vehicle: this.activeVehicle.root, speed: this.activeVehicle.speed, blend: 1 };
  }

  update(dt, inp) {
    for (const v of this.vehicles) {
      if (v.root.visible) v.update(dt, v === this.activeVehicle ? inp : null);
    }
  }
}
