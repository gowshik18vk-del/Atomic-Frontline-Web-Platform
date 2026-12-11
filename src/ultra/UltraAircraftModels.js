import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Ultra-only procedural aircraft model kit.
 *
 * The existing AircraftModel owns all gameplay-facing collections (propellers, control surfaces,
 * landing gear and lights). This builder returns those references in group.userData so the class
 * can adopt them without changing its public API. No assets or import-time side effects are used.
 */

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _matrix = new THREE.Matrix4();

const DETAIL = Object.freeze({
  1: { name: 'budget', bodySegments: 14, hoopSegments: 14, hoopCount: 5, propSegments: 10, gearSegments: 10 },
  2: { name: 'mid', bodySegments: 20, hoopSegments: 20, hoopCount: 8, propSegments: 14, gearSegments: 14 },
  3: { name: 'high', bodySegments: 28, hoopSegments: 28, hoopCount: 12, propSegments: 18, gearSegments: 18 },
});

const reportedTiers = new Set();

function getDetail(highQuality, quality) {
  const tier = Math.max(1, Math.min(3, Number(quality) || (highQuality ? 2 : 1)));
  return { tier, ...DETAIL[tier] };
}

function propDiscMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      rot: { value: 0 },
      alpha: { value: 0.48 },
      tint: { value: new THREE.Color(0.06, 0.07, 0.065) },
      tipTint: { value: new THREE.Color(0.82, 0.7, 0.34) },
    },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      uniform float rot; uniform float alpha; uniform vec3 tint; uniform vec3 tipTint;
      varying vec2 vP;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float a = atan(vP.y, vP.x) - rot;
        float ph = fract(a * 8.0 / 6.2831853);
        float blade = exp(-ph * 6.2) * 0.82 + 0.12;
        float disc = smoothstep(1.0, 0.90, r) * smoothstep(0.1, 0.22, r);
        float tip = smoothstep(0.87, 0.94, r) * (1.0 - smoothstep(0.95, 1.0, r));
        vec3 col = mix(tint, tipTint, tip * 0.72);
        gl_FragColor = vec4(col, (blade * disc + tip * 0.46) * alpha);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

class GeometryBucket {
  constructor() {
    this.parents = new Map();
  }

  add(parent, geometry, material, options = {}) {
    const geo = geometry.clone();
    const position = options.position || [0, 0, 0];
    const rotation = options.rotation || [0, 0, 0];
    const scale = options.scale || [1, 1, 1];
    const quaternion = options.quaternion?.clone() || new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2]));
    _matrix.compose(
      new THREE.Vector3(position[0], position[1], position[2]),
      quaternion,
      new THREE.Vector3(scale[0], scale[1], scale[2]),
    );
    geo.applyMatrix4(_matrix);
    if (!this.parents.has(parent)) this.parents.set(parent, new Map());
    const byMaterial = this.parents.get(parent);
    const key = `${material.uuid}:${options.cast === false ? 0 : 1}:${options.receive === false ? 0 : 1}`;
    if (!byMaterial.has(key)) byMaterial.set(key, { material, cast: options.cast !== false, receive: options.receive !== false, geometries: [] });
    byMaterial.get(key).geometries.push(geo);
  }

  flush() {
    for (const [parent, byMaterial] of this.parents) {
      for (const entry of byMaterial.values()) {
        let geometry = null;
        try {
          geometry = mergeGeometries(entry.geometries, false);
        } catch {
          geometry = null;
        }
        if (geometry) {
          const mesh = new THREE.Mesh(geometry, entry.material);
          mesh.castShadow = entry.cast;
          mesh.receiveShadow = entry.receive;
          parent.add(mesh);
        } else {
          for (const geo of entry.geometries) {
            const mesh = new THREE.Mesh(geo, entry.material);
            mesh.castShadow = entry.cast;
            mesh.receiveShadow = entry.receive;
            parent.add(mesh);
          }
        }
      }
    }
    this.parents.clear();
  }
}

