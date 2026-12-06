import * as THREE from 'three';

/**
 * Connected road & river spline network for Ashfall Island (2400m x 2400m).
 * Shared by:
 *  - TerrainGen (smoothly grades road corridors & carves the river channel)
 *  - WorldBuilder (generates terrain-following road ribbons & 3D bridges)
 *  - HUD tactical map / minimap (draws exact matching roads, river, and bridges)
 */

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return { dist: Math.hypot(px - ax, pz - az), t: 0, cx: ax, cz: az };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  const cx = ax + t * dx, cz = az + t * dz;
  return { dist: Math.hypot(px - cx, pz - cz), t, cx, cz };
}

function samplePolyline(pts, x, z) {
  let bestDist = Infinity, bestT = 0, bestX = pts[0][0], bestZ = pts[0][1];
  let acc = 0, total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const r = distToSeg(x, z, a[0], a[1], b[0], b[1]);
    if (r.dist < bestDist) {
      bestDist = r.dist;
      bestT = total > 0 ? (acc + r.t * segLen) / total : 0;
      bestX = r.cx;
      bestZ = r.cz;
    }
    acc += segLen;
  }
  return { dist: bestDist, u: bestT, cx: bestX, cz: bestZ };
}

// Primary river winding from Northern Alpine Gorge through Eclipse Dam, past City East & Harbor to Crimson Bay
export const ISLAND_RIVER = Object.freeze([
  [120, -1020], [165, -780], [205, -560], [210, -450],
  [215, -310], [235, -110], [215, 20], [218, 125],
  [280, 195], [410, 210], [560, 175], [760, 140], [980, 110], [1240, 85],
]);

// Connected paved highways & secondary rural/mountain roads across the 2.4km island
export const ISLAND_ROADS = Object.freeze([
  // Central City Spine & Ring (preserves Ashfall City coordinates)
  { kind: 'highway', width: 14, pts: [[110, -480], [110, -240], [110, -88], [110, 0], [110, 105], [110, 240], [110, 480], [120, 760]] },
  { kind: 'highway', width: 14, pts: [[-580, -180], [-420, 40], [-140, 0], [110, 0], [220, 0], [420, -55], [560, -80], [820, 100]] },
  { kind: 'street', width: 10, pts: [[48, -140], [48, 95]] },
  { kind: 'street', width: 10, pts: [[178, -140], [178, 95]] },
  { kind: 'street', width: 10, pts: [[10, -88], [110, -88], [210, -88]] },
  { kind: 'street', width: 10, pts: [[10, 82], [110, 82], [210, 82]] },

  // Northstar Airport Access -> Sandstone Village -> Eastern Cliff Fortress
  { kind: 'highway', width: 12, pts: [[110, 240], [110, 320], [340, 320], [540, 420], [720, 260], [820, 100]] },

  // Northern Loop: City -> Eclipse Dam -> Snow Outpost -> Blackridge Peak -> Solar Array
  { kind: 'highway', width: 11, pts: [[110, -480], [210, -480], [560, -420], [480, -80]] },
  { kind: 'highway', width: 11, pts: [[110, -480], [-40, -760], [-320, -420], [-580, -180]] },
  { kind: 'highway', width: 11, pts: [[110, -240], [-110, -245], [-320, -420]] },

  // Western & Southern Perimeter: Solar Array -> Westport -> Redwood Lumber Mill -> Southern Resort
  { kind: 'highway', width: 11, pts: [[-580, -180], [-740, 220], [-380, 420], [-110, 620], [120, 760], [420, 640], [540, 420]] },

  // Secondary dirt trails through Redwood Forest & Blackridge foothills
  { kind: 'dirt', width: 8, pts: [[10, 82], [-160, 160], [-380, 420], [-610, 480]] },
  { kind: 'dirt', width: 8, pts: [[-420, 40], [-290, -160], [-320, -420]] },
  { kind: 'dirt', width: 8, pts: [[210, -480], [140, -720], [-40, -760]] },
]);

