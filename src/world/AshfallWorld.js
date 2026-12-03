import * as THREE from 'three';
import { TerrainGenerator, TerrainStreamer, createTerrainMaterial, ASHFALL_WORLD } from './TerrainGen.js';
import { buildRoadGeometries, ISLAND_BRIDGES } from './RoadNetwork.js';
import { VegetationSystem } from './Vegetation.js';
import { WaterSystem } from './WaterSystem.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * Connected 1280m x 1280m Battle Royale World Builder for Ashfall Island.
 * Integrates procedural terrain heightfields, chunked LOD streaming, connected
 * road splines, 3D river bridges, all 7 geographical regions, and instanced forests.
 */
export class AshfallWorld {
  constructor(level) {
    this.level = level;
    this.game = level.game;
    this.bounds = ASHFALL_WORLD;
    this.terrain = new TerrainGenerator(20240611, ASHFALL_WORLD);
    this.streamer = null;
    this.vegetation = null;
    this._tacticalCanvas = null;
  }

  sampleHeight(x, z) {
    return this.terrain.sampleHeight(x, z);
  }

  sampleGround(x, z) {
    return this.terrain.sampleGround(x, z);
  }

  getFlightPath() {
    return [
      V(-360, 215, -420),
      V(-120, 215, -210),
      V(110, 215, -10),
      V(310, 215, 175),
      V(520, 215, 390),
    ];
  }

  getTacticalMapCanvas() {
    if (!this._tacticalCanvas && typeof document !== 'undefined') {
      this._tacticalCanvas = document.createElement('canvas');
      this._tacticalCanvas.width = 512;
      this._tacticalCanvas.height = 512;
      this.terrain.renderTacticalMapBase(this._tacticalCanvas);
    }
    return this._tacticalCanvas;
  }

  build() {
    const lvl = this.level;
    const mats = lvl.mats;
    mats.mats.ashfallFacade = mats.get('facadeA');
    mats.mats.ashfallFacadeAlt = mats.get('facadeB');
    mats.mats.ashfallBrick = mats.get('brick');
    mats.mats.ashfallGlass = mats.get('glass');
    mats.mats.ashfallSteel = mats.get('metalDark');
    mats.mats.ashfallRoof = mats.get('concreteDark');
    mats.mats.ashfallPlaster = mats.get('plaster');
    mats.mats.ashfallWood = mats.get('woodDark');

    // 1. Rapier Heightfield Terrain Collider (160x160 = 8m grid across 1280m island; fast broadphase)
    const hf = this.terrain.exportHeightfield(160, 160);
    this.game.physics.addHeightfield(hf.nrows, hf.ncols, hf.heights, hf.scale, hf.center, { surface: 'dirt' });

    // 2. Chunked LOD Terrain Streamer
    const terrainMat = createTerrainMaterial(mats.assets, mats);
    mats.mats.ashfallTerrain = terrainMat;
    this.streamer = new TerrainStreamer(this.terrain, terrainMat, lvl.mapGroups.ashfall, 8);
    this.streamer.prewarmCoarse();

    // 3. Connected Terrain-Following Road Network & Centerlines
    const { pavedGeos, dirtGeos, stripeGeos } = buildRoadGeometries((x, z) => this.sampleHeight(x, z));
    for (const g of pavedGeos) lvl.mesh('asphalt', g, { cast: false, worldUV: 8 });
    for (const g of dirtGeos) lvl.mesh('ashfallRubble', g, { cast: false, worldUV: 6 });
    for (const g of stripeGeos) lvl.mesh('paint', g, { cast: false });

    // 4. Real 3D River Bridges (piers, trusses, decks, guardrails, collision)
    this._buildBridges();

    // 5. Region A — Central City (Ashfall Civic Center, Hospital, Transit, Market, Parks)
    this._buildCentralCity();

    // 6. Region B — Industrial District & Ironport Harbor
    this._buildIndustrialPort();

    // 7. Region D — Blackridge Mountain Observatory & Sentinel Base + Eclipse Dam
    this._buildMountainAndDam();

    // 8. Region E — Coastal Docks, Lighthouse & Harbor Vessels
    this._buildCoastalFeatures();

    // 9. Region F — Sandstone Rural Village & Farms
    this._buildRuralVillage();

    // 10. Region G — Northstar International Airport (360m Runway, Hangars, Control Tower, Terminal)
    this._buildAirport();

    // 11. Region C — Instanced Multi-Species Forest, Boulders & Wind Foliage
    this.vegetation = new VegetationSystem(this.terrain, this.game.physics, mats, lvl.mapGroups.ashfall);

    // 12. Animated Water Shader (Ocean, River, Shoreline Foam & Dam Reservoir)
    this.water = new WaterSystem(this.terrain, lvl.mapGroups.ashfall);

    // 13. Spawns across all regions
    this._buildSpawns();
  }