function addTube(bucket, parent, a, b, radius, material, radialSegments = 8) {
  _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = _dir.length();
  if (length < 1e-5) return;
  _quat.setFromUnitVectors(_up, _dir.normalize());
  bucket.add(parent, new THREE.CylinderGeometry(radius, radius, length, radialSegments, 1, false), material, {
    position: [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
    quaternion: _quat,
  });
}

function resolveMaterials(mats) {
  const fallbackBody = new THREE.MeshStandardMaterial({ color: 0x7f8a78, roughness: 0.68, metalness: 0.4 });
  const fallbackDark = new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.5, metalness: 0.68 });
  return {
    matBody: mats?.matBody || fallbackBody,
    matBelly: mats?.matBelly || fallbackBody,
    matWing: mats?.matWing || fallbackBody,
    matDark: mats?.matDark || fallbackDark,
    matTire: mats?.matTire || new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.9 }),
    matStrut: mats?.matStrut || new THREE.MeshStandardMaterial({ color: 0xb9c1c7, roughness: 0.24, metalness: 0.88 }),
    matGlass: mats?.matGlass || new THREE.MeshStandardMaterial({ color: 0x132229, roughness: 0.08, metalness: 0.9, envMapIntensity: 1.5 }),
    matInterior: mats?.matInterior || fallbackDark,
    matStripe: mats?.matStripe || new THREE.MeshStandardMaterial({ color: 0xc2a85f, roughness: 0.55, metalness: 0.25 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x202620, roughness: 0.7, metalness: 0.4 }),
    heat: new THREE.MeshStandardMaterial({ color: 0x32150c, emissive: 0xff4a18, emissiveIntensity: 1.8, roughness: 0.38, metalness: 0.42 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x071418, emissive: 0x20b7c7, emissiveIntensity: 2.4, roughness: 0.12, metalness: 0.42 }),
  };
}

function addNavigationBulb(parts, root, color, x, y, z, withLight = false, size = 0.18) {
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(size, 8, 6),
    new THREE.MeshBasicMaterial({ color }),
  );
  bulb.position.set(x, y, z);
  root.add(bulb);
  parts.navLights.push(bulb);
  if (withLight) {
    const light = new THREE.PointLight(color, 2.2, 24);
    light.position.copy(bulb.position);
    root.add(light);
    parts.strobes.push(light);
  }
  return bulb;
}

function addTurboprop(bucket, root, parts, materials, detail, x, y, z, radius, scale, discMaterial) {
  const nacelle = new THREE.Group();
  nacelle.position.set(x, y, z);
  root.add(nacelle);

  const cowl = new THREE.CylinderGeometry(0.68 * scale, 0.78 * scale, 3.8 * scale, detail.propSegments);
  cowl.rotateX(Math.PI / 2);
  bucket.add(nacelle, cowl, materials.matBody);
  const intake = new THREE.BoxGeometry(0.75 * scale, 0.42 * scale, 1.3 * scale);
  bucket.add(nacelle, intake, materials.matDark, { position: [0, -0.62 * scale, -0.9 * scale] });
  const exhaust = new THREE.CylinderGeometry(0.28 * scale, 0.32 * scale, 0.85 * scale, detail.propSegments);
  exhaust.rotateX(Math.PI / 2);
  bucket.add(nacelle, exhaust, materials.matDark, { position: [0, 0.1 * scale, 2.05 * scale] });
  for (const zc of [-1.25 * scale, 0.45 * scale, 1.35 * scale]) {
    const hoop = new THREE.TorusGeometry((0.7 - zc * 0.012) * scale, 0.018 * scale, 5, detail.hoopSegments);
    bucket.add(nacelle, hoop, materials.panel, { position: [0, 0, zc] });
  }

  const hub = new THREE.Group();
  hub.position.set(x, y, z - 2.0 * scale);
  root.add(hub);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.36 * scale, 0.95 * scale, detail.propSegments), materials.matStripe);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.35 * scale;
  spinner.castShadow = true;
  hub.add(spinner);

  const bladeGeo = new THREE.BoxGeometry(0.18 * scale, radius, 0.055 * scale);
  bladeGeo.translate(0, radius * 0.5, 0);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, materials.matDark);
    blade.rotation.z = (b / 4) * Math.PI * 2;
    blade.rotation.y = 0.28;
    blade.castShadow = true;
    hub.add(blade);
  }
  parts.propellers.push(hub);

  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.02, detail.hoopSegments), discMaterial);
  disc.position.set(x, y, z - 2.02 * scale);
  root.add(disc);
  parts.propDiscs.push(disc);
}