// Real 3D river bridges where roads cross the river
export const ISLAND_BRIDGES = Object.freeze([
  { x: 217, z: 0, rot: Math.PI / 2, len: 42, width: 14, deckY: 2.2, name: 'Ironport Overpass Bridge' },
  { x: 256, z: 162, rot: Math.atan2(60, 55), len: 40, width: 11, deckY: 2.4, name: 'Sandstone River Bridge' },
  { x: 233, z: -102, rot: Math.atan2(80, -52), len: 38, width: 11, deckY: 2.8, name: 'North Industrial Bridge' },
  { x: 210, z: -480, rot: Math.PI / 2, len: 52, width: 14, deckY: 12.2, name: 'Eclipse Dam Highway Span' },
  { x: 640, z: 158, rot: 0.25, len: 48, width: 12, deckY: 2.8, name: 'Crimson Delta Bridge' },
]);

export function queryRiver(x, z) {
  const s = samplePolyline(ISLAND_RIVER, x, z);
  const width = 12 + s.u * 18;
  return { dist: s.dist, width, u: s.u, cx: s.cx, cz: s.cz };
}

export function queryRoad(x, z) {
  let best = null;
  for (let i = 0; i < ISLAND_ROADS.length; i++) {
    const rd = ISLAND_ROADS[i];
    const s = samplePolyline(rd.pts, x, z);
    const half = rd.width * 0.5;
    if (!best || s.dist - half < best.edgeDist) {
      best = {
        index: i,
        kind: rd.kind,
        width: rd.width,
        dist: s.dist,
        edgeDist: s.dist - half,
        cx: s.cx,
        cz: s.cz,
      };
    }
  }
  return best;
}

/**
 * Generates terrain-following ribbon geometries for paved highways/streets and dirt trails.
 * Bridges span over the river channel smoothly at bridge deck elevation.
 */
export function buildRoadGeometries(sampleHeightFn) {
  const pavedGeos = [];
  const dirtGeos = [];
  const stripeGeos = [];

  for (const rd of ISLAND_ROADS) {
    const isDirt = rd.kind === 'dirt';
    const hw = rd.width * 0.5;

    for (let sIdx = 0; sIdx < rd.pts.length - 1; sIdx++) {
      const a = rd.pts[sIdx], b = rd.pts[sIdx + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(4, Math.ceil(segLen / 10));
      const dx = (b[0] - a[0]) / segLen, dz = (b[1] - a[1]) / segLen;
      const nx = -dz, nz = dx;

      const pos = [], nrm = [], uv = [], idx = [];
      const sPos = [], sNrm = [], sUv = [], sIdxArr = [];
      let distAcc = 0;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = a[0] + (b[0] - a[0]) * t;
        const cz = a[1] + (b[1] - a[1]) * t;

        let y = sampleHeightFn(cx, cz);
        const riv = queryRiver(cx, cz);
        if (riv.dist < riv.width + 8) {
          y = Math.max(y, 2.2);
        }
        const yOff = y + (isDirt ? 0.04 : 0.06);

        const lx = cx - nx * hw, lz = cz - nz * hw;
        const rx = cx + nx * hw, rz = cz + nz * hw;
        const ly = Math.max(sampleHeightFn(lx, lz), yOff - 0.15) + 0.04;
        const ry = Math.max(sampleHeightFn(rx, rz), yOff - 0.15) + 0.04;

        pos.push(lx, Math.max(ly, yOff), lz, rx, Math.max(ry, yOff), rz);
        nrm.push(0, 1, 0, 0, 1, 0);
        uv.push(0, distAcc / 8, rd.width / 8, distAcc / 8);

        if (!isDirt && rd.kind === 'highway') {
          const sw = 0.22;
          sPos.push(cx - nx * sw, yOff + 0.025, cz - nz * sw, cx + nx * sw, yOff + 0.025, cz + nz * sw);
          sNrm.push(0, 1, 0, 0, 1, 0);
          sUv.push(0, distAcc / 6, 1, distAcc / 6);
        }

        if (i < steps) {
          const v = i * 2;
          idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
          if (!isDirt && rd.kind === 'highway') {
            sIdxArr.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
          }
        }
        distAcc += segLen / steps;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      (isDirt ? dirtGeos : pavedGeos).push(geo);

      if (sPos.length > 0) {
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
        sg.setAttribute('normal', new THREE.Float32BufferAttribute(sNrm, 3));
        sg.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
        sg.setIndex(sIdxArr);
        stripeGeos.push(sg);
      }
    }
  }

  return { pavedGeos, dirtGeos, stripeGeos };
}