  _buildBridges() {
    const lvl = this.level;
    for (const br of ISLAND_BRIDGES) {
      const { x, z, rot, len, width, deckY } = br;
      // Deck slab + asphalt surface
      lvl.box('concreteDark', x, deckY - 0.35, z, width, 0.7, len, { rot, uv: 4, surface: 'concrete', nav: false });
      lvl.box('asphalt', x, deckY + 0.04, z, width - 1.2, 0.08, len, { rot, uv: 6, collide: false, map: false, nav: false });
      // Guardrails
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      for (const s of [-1, 1]) {
        const rx = x + cosR * (s * (width * 0.5 - 0.35));
        const rz = z - sinR * (s * (width * 0.5 - 0.35));
        lvl.box('ashfallSteel', rx, deckY + 0.55, rz, 0.35, 1.0, len, { rot, uv: 2, surface: 'metal', map: false, nav: false });
      }
      // Support piers down into riverbed
      for (const dOff of [-len * 0.3, len * 0.3]) {
        const px = x + sinR * dOff;
        const pz = z + cosR * dOff;
        for (const s of [-1, 1]) {
          const sx = px + cosR * (s * (width * 0.35));
          const sz = pz - sinR * (s * (width * 0.35));
          lvl.box('concreteDark', sx, deckY - 2.6, sz, 1.6, 5.2, 1.6, { rot, uv: 2, map: false, nav: false });
        }
      }
    }
  }

  _buildUrbanBuilding(x, z, w, d, h, facade = 'ashfallFacade', style = 'office') {
    const lvl = this.level;
    const baseY = this.sampleHeight(x, z);
    // Main tower / structure body embedded slightly (-0.4m) so sloped edges never float
    lvl.box(facade, x, baseY + h / 2 - 0.2, z, w, h + 0.4, d, { uv: 4, surface: 'concrete' });
    // Parapet roof + mechanical penthouse/HVAC detail (avoids flat repeated boxes)
    lvl.box('ashfallRoof', x, baseY + h + 0.22, z, w + 0.55, 0.44, d + 0.55, { uv: 2 });
    if (h >= 12) {
      lvl.box('ashfallSteel', x - w * 0.18, baseY + h + 1.05, z - d * 0.15, Math.min(4.2, w * 0.28), 1.3, Math.min(4.2, d * 0.28), { uv: 2, map: false, nav: false });
      if (style === 'tower') {
        // Stepped upper crown + comms mast
        lvl.box(facade, x, baseY + h + 2.4, z, w * 0.62, 4.0, d * 0.62, { uv: 3, map: false, nav: false });
        lvl.box('ashfallSteel', x + w * 0.15, baseY + h + 6.5, z, 0.25, 4.5, 0.25, { collide: false, map: false, nav: false });
      }
    }
    // Window rows
    const floors = Math.max(2, Math.floor(h / 3.6));
    const paneH = 1.2, gap = 3.0;
    for (let floor = 0; floor < floors; floor++) {
      const y = baseY + 1.4 + floor * Math.max(2.9, (h - 1.4) / floors);
      if (y + paneH > baseY + h - 0.35) continue;
      for (let xx = -w / 2 + 2.1; xx < w / 2 - 1.1; xx += gap) {
        lvl.box('ashfallGlass', x + xx, y, z - d / 2 - 0.02, 1.3, paneH, 0.06, { collide: false, nav: false, map: false });
        lvl.box('ashfallGlass', x + xx, y, z + d / 2 + 0.02, 1.3, paneH, 0.06, { collide: false, nav: false, map: false });
      }
    }
  }