function addGearUnit(bucket, root, parts, materials, detail, x, y, z, dualWheel, wheelRadius, strutHeight) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  root.add(pivot);

  bucket.add(pivot, new THREE.CylinderGeometry(0.09, 0.09, strutHeight * 0.72, detail.gearSegments), materials.matDark, {
    position: [0, -strutHeight * 0.35, 0],
    cast: false,
  });
  bucket.add(pivot, new THREE.BoxGeometry(0.22, 0.16, 0.24), materials.matDark, { position: [0, 0.01, 0] });

  const lower = new THREE.Group();
  lower.position.set(0, -strutHeight * 0.55, 0);
  pivot.add(lower);
  bucket.add(lower, new THREE.CylinderGeometry(0.065, 0.065, strutHeight * 0.6, detail.gearSegments), materials.matStrut, {
    position: [0, -strutHeight * 0.25, 0],
    cast: false,
  });
  bucket.add(lower, new THREE.CylinderGeometry(0.05, 0.05, dualWheel ? 0.85 : 0.42, detail.gearSegments), materials.matDark, {
    position: [0, -strutHeight * 0.5, 0],
    rotation: [0, 0, Math.PI / 2],
    cast: false,
  });

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, detail.gearSegments);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.45, wheelRadius * 0.45, 0.3, detail.gearSegments);
  hubGeo.rotateZ(Math.PI / 2);
  const offsets = dualWheel ? [-0.28, 0.28] : [0];
  for (const ox of offsets) {
    const wheel = new THREE.Mesh(tireGeo, materials.matTire);
    wheel.position.set(ox, -strutHeight * 0.5, 0);
    wheel.castShadow = false;
    wheel.receiveShadow = true;
    lower.add(wheel);
    parts.wheels.push(wheel);
    const hub = new THREE.Mesh(hubGeo, materials.matStrut);
    hub.castShadow = false;
    wheel.add(hub);
  }
  parts.gearAssemblies.push({ pivot, lower, baseY: -strutHeight * 0.55 });
}

