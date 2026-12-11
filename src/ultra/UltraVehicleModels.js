import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Ultra-only procedural tactical vehicle model kit.
 *
 * This module has no import-time side effects. It is only invoked by the Ultra vehicle path and
 * deliberately contains no GLB loading: every panel, fastener, wheel and light is generated at
 * runtime so the paid edition stays self-contained.
 */

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _matrix = new THREE.Matrix4();
const _scale = new THREE.Vector3(1, 1, 1);

const DETAIL = Object.freeze({
  1: { name: 'budget', tread: 24, treadWidth: 0.72, rimSegments: 18, tireSegments: 14, spokes: 6, rivets: 0, gaps: 4 },
  2: { name: 'mid', tread: 32, treadWidth: 0.78, rimSegments: 22, tireSegments: 20, spokes: 7, rivets: 24, gaps: 8 },
  3: { name: 'high', tread: 44, treadWidth: 0.82, rimSegments: 28, tireSegments: 28, spokes: 8, rivets: 48, gaps: 14 },
});

const reportedTiers = new Set();

function getDetail(highQuality, quality) {
  const tier = Math.max(1, Math.min(3, Number(quality) || (highQuality ? 2 : 1)));
  return { tier, ...DETAIL[tier] };
}

function safeGet(mats, key) {
  try {
    return mats?.get?.(key) || null;
  } catch {
    return null;
  }
}

function makeMaterial(mats, options, preset = 'prop') {
  const mat = new THREE.MeshStandardMaterial(options);
  mats?.applyUnify?.(mat, preset);
  return mat;
}