  _buildCentralCity() {
    const lvl = this.level;
    // Urban pavement plazas & sidewalks (preserving legacy Ashfall city coordinate landmarks)
    for (const [x, z, w, d] of [
      [110, -88, 110, 64], [48, -86, 56, 60], [181, -82, 54, 58],
      [110, -18, 66, 48], [190, -14, 56, 56], [55, 8, 52, 50],
      [54, 78, 52, 50], [189, 81, 56, 52],
    ]) {
      lvl.box('paving', x, 0.02, z, w, 0.04, d, { uv: 4, collide: false, map: false, nav: false });
    }

    const block = (cx, cz, layout, facade = 'ashfallFacade') => {
      for (const [dx, dz, w, d, h, f, st] of layout) {
        this._buildUrbanBuilding(cx + dx, cz + dz, w, d, h, f || facade, st || (h > 22 ? 'tower' : 'office'));
      }
    };

    // Civic Center, Transit Exchange, Hospital, East Market, Freight Terminal, Old Town, Substation, Riverfront, West Residences
    block(110, -88, [[-21, -5, 18, 22, 27], [19, -5, 20, 21, 34], [-19, 23, 21, 17, 18, 'ashfallBrick'], [20, 23, 17, 18, 23]], 'ashfallFacade');
    block(110, -18, [[-24, 0, 22, 34, 14], [20, 0, 24, 33, 12], [0, -18, 22, 13, 8, 'ashfallBrick']], 'ashfallSteel');
    block(48, -86, [[-17, -4, 25, 30, 18], [15, -5, 20, 26, 14, 'ashfallFacadeAlt'], [-1, 24, 27, 16, 9]], 'ashfallFacade');
    block(181, -82, [[-19, -6, 21, 20, 12, 'ashfallBrick'], [7, -6, 23, 20, 11], [-7, 19, 35, 13, 8, 'ashfallSteel']], 'ashfallBrick');
    block(190, -14, [[-19, 0, 25, 29, 16, 'ashfallSteel'], [13, 0, 23, 30, 13, 'ashfallBrick'], [-1, -22, 15, 15, 21]], 'ashfallSteel');
    block(55, 8, [[-18, -2, 17, 18, 10, 'ashfallBrick'], [7, -3, 18, 19, 12], [-5, 22, 31, 15, 8, 'ashfallBrick']], 'ashfallBrick');
    block(54, 78, [[-14, -5, 22, 26, 10, 'ashfallSteel'], [16, -7, 15, 16, 14], [1, 21, 28, 16, 8]], 'ashfallSteel');
    block(189, 81, [[-15, -7, 25, 19, 11, 'ashfallBrick'], [16, -6, 22, 21, 9, 'ashfallFacadeAlt'], [1, 19, 35, 16, 13]], 'ashfallFacade');
    block(25, 75, [[-15, -6, 18, 18, 8, 'ashfallBrick'], [11, -7, 20, 19, 10], [-2, 18, 27, 14, 7]], 'ashfallBrick');

    // Outer urban residential & commercial blocks
    block(27, -128, [[-11, -4, 18, 20, 9, 'ashfallBrick'], [14, -5, 19, 19, 11], [0, 21, 30, 14, 8, 'ashfallBrick']], 'ashfallBrick');
    block(75, -132, [[-12, -3, 20, 20, 13], [15, -5, 22, 20, 10, 'ashfallBrick'], [0, 21, 32, 15, 9]], 'ashfallFacade');
    block(144, -132, [[-16, -2, 23, 20, 16], [13, -4, 19, 21, 12, 'ashfallBrick'], [0, 22, 34, 14, 9]], 'ashfallFacadeAlt');
    block(78, 44, [[-15, -4, 23, 20, 12, 'ashfallBrick'], [13, -6, 20, 20, 14], [0, 20, 34, 15, 9]], 'ashfallFacadeAlt');
    block(148, 47, [[-14, -5, 22, 21, 13], [14, -5, 22, 19, 11, 'ashfallBrick'], [0, 21, 36, 15, 10]], 'ashfallFacade');

    // Central Park & Public Plaza (x: 110, z: 38)
    lvl.box('dropGround', 110, 0.05, 38, 36, 0.1, 24, { uv: 4, collide: false, map: false, nav: false });
    lvl.box('concreteDark', 110, 0.45, 38, 8, 0.9, 8, { uv: 2, surface: 'concrete' });

    // Overpass at z=78 (matches legacy Riverfront/Overpass QA view)
    lvl.box('ashfallSteel', 110, 5.7, 78, 102, 0.8, 10, { surface: 'metal' });
    for (const x of [65, 91, 129, 155]) lvl.box('ashfallFacade', x, 2.6, 78, 2.4, 5.2, 3.2);
    for (const x of [72, 148]) lvl.box('ashfallSteel', x, 6.35, 78, 15, 0.35, 0.45, { collide: false, map: false, nav: false });

    // Street cover barriers
    for (const [x, z, rot] of [[79, -48, 0.2], [142, -48, -0.1], [82, 13, 0], [145, 12, 0.1], [91, 103, 0], [159, 101, 0.2], [33, -37, -0.2]]) {
      lvl.box('concreteDark', x, 0.58, z, 6.5, 1.16, 0.8, { rot, surface: 'concrete' });
    }
  }