function buildC130(bucket, root, parts, materials, detail, discMaterial) {
  // Main fuselage, belly fairing, sponsons and aft upsweep.
  const mainFuse = new THREE.CylinderGeometry(2.35, 2.25, 20, detail.bodySegments);
  mainFuse.rotateX(Math.PI / 2);
  bucket.add(root, mainFuse, materials.matBody, { position: [0, 0, -1.5] });
  const belly = new THREE.CylinderGeometry(2.15, 2.05, 19, detail.bodySegments, 1, true, Math.PI, Math.PI);
  belly.rotateX(Math.PI / 2);
  bucket.add(root, belly, materials.matBelly, { position: [0, -0.32, -1.2] });
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.75, 1.35, 7.2), materials.matBelly, { position: [side * 2.25, -1.05, 1.1] });
  }
  const aftBody = new THREE.CylinderGeometry(1.1, 2.25, 7.6, detail.bodySegments);
  aftBody.rotateX(Math.PI / 2);
  bucket.add(root, aftBody, materials.matBody, { position: [0, 0.58, 12.1], rotation: [-0.12, 0, 0] });

  // Raised panel hoops and longitudinal seams provide readable aircraft skin construction.
  const hoopZ = [-8.8, -5.2, -1.6, 2, 5.6, 9.1, 11.2];
  const hoopStep = Math.max(1, Math.ceil(hoopZ.length / detail.hoopCount));
  for (let i = 0; i < hoopZ.length; i += hoopStep) {
    const hoop = new THREE.TorusGeometry(2.31 - Math.max(0, i - 4) * 0.04, 0.018, 5, detail.hoopSegments);
    bucket.add(root, hoop, materials.panel, { position: [0, 0, hoopZ[i]], cast: false });
  }
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.025, 0.025, 18.4), materials.panel, { position: [side * 2.28, 0.18, -1.5], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.025, 0.025, 16.2), materials.panel, { position: [side * 2.28, -0.72, 0], cast: false });
  }

  // Nose radome, flight-deck brow and framed cockpit glazing.
  const noseCone = new THREE.CylinderGeometry(0.85, 2.35, 5.2, detail.bodySegments);
  noseCone.rotateX(-Math.PI / 2);
  bucket.add(root, noseCone, materials.matBody, { position: [0, -0.15, -14.1] });
  const radome = new THREE.SphereGeometry(0.86, detail.bodySegments, Math.max(8, detail.bodySegments / 2), 0, Math.PI * 2, 0, Math.PI / 2);
  radome.rotateX(-Math.PI / 2);
  bucket.add(root, radome, materials.matDark, { position: [0, -0.22, -16.65] });
  bucket.add(root, new THREE.BoxGeometry(2.6, 0.9, 2.4), materials.matBody, { position: [0, 1.05, -12.6] });
  for (const [x, ry] of [[-0.68, -0.18], [0.68, 0.18]]) {
    bucket.add(root, new THREE.PlaneGeometry(1.15, 0.85), materials.matGlass, { position: [x, 0.82, -13.82], rotation: [-0.45, ry, 0], cast: false, receive: false });
  }
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.PlaneGeometry(1.4, 0.78), materials.matGlass, { position: [side * 1.42, 0.82, -12.85], rotation: [0, side * Math.PI * 0.44, 0], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.07, 0.86, 0.07), materials.matDark, { position: [side * 1.1, 0.84, -13.5], rotation: [0, side * 0.35, 0] });
  }
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.92, 0.08), materials.matDark, { position: [0, 0.83, -13.75], rotation: [-0.43, 0, 0] });

  // Cargo bay floor, benches, ribs and framed side door.
  bucket.add(root, new THREE.BoxGeometry(3.6, 0.14, 16.5), materials.matInterior, { position: [0, -1.52, 2], cast: false });
  for (let z = -4; z <= 10; z += 2.8) {
    for (const side of [-1, 1]) {
      bucket.add(root, new THREE.BoxGeometry(0.16, 2.7, 0.2), materials.matInterior, { position: [side * 1.85, -0.05, z], cast: false });
    }
  }
  for (const z of [-2.2, 1.4, 5, 8.6]) {
    for (const side of [-1, 1]) {
      bucket.add(root, new THREE.BoxGeometry(0.68, 0.12, 2.6), materials.matInterior, { position: [side * 1.32, -1.05, z], cast: false });
    }
  }
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.07, 1.52, 2.55), materials.matBody, { position: [side * 2.28, 0.2, 1.4] });
    bucket.add(root, new THREE.BoxGeometry(0.09, 0.08, 2.7), materials.matDark, { position: [side * 2.32, 0.93, 1.4], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.09, 0.08, 2.7), materials.matDark, { position: [side * 2.32, -0.52, 1.4], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.09, 1.5, 0.08), materials.matDark, { position: [side * 2.32, 0.2, 0.1], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.09, 1.5, 0.08), materials.matDark, { position: [side * 2.32, 0.2, 2.7], cast: false });
  }

  // Cargo ramp and tail-ramp hardware.
  const ramp = new THREE.Group();
  ramp.position.set(0, -1.45, 10.2);
  root.add(ramp);
  bucket.add(ramp, new THREE.BoxGeometry(3.4, 0.16, 4.6), materials.matBelly, { position: [0, 0, 2.3], cast: false });
  bucket.add(ramp, new THREE.BoxGeometry(3.15, 0.05, 0.08), materials.matDark, { position: [0, 0.1, 4.5], cast: false });
  ramp.rotation.x = -0.32;
  parts.ramp = ramp;
  const jumpMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
  const jumpLight = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), jumpMat);
  jumpLight.position.set(0, 1.3, 8.5);
  root.add(jumpLight);
  parts.jumpLights.push(jumpMat);

  // High wing, fuel tanks, flaps and ailerons.
  bucket.add(root, new THREE.BoxGeometry(5.2, 0.72, 5.4), materials.matBody, { position: [0, 1.65, -1.2] });
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(9.6, 0.44, 4.8), materials.matWing, { position: [side * 6.8, 1.68, -1.1], rotation: [0, side * 0.04, side * 0.035] });
    bucket.add(root, new THREE.BoxGeometry(8.8, 0.32, 3.4), materials.matWing, { position: [side * 15.6, 1.98, -0.5], rotation: [0, side * 0.09, side * 0.045] });
    const tank = new THREE.CylinderGeometry(0.42, 0.38, 4.2, detail.propSegments);
    tank.rotateX(Math.PI / 2);
    bucket.add(root, tank, materials.matBelly, { position: [side * 9.2, 0.95, -1.4] });
    bucket.add(root, new THREE.BoxGeometry(0.16, 0.28, 0.8), materials.matDark, { position: [side * 9.2, 1.28, -1.4] });

    for (let i = 0; i < 4; i++) {
      const panel = new THREE.BoxGeometry(0.025, 0.018, 3.7);
      bucket.add(root, panel, materials.panel, { position: [side * (7.2 + i * 2.3), 1.91, -1.1], rotation: [0, side * 0.04, side * 0.035], cast: false });
    }

    const flapPivot = new THREE.Group();
    flapPivot.position.set(side * 6.8, 1.58, 1.35);
    root.add(flapPivot);
    bucket.add(flapPivot, new THREE.BoxGeometry(7.2, 0.14, 1.15), materials.matBelly, { position: [0, 0, 0.55], cast: false });
    parts.flaps.push(flapPivot);

    const ailPivot = new THREE.Group();
    ailPivot.position.set(side * 15.4, 1.9, 1.25);
    root.add(ailPivot);
    bucket.add(ailPivot, new THREE.BoxGeometry(6.8, 0.12, 0.95), materials.matBelly, { position: [0, 0, 0.45], cast: false });
    parts.ailerons.push({ pivot: ailPivot, side });
  }

  // Vertical fin, rudder and horizontal stabilisers/elevators.
  bucket.add(root, new THREE.BoxGeometry(0.38, 6.4, 4.6), materials.matWing, { position: [0, 4.4, 12.6], rotation: [-0.18, 0, 0] });
  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 4.4, 15);
  root.add(rudderPivot);
  bucket.add(rudderPivot, new THREE.BoxGeometry(0.24, 5.8, 1.4), materials.matBelly, { position: [0, 0, 0.65], rotation: [-0.18, 0, 0], cast: false });
  parts.rudder = rudderPivot;
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(7.2, 0.28, 2.8), materials.matWing, { position: [side * 3.8, 1.9, 13.8], rotation: [0, side * 0.1, 0] });
    const elevPivot = new THREE.Group();
    elevPivot.position.set(side * 3.8, 1.9, 15.2);
    root.add(elevPivot);
    bucket.add(elevPivot, new THREE.BoxGeometry(6.6, 0.14, 0.95), materials.matBelly, { position: [0, 0, 0.45], cast: false });
    parts.elevators.push(elevPivot);
  }

  // Four nacelles with four-blade propellers.
  for (const [x, y, z] of [[-12.2, 1.48, -2], [-5.8, 1.28, -2.4], [5.8, 1.28, -2.4], [12.2, 1.48, -2]]) {
    addTurboprop(bucket, root, parts, materials, detail, x, y, z, 2.05, 1, discMaterial);
  }

  // Landing gear.
  addGearUnit(bucket, root, parts, materials, detail, 0, -1.35, -10.8, true, 0.44, 1.05);
  addGearUnit(bucket, root, parts, materials, detail, -2.3, -1.3, 1.3, true, 0.56, 1.15);
  addGearUnit(bucket, root, parts, materials, detail, 2.3, -1.3, 1.3, true, 0.56, 1.15);

  // Refuelling probe, gun blisters, antenna arrays and service panels.
  addTube(bucket, root, [1.15, -0.25, -14.9], [1.75, -0.05, -17.1], 0.045, materials.matStrut, 8);
  bucket.add(root, new THREE.ConeGeometry(0.09, 0.38, 8), materials.matDark, { position: [1.78, -0.04, -17.35], rotation: [-1.25, 0, 0] });
  for (const side of [-1, 1]) {
    const blister = new THREE.SphereGeometry(0.34, 10, 7);
    bucket.add(root, blister, materials.matDark, { position: [side * 2.58, -0.25, 0.5], scale: [0.65, 1, 1.3] });
    addTube(bucket, root, [side * 2.7, -0.25, 0.25], [side * 2.92, -0.25, -0.45], 0.035, materials.matStrut, 7);
  }
  for (const z of [-4.8, 2.8, 8.6]) {
    bucket.add(root, new THREE.BoxGeometry(0.04, 0.32, 0.42), materials.matDark, { position: [0, 2.32, z], rotation: [0, 0, 0] });
  }
  bucket.add(root, new THREE.BoxGeometry(0.52, 0.035, 0.72), materials.panel, { position: [-1.1, 2.33, -7], cast: false });
  bucket.add(root, new THREE.BoxGeometry(0.38, 0.035, 0.52), materials.panel, { position: [1.35, 1.42, 6.1], cast: false });

  // Tactical stripe and navigation / anti-collision lighting.
  bucket.add(root, new THREE.BoxGeometry(4.74, 0.18, 0.7), materials.matStripe, { position: [0, 0.85, -8.2], cast: false });
  addNavigationBulb(parts, root, 0xff2b2b, -20, 2.15, -0.2, true, 0.2);
  addNavigationBulb(parts, root, 0x35ff5a, 20, 2.15, -0.2, true, 0.2);
  addNavigationBulb(parts, root, 0xffffff, 0, 7.6, 14.2, true, 0.18);
  const beaconTop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3026 }));
  beaconTop.position.set(0, 2.48, 2.5);
  root.add(beaconTop);
  parts.navLights.push(beaconTop);
  const beaconBottom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3026 }));
  beaconBottom.position.set(0, -2.42, 1.1);
  root.add(beaconBottom);
  parts.navLights.push(beaconBottom);

  const spot = new THREE.SpotLight(0xfff1d6, 0, 120, Math.PI / 6, 0.45, 1.2);
  spot.position.set(0, -1.8, -12.5);
  spot.target.position.set(0, -12, -55);
  root.add(spot, spot.target);
  parts.landingLight = spot;
}