function createVehicleMaterials(mats, variant, tier) {
  const buggy = variant === 'buggy';
  const base = safeGet(mats, buggy ? 'sand' : 'militaryOlive')
    || safeGet(mats, buggy ? 'coastSand' : 'dropOlive')
    || safeGet(mats, 'metalSheet');
  const metal = safeGet(mats, 'metalSheet');
  const steel = safeGet(mats, 'steelPlate');

  const armor = makeMaterial(mats, {
    name: `ultra_vehicle_armor_${buggy ? 'sand' : 'olive'}`,
    color: buggy ? 0xb59a6d : 0x4e5a3f,
    map: base?.map || metal?.map || null,
    normalMap: metal?.normalMap || base?.normalMap || null,
    roughnessMap: metal?.roughnessMap || base?.roughnessMap || null,
    roughness: buggy ? 0.68 : 0.57,
    metalness: buggy ? 0.24 : 0.46,
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  const frame = makeMaterial(mats, {
    name: 'ultra_vehicle_frame',
    color: 0x202529,
    map: steel?.map || null,
    normalMap: steel?.normalMap || null,
    roughnessMap: steel?.roughnessMap || null,
    roughness: 0.43,
    metalness: 0.78,
  });
  const chrome = makeMaterial(mats, {
    name: 'ultra_vehicle_metal',
    color: 0xa7b0b8,
    map: steel?.map || null,
    normalMap: steel?.normalMap || null,
    roughness: 0.22,
    metalness: 0.92,
  });
  const dark = makeMaterial(mats, {
    name: 'ultra_vehicle_panel_gap',
    color: 0x111416,
    roughness: 0.72,
    metalness: 0.36,
  });
  const rubber = makeMaterial(mats, {
    name: 'ultra_vehicle_rubber',
    color: 0x111315,
    roughness: 0.94,
    metalness: 0.03,
  });
  const seat = makeMaterial(mats, {
    name: 'ultra_vehicle_interior',
    color: 0x292722,
    roughness: 0.9,
    metalness: 0.04,
  });
  const caliper = makeMaterial(mats, {
    name: 'ultra_vehicle_brake_caliper',
    color: 0x8b3b22,
    roughness: 0.4,
    metalness: 0.62,
  });
  const glass = tier >= 3
    ? new THREE.MeshPhysicalMaterial({
      name: 'ultra_vehicle_glass',
      color: 0x19313a,
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.64,
      transmission: 0.12,
      thickness: 0.025,
      envMapIntensity: 1.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    : new THREE.MeshStandardMaterial({
      name: 'ultra_vehicle_glass',
      color: 0x162a33,
      roughness: 0.08,
      metalness: 0.72,
      transparent: true,
      opacity: 0.6,
      envMapIntensity: 1.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const headlight = new THREE.MeshStandardMaterial({
    name: 'ultra_vehicle_headlight',
    color: 0xfff4d2,
    emissive: 0xffe7aa,
    emissiveIntensity: 3.2,
    roughness: 0.2,
    metalness: 0.05,
  });
  const brake = new THREE.MeshStandardMaterial({
    name: 'ultra_vehicle_brake_light',
    color: 0x65100d,
    emissive: 0x8d100b,
    emissiveIntensity: 0.55,
    roughness: 0.26,
    metalness: 0.08,
  });
  const amber = new THREE.MeshStandardMaterial({
    name: 'ultra_vehicle_amber',
    color: 0xd48b21,
    emissive: 0xffa51f,
    emissiveIntensity: 2.4,
    roughness: 0.24,
    metalness: 0.05,
  });

  return { armor, frame, chrome, dark, rubber, seat, caliper, glass, headlight, brake, amber };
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

function addInstances(parent, geometry, material, matrices, castShadow = true) {
  if (!matrices.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function instanceMatrix(position, quaternion = new THREE.Quaternion(), scale = [1, 1, 1]) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(position[0], position[1], position[2]),
    quaternion,
    new THREE.Vector3(scale[0], scale[1], scale[2]),
  );
}

function buildTireGeometry(radius, width, segments) {
  const profile = [
    new THREE.Vector2(radius * 0.61, -width * 0.5),
    new THREE.Vector2(radius * 0.86, -width * 0.5),
    new THREE.Vector2(radius * 0.98, -width * 0.34),
    new THREE.Vector2(radius, -width * 0.2),
    new THREE.Vector2(radius, width * 0.2),
    new THREE.Vector2(radius * 0.98, width * 0.34),
    new THREE.Vector2(radius * 0.86, width * 0.5),
    new THREE.Vector2(radius * 0.61, width * 0.5),
    new THREE.Vector2(radius * 0.59, width * 0.36),
    new THREE.Vector2(radius * 0.59, -width * 0.36),
    new THREE.Vector2(radius * 0.61, -width * 0.5),
  ];
  const geo = new THREE.LatheGeometry(profile, segments);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

function buildWheel(diameter, width, detail, materials) {
  const group = new THREE.Group();
  group.name = 'Ultra_AT_Wheel';
  const bucket = new GeometryBucket();
  const radius = diameter * 0.5;
  const rimRadius = radius * 0.57;

  bucket.add(group, buildTireGeometry(radius, width, detail.tireSegments), materials.rubber);
  for (const side of [-1, 1]) {
    const sidewall = new THREE.TorusGeometry(radius * 0.71, width * 0.055, 6, detail.rimSegments);
    sidewall.rotateY(Math.PI / 2);
    bucket.add(group, sidewall, materials.rubber, { position: [side * width * 0.5, 0, 0] });
  }

  const rim = new THREE.CylinderGeometry(rimRadius, rimRadius * 0.97, width * 0.78, detail.rimSegments, 1, false);
  rim.rotateZ(Math.PI / 2);
  bucket.add(group, rim, materials.frame);

  const lip = new THREE.TorusGeometry(rimRadius * 0.96, width * 0.045, 6, detail.rimSegments);
  lip.rotateY(Math.PI / 2);
  bucket.add(group, lip, materials.chrome, { position: [width * 0.4, 0, 0] });

  for (let i = 0; i < detail.spokes; i++) {
    const angle = (i / detail.spokes) * Math.PI * 2;
    bucket.add(group, new THREE.BoxGeometry(width * 0.62, rimRadius * 0.92, width * 0.12), materials.chrome, {
      position: [0, 0, 0],
      rotation: [angle, 0, 0],
    });
  }

  const disc = new THREE.CylinderGeometry(rimRadius * 0.68, rimRadius * 0.68, width * 0.1, 16, 1, false);
  disc.rotateZ(Math.PI / 2);
  bucket.add(group, disc, materials.chrome, { position: [width * 0.53, 0, 0] });

  bucket.add(group, new THREE.BoxGeometry(width * 0.16, radius * 0.42, radius * 0.25), materials.caliper, {
    position: [width * 0.57, radius * 0.28, -radius * 0.12],
    rotation: [0.12, 0, -0.1],
  });
  bucket.flush(group);

  const treadMatrices = [];
  const treadGeo = new THREE.BoxGeometry(width * detail.treadWidth, radius * 0.16, radius * 0.11);
  for (let i = 0; i < detail.tread; i++) {
    const angle = (i / detail.tread) * Math.PI * 2;
    const y = Math.cos(angle) * radius * 0.985;
    const z = Math.sin(angle) * radius * 0.985;
    treadMatrices.push(instanceMatrix([0, y, z], new THREE.Quaternion().setFromEuler(new THREE.Euler(angle, 0, 0))));
  }
  addInstances(group, treadGeo, materials.rubber, treadMatrices, true);

  const lugMatrices = [];
  const lugGeo = new THREE.CylinderGeometry(radius * 0.045, radius * 0.045, width * 0.08, 6);
  lugGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < detail.spokes; i++) {
    const angle = (i / detail.spokes) * Math.PI * 2;
    lugMatrices.push(instanceMatrix([
      width * 0.63,
      Math.cos(angle) * rimRadius * 0.38,
      Math.sin(angle) * rimRadius * 0.38,
    ]));
  }
  addInstances(group, lugGeo, materials.chrome, lugMatrices, false);

  return group;
}

export function buildUltraVehicleWheel({
  diameter = 0.92,
  width = 0.31,
  highQuality = false,
  quality = 0,
  mats = null,
  materials = null,
  variant = 'mrap',
}) {
  const detail = getDetail(highQuality, quality);
  const ownMaterials = materials || createVehicleMaterials(mats, variant, detail.tier);
  return buildWheel(diameter, width, detail, ownMaterials);
}

function addCommonVehicleDetails(bucket, root, materials, detail, buggy) {
  // Tow eyes, mirrors, antenna, exhaust and mud flaps are shared by both tactical variants.
  for (const side of [-1, 1]) {
    const hook = new THREE.TorusGeometry(0.075, 0.018, 5, 10, Math.PI * 1.45);
    bucket.add(root, hook, materials.chrome, {
      position: [side * 0.48, buggy ? 0.48 : 0.52, buggy ? -2.02 : -2.38],
      rotation: [0, Math.PI / 2, side > 0 ? -0.55 : 2.6],
    });
    addTube(bucket, root, [side * 0.67, buggy ? 1.28 : 1.38, -1.1], [side * 0.82, buggy ? 1.3 : 1.42, -1.05], 0.018, materials.frame, 6);
    bucket.add(root, new THREE.BoxGeometry(0.09, 0.18, 0.14), materials.chrome, {
      position: [side * 0.86, buggy ? 1.31 : 1.43, -1.04],
      rotation: [0, side * 0.16, 0],
    });
  }

  addTube(bucket, root, [buggy ? -0.28 : -0.72, buggy ? 0.78 : 0.61, buggy ? 1.52 : 2.24], [buggy ? -0.34 : -0.78, buggy ? 0.73 : 0.55, buggy ? 2.12 : 2.48], 0.045, materials.chrome, 8);
  bucket.add(root, new THREE.CylinderGeometry(0.06, 0.055, 0.11, 8), materials.dark, {
    position: [buggy ? -0.34 : -0.78, buggy ? 0.73 : 0.55, buggy ? 2.15 : 2.5],
    rotation: [Math.PI / 2, 0, 0],
  });

  const antennaBase = buggy ? [0.54, 0.75, 1.5] : [0.76, 1.45, 1.72];
  addTube(bucket, root, antennaBase, [antennaBase[0] + 0.03, antennaBase[1] + 0.9, antennaBase[2] + 0.02], 0.009, materials.dark, 5);
  bucket.add(root, new THREE.SphereGeometry(0.025, 6, 4), materials.chrome, {
    position: [antennaBase[0] + 0.03, antennaBase[1] + 0.91, antennaBase[2] + 0.02],
  });

  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.025, 0.3, 0.24), materials.rubber, {
      position: [side * (buggy ? 0.84 : 0.91), 0.34, buggy ? 1.55 : 2.08],
      rotation: [0.08, 0, side * 0.04],
    });
  }
}

function addVehicleRivets(root, materials, detail, buggy) {
  if (detail.rivets <= 0) return;
  const sideMatrices = [];
  const sideGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6);
  sideGeo.rotateZ(Math.PI / 2);
  const sideQuat = new THREE.Quaternion().setFromAxisAngle(_up, Math.PI / 2);
  const rows = Math.min(buggy ? 8 : 14, Math.max(8, Math.floor(detail.rivets / 2)));
  for (const side of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const t = i / Math.max(1, rows - 1);
      const z = buggy ? -0.75 + t * 1.45 : -0.72 + t * 2.25;
      const y = buggy ? 0.83 : 1.22;
      sideMatrices.push(instanceMatrix([side * (buggy ? 0.73 : 0.895), y, z], sideQuat));
    }
  }
  addInstances(root, sideGeo, materials.chrome, sideMatrices, false);

  if (detail.tier >= 3) {
    const topMatrices = [];
    const topGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6);
    for (let i = 0; i < 12; i++) {
      const x = -0.55 + (i / 11) * 1.1;
      topMatrices.push(instanceMatrix([x, buggy ? 0.95 : 1.23, buggy ? -1.55 : -1.9]));
    }
    addInstances(root, topGeo, materials.chrome, topMatrices, false);
  }
}

function buildMRAP(bucket, root, materials, detail) {
  // Separate armor panels make the silhouette read as a kit-built MRAP rather than one box.
  bucket.add(root, new THREE.BoxGeometry(1.72, 0.52, 4.15), materials.armor, { position: [0, 0.73, 0.02] });
  bucket.add(root, new THREE.BoxGeometry(1.62, 0.38, 1.34), materials.armor, { position: [0, 1.02, -1.55], rotation: [-0.07, 0, 0] });
  bucket.add(root, new THREE.BoxGeometry(1.58, 0.91, 1.94), materials.armor, { position: [0, 1.22, 0.14] });
  bucket.add(root, new THREE.BoxGeometry(1.72, 0.1, 1.82), materials.frame, { position: [0, 1.69, 0.18] });

  // Doors, lower armour, cargo tub and tailgate.
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.065, 0.67, 0.86), materials.armor, { position: [side * 0.88, 1.13, -0.38] });
    bucket.add(root, new THREE.BoxGeometry(0.065, 0.67, 0.86), materials.armor, { position: [side * 0.88, 1.13, 0.62] });
    bucket.add(root, new THREE.BoxGeometry(0.22, 0.13, 0.96), materials.frame, { position: [side * 0.95, 0.97, -1.48] });
    bucket.add(root, new THREE.BoxGeometry(0.22, 0.13, 0.96), materials.frame, { position: [side * 0.95, 0.97, 1.44] });
    bucket.add(root, new THREE.BoxGeometry(0.18, 0.08, 1.55), materials.frame, { position: [side * 0.98, 0.39, 0.02] });
    bucket.add(root, new THREE.BoxGeometry(0.08, 0.1, 1.25), materials.chrome, { position: [side * 0.985, 0.43, 0.02] });
    bucket.add(root, new THREE.BoxGeometry(0.07, 0.29, 0.09), materials.chrome, { position: [side * 0.92, 1.12, 0.1] });
  }
  bucket.add(root, new THREE.BoxGeometry(1.66, 0.48, 0.07), materials.armor, { position: [0, 1.02, 2.12] });
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.47, 1.8), materials.armor, { position: [-0.82, 1.01, 1.18] });
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.47, 1.8), materials.armor, { position: [0.82, 1.01, 1.18] });
  bucket.add(root, new THREE.BoxGeometry(1.62, 0.06, 1.72), materials.frame, { position: [0, 0.76, 1.18] });

  // Sloped ballistic glazing with separate frames.
  bucket.add(root, new THREE.BoxGeometry(1.52, 0.5, 0.035), materials.glass, { position: [0, 1.39, -0.88], rotation: [-0.58, 0, 0], cast: false, receive: false });
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.035, 0.39, 0.73), materials.glass, { position: [side * 0.91, 1.38, -0.36], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.035, 0.39, 0.73), materials.glass, { position: [side * 0.91, 1.38, 0.48], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.055, 0.45, 0.045), materials.frame, { position: [side * 0.925, 1.38, 0.07] });
  }

  // True wheel-arch rings instead of flat fender strips.
  for (const side of [-1, 1]) {
    for (const z of [-1.48, 1.44]) {
      const arch = new THREE.TorusGeometry(0.54, 0.075, 7, 18, Math.PI);
      bucket.add(root, arch, materials.frame, { position: [side * 0.95, 0.48, z], rotation: [0, Math.PI / 2, 0] });
    }
  }

  // Bumpers, winch and bull bar.
  bucket.add(root, new THREE.BoxGeometry(2.02, 0.22, 0.24), materials.frame, { position: [0, 0.54, -2.3] });
  bucket.add(root, new THREE.BoxGeometry(2.02, 0.24, 0.22), materials.frame, { position: [0, 0.54, 2.28] });
  bucket.add(root, new THREE.CylinderGeometry(0.1, 0.1, 0.78, 12), materials.chrome, { position: [0, 0.67, -2.38], rotation: [0, 0, Math.PI / 2] });
  addTube(bucket, root, [-0.7, 0.64, -2.37], [-0.7, 1.05, -2.25], 0.037, materials.frame);
  addTube(bucket, root, [0.7, 0.64, -2.37], [0.7, 1.05, -2.25], 0.037, materials.frame);
  addTube(bucket, root, [-0.7, 1.05, -2.25], [0.7, 1.05, -2.25], 0.037, materials.frame);
  addTube(bucket, root, [-0.7, 0.72, -2.38], [-0.7, 0.95, -2.38], 0.035, materials.frame);
  addTube(bucket, root, [0.7, 0.72, -2.38], [0.7, 0.95, -2.38], 0.035, materials.frame);

  // Snorkel follows the windscreen pillar instead of floating over the bodywork.
  addTube(bucket, root, [0.7, 1.1, -1.82], [0.76, 1.86, -1.76], 0.055, materials.frame, 10);
  addTube(bucket, root, [0.76, 1.86, -1.76], [0.76, 1.96, -1.42], 0.055, materials.frame, 10);
  bucket.add(root, new THREE.CylinderGeometry(0.07, 0.055, 0.12, 10), materials.dark, { position: [0.76, 1.98, -1.34], rotation: [-0.35, 0, 0] });

  // Roof rack, cross rails, turret ring and stowage.
  for (const side of [-1, 1]) {
    addTube(bucket, root, [side * 0.67, 1.79, -0.5], [side * 0.67, 1.79, 0.85], 0.025, materials.frame, 6);
  }
  for (const z of [-0.45, 0.02, 0.49, 0.83]) {
    addTube(bucket, root, [-0.7, 1.79, z], [0.7, 1.79, z], 0.021, materials.frame, 6);
  }
  bucket.add(root, new THREE.BoxGeometry(0.42, 0.38, 0.22), materials.frame, { position: [0.42, 1.99, 0.36] });
  bucket.add(root, new THREE.BoxGeometry(0.38, 0.34, 0.2), materials.armor, { position: [-0.43, 1.96, 0.4] });
  addTube(bucket, root, [-0.27, 2.14, 0.4], [-0.16, 2.14, 0.4], 0.018, materials.chrome, 6);
  addTube(bucket, root, [-0.27, 2.14, 0.4], [-0.27, 2.04, 0.4], 0.018, materials.chrome, 6);
  bucket.add(root, new THREE.CylinderGeometry(0.43, 0.47, 0.12, 18), materials.frame, { position: [0, 1.77, 0.28] });
  bucket.add(root, new THREE.BoxGeometry(0.23, 0.2, 0.4), materials.frame, { position: [0, 1.94, 0.12] });
  bucket.add(root, new THREE.CylinderGeometry(0.028, 0.034, 1.02, 8), materials.chrome, { position: [0, 1.95, -0.46], rotation: [Math.PI / 2, 0, 0] });

  // Cargo details in the rear tub.
  bucket.add(root, new THREE.BoxGeometry(0.46, 0.42, 0.24), materials.armor, { position: [0.48, 1.02, 1.86] });
  bucket.add(root, new THREE.BoxGeometry(0.42, 0.36, 0.22), materials.frame, { position: [-0.5, 0.98, 1.84] });
  addTube(bucket, root, [0.39, 1.24, 1.86], [0.56, 1.24, 1.86], 0.017, materials.chrome, 6);
  addTube(bucket, root, [0.39, 1.24, 1.86], [0.39, 1.14, 1.86], 0.017, materials.chrome, 6);

  // Grille, headlamps, markers and tail lamps.
  bucket.add(root, new THREE.BoxGeometry(1.25, 0.27, 0.065), materials.dark, { position: [0, 0.77, -2.105] });
  for (let i = 0; i < 7; i++) {
    bucket.add(root, new THREE.BoxGeometry(0.035, 0.25, 0.04), materials.chrome, { position: [-0.48 + i * 0.16, 0.77, -2.145] });
  }
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.25, 0.15, 0.06), materials.headlight, { position: [side * 0.67, 0.83, -2.13], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.11, 0.08, 0.06), materials.amber, { position: [side * 0.86, 0.91, -2.13], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.24, 0.15, 0.06), materials.brake, { position: [side * 0.67, 0.83, 2.31], cast: false, receive: false });
  }

  // Amber roof beacon.
  bucket.add(root, new THREE.CylinderGeometry(0.09, 0.11, 0.05, 12), materials.frame, { position: [0, 1.76, -0.66] });
  bucket.add(root, new THREE.CylinderGeometry(0.075, 0.085, 0.14, 12), materials.amber, { position: [0, 1.85, -0.66], cast: false, receive: false });
  bucket.add(root, new THREE.SphereGeometry(0.075, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), materials.amber, { position: [0, 1.92, -0.66], cast: false, receive: false });

  // Visible panel-gap insets.
  const gapZ = [-1.96, -0.82, 0.08, 1.0, 2.08];
  for (let i = 0; i < Math.min(detail.gaps, gapZ.length); i++) {
    bucket.add(root, new THREE.BoxGeometry(1.48, 0.018, 0.028), materials.dark, { position: [0, 1.215, gapZ[i]], cast: false });
  }
}