  _buildIndustrialPort() {
    const lvl = this.level;
    const baseY = 0.65;
    // Industrial warehouse slabs & factory halls
    lvl.box('concreteDark', 330, baseY - 0.15, -75, 150, 0.4, 180, { uv: 8, nav: false, map: false, surface: 'concrete' });

    const factory = (x, z, w, d, h) => {
      lvl.box('ashfallSteel', x, baseY + h / 2, z, w, h, d, { uv: 3, surface: 'metal' });
      lvl.box('corrugated', x, baseY + h + 0.5, z, w + 0.8, 1.0, d + 0.8, { uv: 3, surface: 'metal', map: false });
      lvl.cyl('ashfallSteel', V(x + w * 0.3, baseY + h, z - d * 0.2), V(x + w * 0.3, baseY + h + 9, z - d * 0.2), 0.9, 10, { nav: false });
    };
    factory(295, -95, 34, 42, 10);
    factory(355, -105, 38, 36, 12);
    factory(310, -28, 30, 28, 9);

    // Cylindrical refinery storage tanks
    for (const [tx, tz] of [[280, -145], [300, -145], [320, -145], [340, -145]]) {
      lvl.cyl('rustSheet', V(tx, baseY, tz), V(tx, baseY + 8.5, tz), 6.5, 16, { nav: false });
    }

    // Ironport Harbor Quays & Gantry Cranes
    for (const z of [-68, -36, -4, 28]) {
      lvl.box('concreteDark', 395, 0.45, z, 34, 1.6, 12, { uv: 4, nav: false, surface: 'concrete' });
    }
    for (const [cx, cz, col] of [[372, -55, 'dropOlive'], [372, -51, 'dropRust'], [392, -52, 'dropOlive'], [382, -20, 'dropRust'], [398, -18, 'dropOlive']]) {
      lvl.box(col, cx, baseY + 1.4, cz, 12, 2.8, 2.8, { uv: 1.6, surface: 'metal', nav: false });
    }
    // Harbor Gantry Crane
    for (const x of [380, 408]) for (const z of [-58, -18]) lvl.box('ashfallSteel', x, baseY + 9, z, 1.2, 18, 1.2, { nav: false, map: false });
    lvl.beam('ashfallSteel', V(380, baseY + 18, -58), V(408, baseY + 18, -58), 1.4, 1.4);
    lvl.beam('ashfallSteel', V(380, baseY + 18, -18), V(408, baseY + 18, -18), 1.4, 1.4);
  }