function buildRecon(bucket, root, parts, materials, detail, discMaterial) {
  // Sleek central fuselage and pointed nose.
  const fuse = new THREE.CylinderGeometry(0.75, 0.65, 9.6, detail.bodySegments);
  fuse.rotateX(Math.PI / 2);
  bucket.add(root, fuse, materials.matBody);
  const nose = new THREE.ConeGeometry(0.75, 2.6, detail.bodySegments);
  nose.rotateX(-Math.PI / 2);
  bucket.add(root, nose, materials.matBelly, { position: [0, -0.05, -6.1] });
  bucket.add(root, new THREE.BoxGeometry(0.9, 0.16, 7.2), materials.matBelly, { position: [0, -0.58, 0.2] });

  // Bubble canopy with structural frames and an ejection seat silhouette.
  const canopy = new THREE.SphereGeometry(0.72, detail.bodySegments, Math.max(8, detail.bodySegments / 2), 0, Math.PI * 2, 0, Math.PI * 0.55);
  canopy.scale(0.88, 0.85, 2.6);
  bucket.add(root, canopy, materials.matGlass, { position: [0, 0.52, -2.4], cast: false, receive: false });
  bucket.add(root, new THREE.BoxGeometry(0.48, 0.42, 0.18), materials.matInterior, { position: [0, 0.48, -2.1], cast: false });
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.78, 0.08), materials.matDark, { position: [0, 0.82, -2.15] });
  for (const z of [-3.25, -1.75]) {
    const frame = new THREE.TorusGeometry(0.58, 0.025, 5, detail.hoopSegments, Math.PI);
    bucket.add(root, frame, materials.matDark, { position: [0, 0.48, z], rotation: [0, 0, 0], cast: false });
  }

  // Low-swept wings, spars, flaps and ailerons.
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(6.2, 0.22, 2.1), materials.matWing, { position: [side * 3.4, -0.05, -0.4], rotation: [0, side * 0.14, side * 0.04] });
    bucket.add(root, new THREE.BoxGeometry(5.6, 0.06, 0.08), materials.panel, { position: [side * 3.4, 0.09, -0.72], rotation: [0, side * 0.14, 0], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.12, 0.16, 1.7), materials.matDark, { position: [side * 3.4, 0.02, -0.4] });

    const flapPivot = new THREE.Group();
    flapPivot.position.set(side * 1.9, -0.08, 0.72);
    root.add(flapPivot);
    bucket.add(flapPivot, new THREE.BoxGeometry(2.3, 0.08, 0.58), materials.matBelly, { position: [0, 0, 0.28], cast: false });
    parts.flaps.push(flapPivot);

    const ailPivot = new THREE.Group();
    ailPivot.position.set(side * 4.8, 0.02, 0.78);
    root.add(ailPivot);
    bucket.add(ailPivot, new THREE.BoxGeometry(2.4, 0.08, 0.52), materials.matBelly, { position: [0, 0, 0.24], cast: false });
    parts.ailerons.push({ pivot: ailPivot, side });
  }

  // Tail boom, fin, rudder and tailplane.
  bucket.add(root, new THREE.CylinderGeometry(0.43, 0.66, 4.2, detail.bodySegments), materials.matBody, { position: [0, 0.28, 4.4], rotation: [Math.PI / 2, 0, 0] });
  bucket.add(root, new THREE.BoxGeometry(0.18, 2.5, 1.9), materials.matWing, { position: [0, 1.4, 4.4], rotation: [-0.22, 0, 0] });
  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 1.4, 5.35);
  root.add(rudderPivot);
  bucket.add(rudderPivot, new THREE.BoxGeometry(0.12, 2.2, 0.65), materials.matBelly, { position: [0, 0, 0.3], rotation: [-0.22, 0, 0], cast: false });
  parts.rudder = rudderPivot;
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(2.4, 0.14, 1.2), materials.matWing, { position: [side * 1.3, 0.15, 4.6], rotation: [0, side * 0.16, 0] });
    const elevPivot = new THREE.Group();
    elevPivot.position.set(side * 1.3, 0.15, 5.2);
    root.add(elevPivot);
    bucket.add(elevPivot, new THREE.BoxGeometry(2.2, 0.08, 0.45), materials.matBelly, { position: [0, 0, 0.22], cast: false });
    parts.elevators.push(elevPivot);
  }

  // Wing-mounted nacelles and four-blade propellers.
  for (const side of [-1, 1]) {
    addTurboprop(bucket, root, parts, materials, detail, side * 2.55, -0.08, -1.1, 1.15, 0.55, discMaterial);
  }

  // Tricycle landing gear.
  addGearUnit(bucket, root, parts, materials, detail, 0, -0.58, -3.6, false, 0.28, 0.68);
  addGearUnit(bucket, root, parts, materials, detail, -1.75, -0.56, 0.55, false, 0.32, 0.7);
  addGearUnit(bucket, root, parts, materials, detail, 1.75, -0.56, 0.55, false, 0.32, 0.7);

  // FLIR/sensor ball with an emissive lens, plus rear-facing exhaust nozzles.
  bucket.add(root, new THREE.SphereGeometry(0.42, 12, 9), materials.matDark, { position: [0, -0.72, -2.9], scale: [1, 0.86, 1.12] });
  bucket.add(root, new THREE.CylinderGeometry(0.2, 0.24, 0.09, 14), materials.lens, { position: [0, -0.79, -3.34], rotation: [Math.PI / 2, 0, 0], cast: false, receive: false });
  for (const side of [-1, 1]) {
    const nozzle = new THREE.CylinderGeometry(0.18, 0.24, 0.75, detail.propSegments);
    nozzle.rotateX(Math.PI / 2);
    bucket.add(root, nozzle, materials.matDark, { position: [side * 0.34, -0.18, 5.72] });
    const heat = new THREE.CylinderGeometry(0.15, 0.15, 0.08, detail.propSegments);
    heat.rotateX(Math.PI / 2);
    bucket.add(root, heat, materials.heat, { position: [side * 0.34, -0.18, 6.1], cast: false, receive: false });
  }

  // Antenna blades, formation light and warning stripe.
  for (const z of [-0.8, 2.1]) {
    bucket.add(root, new THREE.BoxGeometry(0.035, 0.27, 0.34), materials.matDark, { position: [0, 0.73, z] });
  }
  bucket.add(root, new THREE.BoxGeometry(1.52, 0.1, 0.45), materials.matStripe, { position: [0, 0.3, -3.8], cast: false });
  addNavigationBulb(parts, root, 0xff2b2b, -6.5, 0.1, 0.2, false, 0.14);
  addNavigationBulb(parts, root, 0x35ff5a, 6.5, 0.1, 0.2, false, 0.14);
  addNavigationBulb(parts, root, 0xffffff, 0, 2.65, 4.9, false, 0.13);

  const spot = new THREE.SpotLight(0xfff1d6, 0, 100, Math.PI / 6, 0.45, 1.2);
  spot.position.set(0, -0.5, -5);
  spot.target.position.set(0, -10, -45);
  root.add(spot, spot.target);
  parts.landingLight = spot;
}