function buildBuggy(bucket, root, materials, detail) {
  // Ballistic skid tub and separate nose/rear armour skins.
  bucket.add(root, new THREE.BoxGeometry(1.42, 0.34, 3.86), materials.frame, { position: [0, 0.48, 0.02] });
  bucket.add(root, new THREE.BoxGeometry(1.34, 0.24, 1.34), materials.armor, { position: [0, 0.73, -1.24], rotation: [0.14, 0, 0] });
  bucket.add(root, new THREE.BoxGeometry(1.5, 0.22, 0.83), materials.armor, { position: [0, 0.78, 1.49] });
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.42, 1.72), materials.armor, { position: [-0.72, 0.68, 0.12] });
  bucket.add(root, new THREE.BoxGeometry(0.08, 0.42, 1.72), materials.armor, { position: [0.72, 0.68, 0.12] });

  // Bucket seats, dashboard and steering wheel.
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.42, 0.12, 0.44), materials.seat, { position: [side * 0.36, 0.69, 0.16], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.42, 0.61, 0.12), materials.seat, { position: [side * 0.36, 0.98, 0.37], rotation: [-0.18, 0, 0], cast: false });
    bucket.add(root, new THREE.BoxGeometry(0.1, 0.23, 0.1), materials.seat, { position: [side * 0.36, 1.35, 0.43], cast: false });
  }
  bucket.add(root, new THREE.BoxGeometry(1.24, 0.18, 0.31), materials.frame, { position: [0, 0.91, -0.58], cast: false });
  bucket.add(root, new THREE.TorusGeometry(0.15, 0.022, 6, 14), materials.seat, { position: [-0.36, 1.02, -0.36], rotation: [0.38, 0, 0], cast: false });
  bucket.add(root, new THREE.BoxGeometry(0.58, 0.12, 0.08), materials.dark, { position: [0.28, 1.02, -0.5], rotation: [0.16, 0, 0], cast: false });

  // Tubular exoskeleton and rear braces.
  for (const side of [-1, 1]) {
    addTube(bucket, root, [side * 0.66, 0.62, -1.75], [side * 0.66, 0.96, -0.62], 0.044, materials.frame, 9);
    addTube(bucket, root, [side * 0.66, 0.96, -0.62], [side * 0.58, 1.62, -0.18], 0.045, materials.frame, 9);
    addTube(bucket, root, [side * 0.58, 1.62, -0.18], [side * 0.58, 1.62, 0.92], 0.045, materials.frame, 9);
    addTube(bucket, root, [side * 0.58, 1.62, 0.92], [side * 0.66, 0.78, 1.85], 0.044, materials.frame, 9);
    addTube(bucket, root, [side * 0.66, 0.55, -0.62], [side * 0.66, 0.55, 1.05], 0.038, materials.frame, 8);
    addTube(bucket, root, [side * 0.66, 0.57, 1.82], [side * 0.58, 1.58, 1.16], 0.036, materials.frame, 8);
  }
  addTube(bucket, root, [-0.58, 1.62, -0.18], [0.58, 1.62, -0.18], 0.044, materials.frame, 9);
  addTube(bucket, root, [-0.58, 1.62, 0.92], [0.58, 1.62, 0.92], 0.044, materials.frame, 9);
  addTube(bucket, root, [-0.74, 0.54, -2.02], [0.74, 0.54, -2.02], 0.055, materials.frame, 9);
  addTube(bucket, root, [-0.74, 0.54, -2.02], [-0.58, 0.84, -1.85], 0.04, materials.frame, 8);
  addTube(bucket, root, [0.74, 0.54, -2.02], [0.58, 0.84, -1.85], 0.04, materials.frame, 8);
  addTube(bucket, root, [-0.58, 0.84, -1.85], [0.58, 0.84, -1.85], 0.04, materials.frame, 8);

  // Real wheel arch rings and rock sliders.
  for (const side of [-1, 1]) {
    for (const z of [-1.38, 1.36]) {
      const arch = new THREE.TorusGeometry(0.49, 0.062, 7, 18, Math.PI);
      bucket.add(root, arch, materials.frame, { position: [side * 0.76, 0.48, z], rotation: [0, Math.PI / 2, 0] });
    }
    bucket.add(root, new THREE.BoxGeometry(0.16, 0.08, 1.5), materials.frame, { position: [side * 0.8, 0.38, 0.02] });
    bucket.add(root, new THREE.BoxGeometry(0.08, 0.1, 1.22), materials.chrome, { position: [side * 0.82, 0.42, 0.02] });
  }

  // Windscreen, side mesh panels and frame.
  bucket.add(root, new THREE.BoxGeometry(1.08, 0.42, 0.025), materials.glass, { position: [0, 1.3, -0.61], rotation: [-0.42, 0, 0], cast: false, receive: false });
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.BoxGeometry(0.025, 0.37, 0.92), materials.glass, { position: [side * 0.68, 1.3, 0.12], cast: false, receive: false });
  }

  // Exposed V6 bay, cooling shroud and twin exhausts.
  bucket.add(root, new THREE.BoxGeometry(0.68, 0.44, 0.64), materials.chrome, { position: [0, 0.97, 1.35] });
  bucket.add(root, new THREE.BoxGeometry(0.52, 0.09, 0.55), materials.dark, { position: [0, 1.22, 1.35] });
  for (let i = 0; i < 5; i++) {
    bucket.add(root, new THREE.BoxGeometry(0.03, 0.18, 0.48), materials.frame, { position: [-0.2 + i * 0.1, 0.98, 1.36] });
  }
  addTube(bucket, root, [-0.26, 0.98, 1.52], [-0.3, 1.42, 1.98], 0.042, materials.chrome, 9);
  addTube(bucket, root, [0.26, 0.98, 1.52], [0.3, 1.42, 1.98], 0.042, materials.chrome, 9);

  // Rear cargo rack, jerry can and utility box.
  for (const side of [-1, 1]) {
    addTube(bucket, root, [side * 0.58, 1.03, 1.15], [side * 0.58, 1.03, 1.95], 0.025, materials.frame, 6);
  }
  bucket.add(root, new THREE.BoxGeometry(0.42, 0.38, 0.23), materials.armor, { position: [0.35, 1.16, 1.66] });
  bucket.add(root, new THREE.BoxGeometry(0.4, 0.3, 0.36), materials.frame, { position: [-0.35, 1.12, 1.64] });
  addTube(bucket, root, [0.26, 1.36, 1.66], [0.43, 1.36, 1.66], 0.017, materials.chrome, 6);

  // LED bar, headlights and brake lights.
  bucket.add(root, new THREE.BoxGeometry(0.9, 0.08, 0.1), materials.frame, { position: [0, 1.69, -0.19], cast: false });
  for (const x of [-0.31, -0.105, 0.105, 0.31]) {
    bucket.add(root, new THREE.BoxGeometry(0.14, 0.055, 0.035), materials.headlight, { position: [x, 1.69, -0.25], cast: false, receive: false });
  }
  for (const side of [-1, 1]) {
    bucket.add(root, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 12), materials.headlight, { position: [side * 0.48, 0.76, -1.91], rotation: [Math.PI / 2, 0, 0], cast: false, receive: false });
    bucket.add(root, new THREE.BoxGeometry(0.22, 0.1, 0.05), materials.brake, { position: [side * 0.48, 0.72, 1.94], cast: false, receive: false });
  }

  // Panel-gap strips on nose and rear deck.
  const gapZ = [-1.72, -0.95, 1.15, 1.78];
  for (let i = 0; i < Math.min(detail.gaps, gapZ.length); i++) {
    bucket.add(root, new THREE.BoxGeometry(1.18, 0.015, 0.024), materials.dark, { position: [0, 0.865, gapZ[i]], cast: false });
  }
}