  _buildMountainAndDam() {
    const lvl = this.level;
    // Blackridge Mountain Summit Radar Observatory at (-145, -245), terrain y = 48m
    const my = this.sampleHeight(-145, -245);
    lvl.box('concreteDark', -145, my - 0.1, -245, 34, 0.6, 30, { uv: 4, nav: false, surface: 'concrete' });
    lvl.box('ashfallFacade', -145, my + 2.6, -245, 16, 5.2, 14, { uv: 3, surface: 'concrete' });
    lvl.box('ashfallGlass', -145, my + 3.2, -237.9, 10, 2.0, 0.12, { collide: false, map: false, nav: false });
    lvl.cyl('ashfallSteel', V(-130, my, -252), V(-130, my + 16, -252), 0.45, 8, { nav: false });
    lvl.box('ashfallSteel', -130, my + 17, -252, 6, 6, 0.6, { rot: 0.4, map: false, nav: false });

    // Sentinel Forward Operating Base at (52, -190)
    const sy = this.sampleHeight(52, -190);
    lvl.box('concreteDark', 52, sy - 0.1, -190, 56, 0.5, 34, { uv: 4, nav: false });
    lvl.box('ashfallFacade', 38, sy + 2.6, -190, 20, 5.2, 14, { uv: 2, surface: 'concrete' });
    lvl.box('dropOlive', 66, sy + 2.2, -190, 16, 4.4, 14, { uv: 2, surface: 'metal' });

    // Eclipse Dam spanning the northern river canyon at (172, -275)
    lvl.box('concreteDark', 175, 4.5, -275, 76, 13, 12, { rot: 0.42, uv: 6, surface: 'concrete', nav: false });
    lvl.box('asphalt', 175, 11.1, -275, 76, 0.3, 9, { rot: 0.42, uv: 6, collide: false, map: false, nav: false });
  }

  _buildCoastalFeatures() {
    const lvl = this.level;
    // Eastern Crimson Coast Lighthouse at (510, 42)
    const ly = Math.max(0.2, this.sampleHeight(510, 42));
    lvl.cyl('ashfallFacade', V(510, ly - 1, 42), V(510, ly + 17, 42), 2.4, 14, { nav: false });
    lvl.box('dropRust', 510, ly + 18, 42, 5.6, 1.4, 5.6, { nav: false, map: false });
    lvl.box('ashfallGlass', 510, ly + 19.3, 42, 4.6, 1.4, 4.6, { collide: false, nav: false, map: false });

    // Wooden Coastal Harbor Piers at Ironport & Southern Beach
    for (const [px, pz, rot] of [[430, -35, 0], [430, 8, 0], [120, 445, Math.PI / 2]]) {
      lvl.box('ashfallWood', px, 0.45, pz, 28, 0.45, 5.5, { rot, uv: 2, surface: 'wood', nav: false });
    }

    // Redwood Valley Ranger Cabins
    for (const [cx, cz, rot] of [[-185, 210, 0.25], [-260, 285, -0.35], [-120, 165, 0.1]]) {
      const cy = this.sampleHeight(cx, cz);
      lvl.box('ashfallWood', cx, cy + 2.0, cz, 11, 4.2, 9, { rot, uv: 2, surface: 'wood' });
      lvl.box('ashfallRoof', cx, cy + 4.3, cz, 12.2, 0.45, 10.2, { rot, uv: 2, collide: false, map: false });
    }
  }

  _buildRuralVillage() {
    const lvl = this.level;
    // Sandstone Village houses, barns & silos across rolling SE pastures
    const homes = [
      [310, 215, 12, 10, 4.2, 0.1], [340, 222, 14, 11, 4.5, -0.18],
      [365, 252, 13, 11, 4.2, 0.22], [325, 285, 15, 12, 4.8, -0.1],
      [375, 315, 16, 14, 6.2, 0.15], [342, 345, 12, 10, 4.0, -0.25],
    ];
    for (const [hx, hz, w, d, h, rot] of homes) {
      const hy = this.sampleHeight(hx, hz);
      lvl.box('ashfallPlaster', hx, hy + h / 2 - 0.2, hz, w, h + 0.4, d, { rot, uv: 3, surface: 'concrete' });
      lvl.box('ashfallBrick', hx, hy + h + 0.25, hz, w + 0.8, 0.5, d + 0.8, { rot, uv: 2, collide: false, map: false });
    }
    // Farm silos
    for (const [sx, sz] of [[392, 305], [398, 315]]) {
      const sy = this.sampleHeight(sx, sz);
      lvl.cyl('ashfallSteel', V(sx, sy - 0.5, sz), V(sx, sy + 11, sz), 2.4, 12, { nav: false });
    }
  }

