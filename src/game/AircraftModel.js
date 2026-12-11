import * as THREE from 'three';
import { clamp } from '../core/MathUtil.js';
import { IS_ULTRA } from '../config/edition.js';
// Side-effect-free static import: Standard never enters the Ultra builder branch.
import { buildUltraAircraftBody } from '../ultra/UltraAircraftModels.js';

/**
 * Generates procedural PBR aircraft fuselage skin textures (riveted aluminum panels,
 * panel seams, weathering streaks, and roughness variation) so no flat placeholder materials are used.
 */
function createAircraftTextures(baseHex = '#485243', accentHex = '#374033', stripeHex = '#b5a269') {
  const size = 512;
  const colC = document.createElement('canvas');
  colC.width = colC.height = size;
  const cg = colC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bg = bumpC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const rg = roughC.getContext('2d');

  // Base metallic coat
  cg.fillStyle = baseHex;
  cg.fillRect(0, 0, size, size);
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, size, size);
  rg.fillStyle = '#929292'; // ~0.57 roughness
  rg.fillRect(0, 0, size, size);

  // Deterministic panel grid & slight tonal shifts per panel
  let s = 9187;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const shade = (rnd() - 0.5) * 14;
      cg.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(0,0,0,${-shade / 255})`;
      cg.fillRect(x + 1, y + 1, step - 2, step - 2);

      const rv = 132 + Math.floor((rnd() - 0.5) * 34);
      rg.fillStyle = `rgb(${rv},${rv},${rv})`;
      rg.fillRect(x + 1, y + 1, step - 2, step - 2);

      // Panel seam groove
      cg.strokeStyle = 'rgba(18,22,18,0.45)';
      cg.lineWidth = 1.5;
      cg.strokeRect(x, y, step, step);
      bg.strokeStyle = '#383838';
      bg.lineWidth = 2;
      bg.strokeRect(x, y, step, step);

      // Rivet lines along seams
      cg.fillStyle = 'rgba(220,225,215,0.22)';
      bg.fillStyle = '#b8b8b8';
      for (let r = 6; r < step - 4; r += 8) {
        cg.fillRect(x + r, y + 3, 1.5, 1.5);
        cg.fillRect(x + r, y + step - 4, 1.5, 1.5);
        bg.fillRect(x + r, y + 3, 1.5, 1.5);
        bg.fillRect(x + r, y + step - 4, 1.5, 1.5);
      }
    }
  }

  // Subtle grime & airflow oil streaks
  for (let i = 0; i < 65; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 12 + rnd() * 48;
    const h = 2 + rnd() * 4;
    cg.fillStyle = `rgba(20,22,18,${0.05 + rnd() * 0.08})`;
    cg.fillRect(x, y, w, h);
    rg.fillStyle = `rgba(210,210,210,${0.12 + rnd() * 0.15})`;
    rg.fillRect(x, y, w, h);
  }

  // Tactical warning stripe band near edge
  cg.fillStyle = accentHex;
  cg.fillRect(0, size - 28, size, 12);
  cg.fillStyle = stripeHex;
  cg.fillRect(0, size - 16, size, 6);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  return { map, bumpMap, roughnessMap };
}

function propDiscMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      rot: { value: 0 },
      alpha: { value: 0.52 },
      tint: { value: new THREE.Color(0.08, 0.09, 0.08) },
      tipTint: { value: new THREE.Color(0.85, 0.72, 0.32) },
    },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      uniform float rot; uniform float alpha; uniform vec3 tint; uniform vec3 tipTint;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float a = atan(vP.y, vP.x) - rot;
        float ph = fract(a * 6.0 / 6.2831853);
        float blade = exp(-ph * 5.5) * 0.8 + 0.15;
        float disc = smoothstep(1.0, 0.90, r) * smoothstep(0.12, 0.24, r);
        float tip = smoothstep(0.87, 0.94, r) * (1.0 - smoothstep(0.95, 1.0, r));
        vec3 col = mix(tint, tipTint, tip * 0.7);
        gl_FragColor = vec4(col, (blade * disc + tip * 0.45) * alpha);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

let _sharedTex = null;
function getSkin() {
  if (!_sharedTex) _sharedTex = createAircraftTextures();
  return _sharedTex;
}

/**
 * Detailed 3D military aircraft builder with animated propellers & blur discs,
 * deflecting flight control surfaces (ailerons, flaps, elevators, rudder),
 * retractable tricycle landing gear with spinning tires, cargo ramp, and nav/landing lights.
 */
export class AircraftModel {
  constructor(kind = 'c130', unifyFn = null, settings = null) {
    this.kind = kind;
    this.root = new THREE.Group();
    this.root.name = kind === 'c130' ? 'C130J_Aircraft' : 'AF29_Peregrine';

    this.propellers = [];
    this.propDiscs = [];
    this.strobes = [];
    this.navLights = [];
    this.landingLight = null;
    this.jumpLights = [];
    this.wheels = [];
    this.gearAssemblies = [];
    this.ailerons = [];
    this.flaps = [];
    this.elevators = [];
    this.rudder = null;
    this.ramp = null;
    this.contrails = [];

    const skin = getSkin();
    const matBody = new THREE.MeshStandardMaterial({
      name: 'aircraft_body',
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.018,
      roughnessMap: skin.roughnessMap,
      color: kind === 'c130' ? 0x8d9785 : 0x768084,
      roughness: 0.72,
      metalness: 0.36,
    });
    const matBelly = new THREE.MeshStandardMaterial({
      name: 'aircraft_belly',
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.015,
      color: 0x454d42,
      roughness: 0.68,
      metalness: 0.35,
    });
    const matWing = new THREE.MeshStandardMaterial({
      name: 'aircraft_wing',
      map: skin.map,
      bumpMap: skin.bumpMap,
      bumpScale: 0.015,
      color: kind === 'c130' ? 0x67725e : 0x5c666b,
      roughness: 0.65,
      metalness: 0.38,
    });
    const matDark = new THREE.MeshStandardMaterial({
      name: 'aircraft_dark',
      color: 0x1c2023,
      roughness: 0.52,
      metalness: 0.65,
    });
    const matTire = new THREE.MeshStandardMaterial({
      name: 'aircraft_tire',
      color: 0x141618,
      roughness: 0.88,
      metalness: 0.08,
    });
    const matStrut = new THREE.MeshStandardMaterial({
      name: 'aircraft_strut',
      color: 0xbac2c8,
      roughness: 0.22,
      metalness: 0.88,
    });
    const matGlass = new THREE.MeshStandardMaterial({
      name: 'aircraft_glass',
      color: 0x132229,
      roughness: 0.08,
      metalness: 0.92,
      envMapIntensity: 1.5,
    });
    const matInterior = new THREE.MeshStandardMaterial({
      name: 'aircraft_interior',
      color: 0x424438,
      roughness: 0.86,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    const matStripe = new THREE.MeshStandardMaterial({
      name: 'aircraft_stripe',
      color: 0xc2a85f,
      roughness: 0.55,
      metalness: 0.25,
    });

    if (unifyFn) {
      for (const m of [matBody, matBelly, matWing, matDark, matInterior, matStripe]) unifyFn(m);
    }

    this.mats = { matBody, matBelly, matWing, matDark, matTire, matStrut, matGlass, matInterior, matStripe };
    if (IS_ULTRA) {
      const quality = Math.max(1, Math.min(3, Number(settings?.quality) || (settings?.physicsHz >= 120 ? 2 : 1)));
      const ultraBody = buildUltraAircraftBody({
        profile: kind,
        mats: this.mats,
        highQuality: Number(settings?.physicsHz) >= 120 || quality >= 2,
        quality,
      });
      this.root.add(ultraBody);
      const parts = ultraBody.userData.ultraAircraftParts || {};
      this.propellers = parts.propellers || [];
      this.propDiscs = parts.propDiscs || [];
      this.strobes = parts.strobes || [];
      this.navLights = parts.navLights || [];
      this.landingLight = parts.landingLight || null;
      this.jumpLights = parts.jumpLights || [];
      this.wheels = parts.wheels || [];
      this.gearAssemblies = parts.gearAssemblies || [];
      this.ailerons = parts.ailerons || [];
      this.flaps = parts.flaps || [];
      this.elevators = parts.elevators || [];
      this.rudder = parts.rudder || null;
      this.ramp = parts.ramp || null;
    } else if (kind === 'c130') {
      this._buildC130();
    } else {
      this._buildRecon();
    }

    this._buildContrails();
  }

  _addMesh(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  _buildTurboprop(x, y, z, radius = 1.95, scale = 1.0) {
    const { matBody, matDark, matStripe } = this.mats;
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // Nacelle cowling + air intake + exhaust
    const cowl = new THREE.CylinderGeometry(0.68 * scale, 0.78 * scale, 3.8 * scale, 14);
    cowl.rotateX(Math.PI / 2);
    this._addMesh(g, cowl, matBody, 0, 0, 0);

    const intake = new THREE.BoxGeometry(0.75 * scale, 0.42 * scale, 1.3 * scale);
    this._addMesh(g, intake, matDark, 0, -0.62 * scale, -0.9 * scale);

    const exhaust = new THREE.CylinderGeometry(0.28 * scale, 0.32 * scale, 0.85 * scale, 10);
    exhaust.rotateX(Math.PI / 2);
    this._addMesh(g, exhaust, matDark, 0, 0.1 * scale, 2.05 * scale, false);

    // Spinner & 6 scimitar blades
    const hub = new THREE.Group();
    hub.position.set(0, 0, -2.0 * scale);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.36 * scale, 0.95 * scale, 12), matStripe);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.35 * scale;
    hub.add(spinner);

    const bladeGeo = new THREE.BoxGeometry(0.18 * scale, radius, 0.05 * scale);
    bladeGeo.translate(0, radius * 0.5, 0);
    for (let b = 0; b < 6; b++) {
      const blade = new THREE.Mesh(bladeGeo, matDark);
      blade.rotation.z = (b / 6) * Math.PI * 2;
      blade.rotation.y = 0.28; // realistic blade pitch twist
      hub.add(blade);
    }
    g.add(hub);
    this.propellers.push(hub);

    // Motion-blurred prop disc
    const discMat = propDiscMaterial();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.02, 28), discMat);
    disc.position.set(0, 0, -2.02 * scale);
    g.add(disc);
    this.propDiscs.push(disc);

    this.root.add(g);
  }

  _buildGearUnit(x, y, z, dualWheel = false, wheelR = 0.48, strutH = 1.15) {
    const { matStrut, matTire, matDark } = this.mats;
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    // Upper oleo cylinder
    this._addMesh(pivot, new THREE.CylinderGeometry(0.09, 0.09, strutH * 0.72, 8), matDark, 0, -strutH * 0.35, 0, 0, 0, 0, false);

    // Lower sliding piston + axle
    const lower = new THREE.Group();
    lower.position.set(0, -strutH * 0.55, 0);
    this._addMesh(lower, new THREE.CylinderGeometry(0.065, 0.065, strutH * 0.6, 8), matStrut, 0, -strutH * 0.25, 0, 0, 0, 0, false);
    this._addMesh(lower, new THREE.CylinderGeometry(0.05, 0.05, dualWheel ? 0.85 : 0.42, 8), matDark, 0, -strutH * 0.5, 0, 0, 0, Math.PI / 2, false);

    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.28, 14);
    tireGeo.rotateZ(Math.PI / 2);
    const offsets = dualWheel ? [-0.28, 0.28] : [0];
    for (const ox of offsets) {
      const wheel = this._addMesh(lower, tireGeo, matTire, ox, -strutH * 0.5, 0, 0, 0, 0, false);
      this.wheels.push(wheel);
    }
    pivot.add(lower);
    this.root.add(pivot);
    this.gearAssemblies.push({ pivot, lower, baseY: -strutH * 0.55 });
  }

  _addBeacon(color, x, y, z, addPointLight = false) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color }),
    );
    bulb.position.set(x, y, z);
    this.root.add(bulb);
    this.navLights.push(bulb);

    if (addPointLight) {
      const light = new THREE.PointLight(color, 2.2, 24);
      light.position.copy(bulb.position);
      this.root.add(light);
      this.strobes.push(light);
    }
  }

  _buildC130() {
    const { matBody, matBelly, matWing, matDark, matGlass, matInterior, matStripe } = this.mats;

    // 1. Sculpted Fuselage (multi-station lofted feel via tapered sections + sponsons)
    const mainFuse = new THREE.CylinderGeometry(2.35, 2.25, 20, 20);
    mainFuse.rotateX(Math.PI / 2);
    this._addMesh(this.root, mainFuse, matBody, 0, 0, -1.5);

    // Belly armor fairing + landing gear sponsons
    const belly = new THREE.CylinderGeometry(2.15, 2.05, 19, 16, 1, true, Math.PI, Math.PI);
    belly.rotateX(Math.PI / 2);
    this._addMesh(this.root, belly, matBelly, 0, -0.32, -1.2);
    for (const s of [-1, 1]) {
      this._addMesh(this.root, new THREE.BoxGeometry(0.75, 1.35, 7.2), matBelly, s * 2.25, -1.05, 1.1);
    }

    // Nose & Flight Deck
    const noseCone = new THREE.CylinderGeometry(0.85, 2.35, 5.2, 18);
    noseCone.rotateX(-Math.PI / 2);
    this._addMesh(this.root, noseCone, matBody, 0, -0.15, -14.1);

    const radome = new THREE.SphereGeometry(0.86, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    radome.rotateX(-Math.PI / 2);
    this._addMesh(this.root, radome, matDark, 0, -0.22, -16.65);

    // Cockpit brow & wrap-around 6-pane glazing
    this._addMesh(this.root, new THREE.BoxGeometry(2.6, 0.9, 2.4), matBody, 0, 1.05, -12.6);
    for (const [x, ry] of [[-0.68, -0.18], [0.68, 0.18]]) {
      this._addMesh(this.root, new THREE.PlaneGeometry(1.15, 0.85), matGlass, x, 0.82, -13.82, -0.45, ry, 0, false);
    }
    for (const s of [-1, 1]) {
      this._addMesh(this.root, new THREE.PlaneGeometry(1.4, 0.78), matGlass, s * 1.42, 0.82, -12.85, 0, s * Math.PI * 0.44, 0, false);
    }

    // Tail upsweep & aft cone
    const aftBody = new THREE.CylinderGeometry(1.1, 2.25, 7.6, 16);
    aftBody.rotateX(Math.PI / 2);
    this._addMesh(this.root, aftBody, matBody, 0, 0.58, 12.1, -0.12, 0, 0);

    // Cargo bay interior + benches + animated rear ramp
    this._addMesh(this.root, new THREE.BoxGeometry(3.6, 0.14, 16.5), matInterior, 0, -1.52, 2.0, 0, 0, 0, false);
    for (let z = -4; z <= 10; z += 2.8) {
      for (const s of [-1, 1]) {
        this._addMesh(this.root, new THREE.BoxGeometry(0.16, 2.7, 0.2), matInterior, s * 1.85, -0.05, z, 0, 0, 0, false);
      }
    }
    for (const z of [-2.2, 1.4, 5.0, 8.6]) {
      for (const s of [-1, 1]) {
        this._addMesh(this.root, new THREE.BoxGeometry(0.68, 0.12, 2.6), matInterior, s * 1.32, -1.05, z, 0, 0, 0, false);
      }
    }
    // Animated rear ramp pivoted at cargo sill
    const rampGroup = new THREE.Group();
    rampGroup.position.set(0, -1.45, 10.2);
    this._addMesh(rampGroup, new THREE.BoxGeometry(3.4, 0.16, 4.6), matBelly, 0, 0, 2.3, 0, 0, 0, false);
    rampGroup.rotation.x = -0.32;
    this.root.add(rampGroup);
    this.ramp = rampGroup;

    // Jump signal lights inside cargo bay
    const jumpMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    const jl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), jumpMat);
    jl.position.set(0, 1.3, 8.5);
    this.root.add(jl);
    this.jumpLights.push(jumpMat);

    // 2. High-mount swept wings + animated ailerons & flaps
    const wingRoot = this._addMesh(this.root, new THREE.BoxGeometry(5.2, 0.72, 5.4), matBody, 0, 1.65, -1.2);
    wingRoot.castShadow = true;
    for (const s of [-1, 1]) {
      // Inner + tapered outer wing panels
      this._addMesh(this.root, new THREE.BoxGeometry(9.6, 0.44, 4.8), matWing, s * 6.8, 1.68, -1.1, 0, s * 0.04, s * 0.035);
      this._addMesh(this.root, new THREE.BoxGeometry(8.8, 0.32, 3.4), matWing, s * 15.6, 1.98, -0.5, 0, s * 0.09, s * 0.045);
      // External wing fuel tank pylon
      this._addMesh(this.root, new THREE.CylinderGeometry(0.42, 0.38, 4.2, 10).rotateX(Math.PI / 2), matBelly, s * 9.2, 0.95, -1.4);

      // Animated Flaps (inboard trailing edge)
      const flapPivot = new THREE.Group();
      flapPivot.position.set(s * 6.8, 1.58, 1.35);
      this._addMesh(flapPivot, new THREE.BoxGeometry(7.2, 0.14, 1.15), matBelly, 0, 0, 0.55, 0, 0, 0, false);
      this.root.add(flapPivot);
      this.flaps.push(flapPivot);

      // Animated Ailerons (outboard trailing edge)
      const ailPivot = new THREE.Group();
      ailPivot.position.set(s * 15.4, 1.9, 1.25);
      this._addMesh(ailPivot, new THREE.BoxGeometry(6.8, 0.12, 0.95), matBelly, 0, 0, 0.45, 0, 0, 0, false);
      this.root.add(ailPivot);
      this.ailerons.push({ pivot: ailPivot, side: s });
    }

    // 3. Empennage (Vertical Fin + Animated Rudder + Horizontal Stabilizers + Animated Elevators)
    this._addMesh(this.root, new THREE.BoxGeometry(0.38, 6.4, 4.6), matWing, 0, 4.4, 12.6, -0.18, 0, 0);
    const rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 4.4, 15.0);
    this._addMesh(rudderPivot, new THREE.BoxGeometry(0.24, 5.8, 1.4), matBelly, 0, 0, 0.65, -0.18, 0, 0, false);
    this.root.add(rudderPivot);
    this.rudder = rudderPivot;

    for (const s of [-1, 1]) {
      this._addMesh(this.root, new THREE.BoxGeometry(7.2, 0.28, 2.8), matWing, s * 3.8, 1.9, 13.8, 0, s * 0.1, 0);
      const elevPivot = new THREE.Group();
      elevPivot.position.set(s * 3.8, 1.9, 15.2);
      this._addMesh(elevPivot, new THREE.BoxGeometry(6.6, 0.14, 0.95), matBelly, 0, 0, 0.45, 0, 0, 0, false);
      this.root.add(elevPivot);
      this.elevators.push(elevPivot);
    }

    // 4. Four Turboprops
    for (const [x, y, z] of [[-12.2, 1.48, -2.0], [-5.8, 1.28, -2.4], [5.8, 1.28, -2.4], [12.2, 1.48, -2.0]]) {
      this._buildTurboprop(x, y, z, 2.05, 1.0);
    }

    // 5. Retractable Tricycle Landing Gear
    this._buildGearUnit(0, -1.35, -10.8, true, 0.44, 1.05);
    this._buildGearUnit(-2.3, -1.3, 1.3, true, 0.56, 1.15);
    this._buildGearUnit(2.3, -1.3, 1.3, true, 0.56, 1.15);

    // 6. Tactical fuselage stripe & Navigation / Strobe / Landing Lights
    this._addMesh(this.root, new THREE.BoxGeometry(4.74, 0.18, 0.7), matStripe, 0, 0.85, -8.2, 0, 0, 0, false);
    this._addBeacon(0xff2b2b, -20.0, 2.15, -0.2, true);
    this._addBeacon(0x35ff5a, 20.0, 2.15, -0.2, true);
    this._addBeacon(0xffffff, 0, 7.6, 14.2, true);

    const spot = new THREE.SpotLight(0xfff1d6, 0, 120, Math.PI / 6, 0.45, 1.2);
    spot.position.set(0, -1.8, -12.5);
    spot.target.position.set(0, -12, -55);
    this.root.add(spot, spot.target);
    this.landingLight = spot;
  }

  _buildRecon() {
    // Sleek twin-turboprop tactical aircraft (AF-29 Peregrine, ~13m wingspan) for runway takeoff & free flight
    const { matBody, matBelly, matWing, matDark, matGlass, matStripe } = this.mats;

    const fuse = new THREE.CylinderGeometry(0.75, 0.65, 9.6, 16);
    fuse.rotateX(Math.PI / 2);
    this._addMesh(this.root, fuse, matBody, 0, 0, 0);

    const nose = new THREE.ConeGeometry(0.75, 2.6, 16);
    nose.rotateX(-Math.PI / 2);
    this._addMesh(this.root, nose, matBelly, 0, -0.05, -6.1);

    // Bubble fighter-style canopy
    const canopy = new THREE.SphereGeometry(0.72, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    canopy.scale(0.88, 0.85, 2.6);
    this._addMesh(this.root, canopy, matGlass, 0, 0.52, -2.4, 0, 0, 0, false);

    // Low-swept wings + ailerons + flaps
    for (const s of [-1, 1]) {
      this._addMesh(this.root, new THREE.BoxGeometry(6.2, 0.22, 2.1), matWing, s * 3.4, -0.05, -0.4, 0, s * 0.14, s * 0.04);
      const flapPivot = new THREE.Group();
      flapPivot.position.set(s * 1.9, -0.08, 0.72);
      this._addMesh(flapPivot, new THREE.BoxGeometry(2.3, 0.08, 0.58), matBelly, 0, 0, 0.28, 0, 0, 0, false);
      this.root.add(flapPivot);
      this.flaps.push(flapPivot);

      const ailPivot = new THREE.Group();
      ailPivot.position.set(s * 4.8, 0.02, 0.78);
      this._addMesh(ailPivot, new THREE.BoxGeometry(2.4, 0.08, 0.52), matBelly, 0, 0, 0.24, 0, 0, 0, false);
      this.root.add(ailPivot);
      this.ailerons.push({ pivot: ailPivot, side: s });
    }

    // Empennage
    this._addMesh(this.root, new THREE.BoxGeometry(0.18, 2.5, 1.9), matWing, 0, 1.4, 4.4, -0.22, 0, 0);
    const rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 1.4, 5.35);
    this._addMesh(rudderPivot, new THREE.BoxGeometry(0.12, 2.2, 0.65), matBelly, 0, 0, 0.3, -0.22, 0, 0, false);
    this.root.add(rudderPivot);
    this.rudder = rudderPivot;

    for (const s of [-1, 1]) {
      this._addMesh(this.root, new THREE.BoxGeometry(2.4, 0.14, 1.2), matWing, s * 1.3, 0.15, 4.6, 0, s * 0.16, 0);
      const elevPivot = new THREE.Group();
      elevPivot.position.set(s * 1.3, 0.15, 5.2);
      this._addMesh(elevPivot, new THREE.BoxGeometry(2.2, 0.08, 0.45), matBelly, 0, 0, 0.22, 0, 0, 0, false);
      this.root.add(elevPivot);
      this.elevators.push(elevPivot);
    }

    // Twin wing-mounted turboprops
    for (const s of [-1, 1]) {
      this._buildTurboprop(s * 2.55, -0.08, -1.1, 1.15, 0.55);
    }

    // Retractable tricycle gear
    this._buildGearUnit(0, -0.58, -3.6, false, 0.28, 0.68);
    this._buildGearUnit(-1.75, -0.56, 0.55, false, 0.32, 0.70);
    this._buildGearUnit(1.75, -0.56, 0.55, false, 0.32, 0.70);

    this._addMesh(this.root, new THREE.BoxGeometry(1.52, 0.1, 0.45), matStripe, 0, 0.3, -3.8, 0, 0, 0, false);
    this._addBeacon(0xff2b2b, -6.5, 0.1, 0.2, false);
    this._addBeacon(0x35ff5a, 6.5, 0.1, 0.2, false);
    this._addBeacon(0xffffff, 0, 2.65, 4.9, false);

    const spot = new THREE.SpotLight(0xfff1d6, 0, 100, Math.PI / 6, 0.45, 1.2);
    spot.position.set(0, -0.5, -5.0);
    spot.target.position.set(0, -10, -45);
    this.root.add(spot, spot.target);
    this.landingLight = spot;
  }

  _buildContrails() {
    const span = this.kind === 'c130' ? 20.0 : 6.4;
    const tipZ = this.kind === 'c130' ? 0.5 : 0.6;
    const tipY = this.kind === 'c130' ? 2.15 : 0.1;
    const N = 36;
    for (const s of [-1, 1]) {
      const pos = new Float32Array(N * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xeaf2f7, transparent: true, opacity: 0.32, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.contrails.push({ line, geo, pos, head: 0, count: N, localTip: new THREE.Vector3(s * span, tipY, tipZ) });
    }
  }

  attachContrails(scene) {
    for (const c of this.contrails) if (!c.line.parent) scene.add(c.line);
  }

  detachContrails() {
    for (const c of this.contrails) if (c.line.parent) c.line.parent.remove(c.line);
  }

  /** Sync 3D aircraft parts, control surfaces, props, gear, lights, and contrails from FlightPhysics. */
  syncFromPhysics(phys, time, rampOpen = false, jumpReady = false) {
    this.root.position.copy(phys.position);
    this.root.quaternion.copy(phys.orientation);

    // Propeller spin & blur disc fade
    const rpmNorm = clamp((phys.propRpm - 180) / 850, 0, 1);
    for (const hub of this.propellers) {
      hub.rotation.z = phys.propAngle;
      hub.visible = rpmNorm < 0.85;
    }
    for (const disc of this.propDiscs) {
      disc.visible = rpmNorm > 0.18;
      disc.material.uniforms.rot.value = phys.propAngle;
      disc.material.uniforms.alpha.value = 0.18 + rpmNorm * 0.42;
    }

    // Control surface deflections
    const s = phys.surfaces;
    for (const a of this.ailerons) a.pivot.rotation.x = s.aileron * a.side * 0.42;
    for (const f of this.flaps) f.rotation.x = phys.flapsActual * 0.55;
    for (const e of this.elevators) e.rotation.x = -s.elevator * 0.42;
    if (this.rudder) this.rudder.rotation.y = s.rudder * 0.45;

    // Retractable landing gear + suspension compression + wheel spin
    const retAngle = (1 - phys.gearDeploy) * (Math.PI * 0.48);
    for (let i = 0; i < this.gearAssemblies.length; i++) {
      const g = this.gearAssemblies[i];
      g.pivot.rotation.x = retAngle;
      g.pivot.visible = phys.gearDeploy > 0.04;
      const comp = phys.gearCompression[i] || 0;
      g.lower.position.y = g.baseY + comp * 0.25;
    }
    for (const w of this.wheels) w.rotation.x = phys.wheelAngle;

    // Cargo ramp & jump light
    if (this.ramp) {
      const targetRamp = rampOpen ? 0.36 : -0.32;
      this.ramp.rotation.x += (targetRamp - this.ramp.rotation.x) * 0.12;
    }
    for (const jm of this.jumpLights) {
      jm.color.setHex(jumpReady ? 0x35ff5a : 0xff3b2f);
    }

    // Strobes & landing spotlight
    const flash = Math.sin(time * 9.5) > 0.55;
    for (const st of this.strobes) st.intensity = flash ? 3.5 : 0.2;
    if (this.landingLight) {
      this.landingLight.intensity = phys.gearDeploy > 0.5 ? 5.5 * phys.gearDeploy : 0;
    }

    // Wingtip contrails at high speed/G-load
    const showTrail = phys.airspeed > 36 && !phys.grounded;
    this.root.updateMatrixWorld(true);
    for (const c of this.contrails) {
      c.line.visible = showTrail;
      if (!showTrail) continue;
      const worldTip = c.localTip.clone().applyMatrix4(this.root.matrixWorld);
      const arr = c.pos;
      for (let i = c.count - 1; i > 0; i--) {
        arr[i * 3] = arr[(i - 1) * 3];
        arr[i * 3 + 1] = arr[(i - 1) * 3 + 1];
        arr[i * 3 + 2] = arr[(i - 1) * 3 + 2];
      }
      arr[0] = worldTip.x;
      arr[1] = worldTip.y;
      arr[2] = worldTip.z;
      c.geo.attributes.position.needsUpdate = true;
    }
  }
}