/**
 * Build the Ultra body shell. The returned group is static except for the independently mounted
 * wheels, which VehiclePhysics adds to steer/spin groups to retain its existing suspension API.
 */
export function buildUltraVehicleBody({ variant = 'mrap', mats = null, highQuality = false, quality = 0 } = {}) {
  const root = new THREE.Group();
  root.name = variant === 'buggy' ? 'Ultra_Tactical_Buggy' : 'Ultra_Tactical_4x4';
  const detail = getDetail(highQuality, quality);
  const materials = createVehicleMaterials(mats, variant, detail.tier);
  const bucket = new GeometryBucket();

  if (variant === 'buggy') buildBuggy(bucket, root, materials, detail);
  else buildMRAP(bucket, root, materials, detail);
  addCommonVehicleDetails(bucket, root, materials, detail, variant === 'buggy');
  bucket.flush(root);
  addVehicleRivets(root, materials, detail, variant === 'buggy');

  // Spare tyre uses the same detailed wheel family but is fixed to the rear carrier.
  const spare = buildWheel(variant === 'buggy' ? 0.82 : 0.88, 0.27, detail, materials);
  spare.position.set(0, variant === 'buggy' ? 1.15 : 1.02, variant === 'buggy' ? 2.06 : 2.39);
  root.add(spare);

  root.userData.ultraVehicle = true;
  root.userData.detailTier = detail.tier;
  root.userData.detailName = detail.name;
  root.userData.brakeMaterial = materials.brake;
  root.userData.materials = materials;

  const reportKey = `vehicle:${detail.tier}`;
  if (!reportedTiers.has(reportKey)) {
    reportedTiers.add(reportKey);
    console.info(`[Atomic Ultra] Tactical vehicle model detail: ${detail.name} (quality ${detail.tier})`);
  }
  return root;
}