  _buildAirport() {
    const lvl = this.level;
    const ay = 0.85; // Flat airport plateau elevation
    // 360m x 28m Paved Main Runway (x: -60..300, z: 257)
    lvl.box('asphalt', 120, ay + 0.03, 257, 360, 0.08, 28, { uv: 10, nav: false, map: false, surface: 'concrete' });
    // Centerline & threshold stripes
    for (let x = -45; x <= 285; x += 16) {
      lvl.box('paint', x, ay + 0.08, 257, 8, 0.02, 0.55, { collide: false, nav: false, map: false });
    }
    for (const tx of [-52, 292]) {
      for (let dz = -10; dz <= 10; dz += 3.2) {
        lvl.box('paint', tx, ay + 0.08, 257 + dz, 6, 0.02, 1.1, { collide: false, nav: false, map: false });
      }
    }
    // Apron & Taxiway connecting hangars to runway
    lvl.box('concreteDark', 110, ay + 0.02, 286, 210, 0.06, 32, { uv: 8, nav: false, map: false, surface: 'concrete' });

    // 3 Open-Bay Steel Hangars along apron
    for (const hx of [48, 108, 168]) {
      const hz = 294;
      lvl.box('ashfallSteel', hx, ay + 4.2, hz + 11, 28, 8.4, 0.7, { uv: 3, surface: 'metal', nav: false });
      lvl.box('ashfallSteel', hx - 14, ay + 4.2, hz, 0.7, 8.4, 22, { uv: 3, surface: 'metal', nav: false });
      lvl.box('ashfallSteel', hx + 14, ay + 4.2, hz, 0.7, 8.4, 22, { uv: 3, surface: 'metal', nav: false });
      lvl.box('corrugated', hx, ay + 8.6, hz, 29, 0.65, 23, { uv: 3, surface: 'metal', map: false, nav: false });
    }

    // Air Traffic Control Tower & Passenger Terminal
    lvl.box('ashfallFacade', 224, ay + 3.5, 292, 34, 7.0, 18, { uv: 4, surface: 'concrete' });
    lvl.box('concreteDark', 252, ay + 11, 292, 6, 22, 6, { uv: 3, surface: 'concrete' });
    lvl.box('ashfallGlass', 252, ay + 23.2, 292, 7.8, 2.2, 7.8, { collide: false, nav: false, map: false });
    lvl.box('ashfallRoof', 252, ay + 24.6, 292, 8.4, 0.6, 8.4, { collide: false, nav: false, map: false });
  }

  _buildSpawns() {
    const team = this.level.spawns.ashfall;
    const face = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
    for (let i = 0; i < 4; i++) {
      const nx = 80 + i * 20, nz = -128;
      const sx = 80 + i * 20, sz = 128;
      const north = V(nx, this.sampleHeight(nx, nz), nz);
      const south = V(sx, this.sampleHeight(sx, sz), sz);
      team[0].push({ pos: north, yaw: face(north, V(110, 0, 0)) });
      team[1].push({ pos: south, yaw: face(south, V(110, 0, 0)) });
    }
    const pts = [
      [110, 0], [75, -50], [145, -50], [50, -42], [180, -42], [51, 18], [180, 20],
      [37, 74], [70, 93], [175, 65], [207, 96], [95, 116], [128, -130], [48, 132],
      // Expanded island regions
      [295, -55], [355, -75], [-145, -225], [-185, 195], [-240, 265],
      [325, 240], [360, 290], [95, 250], [160, 275], [52, -172], [440, 20],
    ];
    for (const [x, z] of pts) {
      const pos = V(x, this.sampleHeight(x, z), z);
      team.ffa.push({ pos, yaw: face(pos, V(110, 0, 0)) });
      this.level.patrolPoints.push(pos.clone());
    }
  }

  update(dt, camera, windVec, features) {
    if (this.streamer) {
      this.streamer.update(camera, features?.terrainLodScale ?? 1.0);
    }
    if (this.vegetation) {
      this.vegetation.setDensity(features?.foliageDensity ?? 1.0, (features?.shadow ?? 1024) >= 1024);
      this.vegetation.update(dt, windVec);
    }
    if (this.water) {
      const rain = this.game.ambience?.weather?.rainAmount ?? 0;
      const skySys = this.level.skySystem;
      this.water.update(
        dt,
        this.game.renderer.scene,
        skySys?.sunDir || this.level.sunDir,
        skySys?.sunColor || this.level.sun?.color,
        skySys?.skyColor || this.level.hemi?.color,
        windVec,
        rain,
        features?.waterQuality ?? 1,
      );
    }
  }
}