/**
 * Build a richer Ultra C-130 or recon aircraft and expose all animated parts through userData.
 */
export function buildUltraAircraftBody({ profile = 'c130', mats = null, highQuality = false, quality = 0 } = {}) {
  const root = new THREE.Group();
  root.name = profile === 'c130' ? 'Ultra_C130J_Aircraft' : 'Ultra_AF29_Peregrine';
  const detail = getDetail(highQuality, quality);
  const materials = resolveMaterials(mats);
  const bucket = new GeometryBucket();
  const parts = {
    propellers: [],
    propDiscs: [],
    strobes: [],
    navLights: [],
    landingLight: null,
    jumpLights: [],
    wheels: [],
    gearAssemblies: [],
    ailerons: [],
    flaps: [],
    elevators: [],
    rudder: null,
    ramp: null,
  };
  const discMaterial = propDiscMaterial();

  if (profile === 'c130') buildC130(bucket, root, parts, materials, detail, discMaterial);
  else buildRecon(bucket, root, parts, materials, detail, discMaterial);
  bucket.flush(root);

  root.userData.ultraAircraft = true;
  root.userData.detailTier = detail.tier;
  root.userData.detailName = detail.name;
  root.userData.ultraAircraftParts = parts;

  const reportKey = `aircraft:${detail.tier}`;
  if (!reportedTiers.has(reportKey)) {
    reportedTiers.add(reportKey);
    console.info(`[Atomic Ultra] Tactical aircraft model detail: ${detail.name} (quality ${detail.tier})`);
  }
  return root;
}
