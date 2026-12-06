import * as THREE from 'three';
import { TerrainGenerator, TerrainStreamer, createTerrainMaterial, ASHFALL_WORLD } from './TerrainGen.js';
import { buildRoadGeometries, ISLAND_BRIDGES } from './RoadNetwork.js';
import { VegetationSystem } from './Vegetation.js';
import { WaterSystem } from './WaterSystem.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * Connected 2400m x 2400m Battle Royale World Builder for Ashfall Island.
 * Integrates multi-biome CC0 Poly Haven PBR terrain splatting, 12x12 chunked LOD streaming,
 * connected road splines, 5 river bridges, 14 distinct geographical POIs, and instanced forests.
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
    this.lootSpots = []; // { x, y, z, tier: 'military'|'industrial'|'civilian'|'sniper', region }
  }

  sampleHeight(x, z) {
    return this.terrain.sampleHeight(x, z);
  }

  sampleGround(x, z) {
    return this.terrain.sampleGround(x, z);
  }

  getFlightPath() {
    return [
      V(-880, 250, -940),
      V(-410, 250, -470),
      V(110, 250, 0),
      V(590, 250, 460),
      V(1060, 250, 910),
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

  _addLootSpot(x, z, tier = 'civilian', region = 'ASHFALL', yOffset = 0) {
    const y = this.sampleHeight(x, z) + yOffset;
    this.lootSpots.push({ x, y, z, tier, region });
  }

  build() {
    const lvl = this.level;
    const mats = lvl.mats;
    mats.mats.ashfallFacade = mats.get('facadeA');
    mats.mats.ashfallFacadeAlt = mats.get('facadeB');
    mats.mats.ashfallBrick = mats.get('brick');
    mats.mats.ashfallGlass = mats.get('glass');
    mats.mats.ashfallSteel = mats.get('steelPlate') || mats.get('metalDark');
    mats.mats.ashfallRoof = mats.get('concreteDark');
    mats.mats.ashfallPlaster = mats.get('plaster');
    mats.mats.ashfallWood = mats.get('lumberWood') || mats.get('woodDark');
    mats.mats.ashfallClayRoof = mats.get('clayRoof') || mats.get('brick');
    mats.mats.ashfallSheet = mats.get('metalSheet') || mats.get('corrugated');
    mats.mats.ashfallCobble = mats.get('cobbleStone') || mats.get('paving');
    mats.mats.ashfallMilitary = mats.get('militaryOlive') || mats.get('dropOlive');
    mats.mats.ashfallHazard = mats.get('hazardYellow') || mats.get('solarTitanium');
    mats.mats.ashfallSolar = mats.get('solarPanel') || mats.get('glass');
    mats.mats.ashfallRock = mats.get('cliffRock') || mats.get('concreteDark');

    // 1. Rapier Heightfield Terrain Collider (200x200 = 12m grid across 2400m island)
    const hf = this.terrain.exportHeightfield(200, 200);
    this.game.physics.addHeightfield(hf.nrows, hf.ncols, hf.heights, hf.scale, hf.center, { surface: 'dirt' });

    // 2. Chunked 12x12 LOD Terrain Streamer with 6-biome Poly Haven PBR Splatting
    const terrainMat = createTerrainMaterial(mats.assets, mats);
    mats.mats.ashfallTerrain = terrainMat;
    this.streamer = new TerrainStreamer(this.terrain, terrainMat, lvl.mapGroups.ashfall, 12);
    this.streamer.prewarmCoarse();

    // 3. Connected Terrain-Following Road Network & Centerlines
    const { pavedGeos, dirtGeos, stripeGeos } = buildRoadGeometries((x, z) => this.sampleHeight(x, z));
    for (const g of pavedGeos) lvl.mesh('asphalt', g, { cast: false, worldUV: 8 });
    for (const g of dirtGeos) lvl.mesh('ashfallRubble', g, { cast: false, worldUV: 6 });
    for (const g of stripeGeos) lvl.mesh('paint', g, { cast: false });

    // 4. Real 3D River Bridges (5 bridges across the island)
    this._buildBridges();

    // 5. Central City (Civic Center, Hospital, Transit, Market, Parks)
    this._buildCentralCity();

    // 6. Ironport Harbor & Shipyard (Expanded)
    this._buildIndustrialPort();

    // 7. Blackridge Mountain Observatory & Eclipse Hydro Dam
    this._buildMountainAndDam();

    // 8. Coastal Features, Redwood Lumber Mill & Southern Resort
    this._buildCoastalAndForest();

    // 9. Sandstone Rural Village & Farms
    this._buildRuralVillage();

    // 10. Northstar International Airport (460m Runway, 4 Hangars, ATC Tower, Terminal)
    this._buildAirport();

    // 11. Sentinel Military Base (Watchtowers, Barracks, Helipad, Motorpool, Bunkers)
    this._buildMilitaryBase();

    // 12. Crimson Oil Refinery & Solar Research Station
    this._buildRefineryAndSolar();

    // 13. Outer Sector POIs (Westport Submarine Pen, Snow Relay Outpost, Eastern Cliff Fortress)
    this._buildOuterOutposts();

    // 14. Instanced Multi-Species Forest, Boulders & Canopy Occlusion
    this.vegetation = new VegetationSystem(this.terrain, this.game.physics, mats, lvl.mapGroups.ashfall);

    // 15. Animated Water Shader (Ocean, River, Shoreline Foam & Dam Reservoir)
    this.water = new WaterSystem(this.terrain, lvl.mapGroups.ashfall);

    // 16. Spawns & Patrol Network across all 14 regions
    this._buildSpawns();
  }

  _buildBridges() {
    const lvl = this.level;
    for (const br of ISLAND_BRIDGES) {
      const { x, z, rot, len, width, deckY } = br;
      lvl.box('ashfallCobble', x, deckY - 0.35, z, width, 0.7, len, { rot, uv: 4, surface: 'concrete', nav: false });
      lvl.box('asphalt', x, deckY + 0.04, z, width - 1.2, 0.08, len, { rot, uv: 6, collide: false, map: false, nav: false });
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      for (const s of [-1, 1]) {
        const rx = x + cosR * (s * (width * 0.5 - 0.35));
        const rz = z - sinR * (s * (width * 0.5 - 0.35));
        lvl.box('ashfallSteel', rx, deckY + 0.55, rz, 0.35, 1.0, len, { rot, uv: 2, surface: 'metal', map: false, nav: false });
      }
      for (const dOff of [-len * 0.3, len * 0.3]) {
        const px = x + sinR * dOff;
        const pz = z + cosR * dOff;
        for (const s of [-1, 1]) {
          const sx = px + cosR * (s * (width * 0.35));
          const sz = pz - sinR * (s * (width * 0.35));
          lvl.box('concreteDark', sx, deckY - 2.8, sz, 1.6, 5.6, 1.6, { rot, uv: 2, map: false, nav: false });
        }
      }
      this._addLootSpot(x, z, 'civilian', br.name, deckY + 0.15 - this.sampleHeight(x, z));
    }
  }

  _buildUrbanBuilding(x, z, w, d, h, facade = 'ashfallFacade', style = 'office') {
    const lvl = this.level;
    const baseY = this.sampleHeight(x, z);
    lvl.box(facade, x, baseY + h / 2 - 0.2, z, w, h + 0.4, d, { uv: 4, surface: 'concrete' });
    lvl.box('ashfallRoof', x, baseY + h + 0.22, z, w + 0.55, 0.44, d + 0.55, { uv: 2 });
    if (h >= 12) {
      lvl.box('ashfallSheet', x - w * 0.18, baseY + h + 1.05, z - d * 0.15, Math.min(4.2, w * 0.28), 1.3, Math.min(4.2, d * 0.28), { uv: 2, map: false, nav: false });
      if (style === 'tower') {
        lvl.box(facade, x, baseY + h + 2.4, z, w * 0.62, 4.0, d * 0.62, { uv: 3, map: false, nav: false });
        lvl.box('ashfallSteel', x + w * 0.15, baseY + h + 6.5, z, 0.25, 4.5, 0.25, { collide: false, map: false, nav: false });
      }
    }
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
    // Place ground-level doorway loot spots beside each building
    this._addLootSpot(x + w * 0.5 + 2.2, z, h > 20 ? 'industrial' : 'civilian', 'ASHFALL CITY');
    this._addLootSpot(x - w * 0.5 - 2.2, z + d * 0.3, 'civilian', 'ASHFALL CITY');
  }

  /** Open-door enterable warehouse/garage shelter with interior loot spots. */
  _buildEnterableCompound(x, z, w, d, h, wallMat = 'ashfallSheet', roofMat = 'ashfallRoof', rot = 0, tier = 'industrial', region = 'COMPOUND') {
    const lvl = this.level;
    const by = this.sampleHeight(x, z);
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const toW = (lx, lz) => [x + lx * cos - lz * sin, z + lx * sin + lz * cos];
    // Floor slab
    lvl.box('concreteDark', x, by + 0.08, z, w, 0.25, d, { rot, uv: 3, surface: 'concrete', map: false });
    // Back wall + left/right walls (front open for enterable fighting & looting!)
    const [bx, bz] = toW(0, -d * 0.5 + 0.3);
    lvl.box(wallMat, bx, by + h * 0.5, bz, w, h, 0.55, { rot, uv: 2 });
    const [lx, lz] = toW(-w * 0.5 + 0.3, 0);
    lvl.box(wallMat, lx, by + h * 0.5, lz, 0.55, h, d, { rot, uv: 2 });
    const [rx, rz] = toW(w * 0.5 - 0.3, 0);
    lvl.box(wallMat, rx, by + h * 0.5, rz, 0.55, h, d, { rot, uv: 2 });
    // Roof
    lvl.box(roofMat, x, by + h + 0.25, z, w + 0.8, 0.45, d + 0.8, { rot, uv: 2, map: false });
    // Interior loot spots
    const [ix1, iz1] = toW(-w * 0.22, -d * 0.12);
    const [ix2, iz2] = toW(w * 0.22, d * 0.12);
    this._addLootSpot(ix1, iz1, tier, region, 0.25);
    this._addLootSpot(ix2, iz2, tier, region, 0.25);
  }

  _buildCentralCity() {
    const lvl = this.level;
    for (const [x, z, w, d] of [
      [110, -88, 110, 64], [48, -86, 56, 60], [181, -82, 54, 58],
      [110, -18, 66, 48], [190, -14, 56, 56], [55, 8, 52, 50],
      [54, 78, 52, 50], [189, 81, 56, 52],
    ]) {
      lvl.box('ashfallCobble', x, 0.02, z, w, 0.04, d, { uv: 5, collide: false, map: false, nav: false });
    }

    const block = (cx, cz, layout, facade = 'ashfallFacade') => {
      for (const [dx, dz, w, d, h, f, st] of layout) {
        this._buildUrbanBuilding(cx + dx, cz + dz, w, d, h, f || facade, st || (h > 22 ? 'tower' : 'office'));
      }
    };

    block(110, -88, [[-21, -5, 18, 22, 27], [19, -5, 20, 21, 34], [-19, 23, 21, 17, 18, 'ashfallBrick'], [20, 23, 17, 18, 23]], 'ashfallFacade');
    block(110, -18, [[-24, 0, 22, 34, 14], [20, 0, 24, 33, 12], [0, -18, 22, 13, 8, 'ashfallBrick']], 'ashfallSteel');
    block(48, -86, [[-17, -4, 25, 30, 18], [15, -5, 20, 26, 14, 'ashfallFacadeAlt'], [-1, 24, 27, 16, 9]], 'ashfallFacade');
    block(181, -82, [[-19, -6, 21, 20, 12, 'ashfallBrick'], [7, -6, 23, 20, 11], [-7, 19, 35, 13, 8, 'ashfallSteel']], 'ashfallBrick');
    block(190, -14, [[-19, 0, 25, 29, 16, 'ashfallSteel'], [13, 0, 23, 30, 13, 'ashfallBrick'], [-1, -22, 15, 15, 21]], 'ashfallSteel');
    block(55, 8, [[-18, -2, 17, 18, 10, 'ashfallBrick'], [7, -3, 18, 19, 12], [-5, 22, 31, 15, 8, 'ashfallBrick']], 'ashfallBrick');
    block(54, 78, [[-14, -5, 22, 26, 10, 'ashfallSheet'], [16, -7, 15, 16, 14], [1, 21, 28, 16, 8]], 'ashfallSheet');
    block(189, 81, [[-15, -7, 25, 19, 11, 'ashfallBrick'], [16, -6, 22, 21, 9, 'ashfallFacadeAlt'], [1, 19, 35, 16, 13]], 'ashfallFacade');
    block(25, 75, [[-15, -6, 18, 18, 8, 'ashfallBrick'], [11, -7, 20, 19, 10], [-2, 18, 27, 14, 7]], 'ashfallBrick');

    block(27, -128, [[-11, -4, 18, 20, 9, 'ashfallBrick'], [14, -5, 19, 19, 11], [0, 21, 30, 14, 8, 'ashfallBrick']], 'ashfallBrick');
    block(75, -132, [[-12, -3, 20, 20, 13], [15, -5, 22, 20, 10, 'ashfallBrick'], [0, 21, 32, 15, 9]], 'ashfallFacade');
    block(144, -132, [[-16, -2, 23, 20, 16], [13, -4, 19, 21, 12, 'ashfallBrick'], [0, 22, 34, 14, 9]], 'ashfallFacadeAlt');
    block(78, 44, [[-15, -4, 23, 20, 12, 'ashfallBrick'], [13, -6, 20, 20, 14], [0, 20, 34, 15, 9]], 'ashfallFacadeAlt');
    block(148, 47, [[-14, -5, 22, 21, 13], [14, -5, 22, 19, 11, 'ashfallBrick'], [0, 21, 36, 15, 10]], 'ashfallFacade');

    // Central Park & Public Plaza
    lvl.box('ashfallCobble', 110, 0.05, 38, 36, 0.1, 24, { uv: 5, collide: false, map: false, nav: false });
    lvl.box('concreteDark', 110, 0.45, 38, 8, 0.9, 8, { uv: 2, surface: 'concrete' });
    this._addLootSpot(110, 38, 'industrial', 'ASHFALL CITY', 0.95);
    this._addLootSpot(104, 34, 'civilian', 'ASHFALL CITY');
    this._addLootSpot(116, 42, 'civilian', 'ASHFALL CITY');

    // Overpass at z=78
    lvl.box('ashfallSteel', 110, 5.7, 78, 102, 0.8, 10, { surface: 'metal' });
    for (const x of [65, 91, 129, 155]) lvl.box('ashfallFacade', x, 2.6, 78, 2.4, 5.2, 3.2);
    for (const x of [72, 148]) lvl.box('ashfallSteel', x, 6.35, 78, 15, 0.35, 0.45, { collide: false, map: false, nav: false });

    // Street cover barriers & enterable forward checkpoints
    for (const [x, z, rot] of [[79, -48, 0.2], [142, -48, -0.1], [82, 13, 0], [145, 12, 0.1], [91, 103, 0], [159, 101, 0.2], [33, -37, -0.2]]) {
      lvl.box('concreteDark', x, 0.58, z, 6.5, 1.16, 0.8, { rot, surface: 'concrete' });
    }
    this._buildEnterableCompound(110, 138, 18, 12, 4.8, 'ashfallSheet', 'ashfallSteel', 0, 'industrial', 'ASHFALL CITY');
  }

  _buildIndustrialPort() {
    const lvl = this.level;
    const baseY = 0.65;
    lvl.box('concreteDark', 475, baseY - 0.15, -75, 220, 0.4, 230, { uv: 10, nav: false, map: false, surface: 'concrete' });

    const factory = (x, z, w, d, h) => {
      this._buildEnterableCompound(x, z, w, d, h, 'ashfallSheet', 'corrugated', 0, 'industrial', 'IRONPORT HARBOR');
      lvl.cyl('ashfallSteel', V(x + w * 0.3, baseY + h, z - d * 0.2), V(x + w * 0.3, baseY + h + 9, z - d * 0.2), 0.9, 10, { nav: false });
    };
    factory(415, -105, 36, 40, 10);
    factory(485, -115, 38, 36, 12);
    factory(430, -28, 30, 28, 9);

    for (const [tx, tz] of [[395, -158], [418, -158], [441, -158], [464, -158]]) {
      lvl.cyl('rustSheet', V(tx, baseY, tz), V(tx, baseY + 9.5, tz), 6.5, 16, { nav: false });
    }

    // Ironport Harbor Quays & Multi-colored Containers
    for (const z of [-68, -36, -4, 28]) {
      lvl.box('ashfallCobble', 545, 0.45, z, 44, 1.6, 13, { uv: 4, nav: false, surface: 'concrete' });
    }
    for (const [cx, cz, col] of [
      [505, -55, 'containerRed'], [505, -51, 'containerBlue'], [526, -52, 'containerGreen'],
      [512, -20, 'containerTan'], [530, -18, 'containerRed'], [546, -50, 'containerWhite'],
      [520, 14, 'containerBlue'], [542, 16, 'containerTan'],
    ]) {
      lvl.box(col, cx, baseY + 1.4, cz, 12, 2.8, 2.8, { uv: 1.6, surface: 'metal', nav: false });
      this._addLootSpot(cx, cz + 3.2, 'industrial', 'IRONPORT HARBOR');
    }

    // Docked Cargo Freighter Ship at Ironport Pier
    lvl.box('steelPlate', 595, 1.8, -35, 24, 5.2, 86, { uv: 4, surface: 'metal', nav: false });
    lvl.box('containerRed', 595, 5.6, -52, 16, 5.0, 16, { uv: 2, surface: 'metal', nav: false });
    lvl.box('ashfallGlass', 595, 8.8, -46, 12, 1.8, 4, { collide: false, nav: false, map: false });
    this._addLootSpot(595, -15, 'military', 'IRONPORT HARBOR', 4.5);
    this._addLootSpot(595, -28, 'industrial', 'IRONPORT HARBOR', 4.5);

    // Harbor Gantry Cranes
    for (const x of [515, 550]) for (const z of [-60, -16]) lvl.box('ashfallHazard', x, baseY + 10, z, 1.2, 20, 1.2, { nav: false, map: false });
    lvl.beam('ashfallHazard', V(515, baseY + 20, -60), V(550, baseY + 20, -60), 1.4, 1.4);
    lvl.beam('ashfallHazard', V(515, baseY + 20, -16), V(550, baseY + 20, -16), 1.4, 1.4);
  }

  _buildMountainAndDam() {
    const lvl = this.level;
    // Blackridge Mountain Summit Radar Observatory at (-320, -420), terrain y = 66m
    const my = this.sampleHeight(-320, -420);
    lvl.box('concreteDark', -320, my - 0.1, -420, 44, 0.7, 38, { uv: 4, nav: false, surface: 'concrete' });
    this._buildEnterableCompound(-320, -420, 18, 16, 5.6, 'steelPlate', 'ashfallRoof', 0, 'sniper', 'BLACKRIDGE PEAKS');
    lvl.cyl('ashfallSteel', V(-302, my, -428), V(-302, my + 20, -428), 0.55, 8, { nav: false });
    lvl.box('ashfallSteel', -302, my + 21, -428, 7, 7, 0.6, { rot: 0.4, map: false, nav: false });
    this._addLootSpot(-334, -412, 'sniper', 'BLACKRIDGE PEAKS');

    // Eclipse Hydro Dam spanning the northern river canyon at (210, -480)
    lvl.box('ashfallCobble', 210, 5.2, -480, 108, 14, 14, { rot: 0.18, uv: 7, surface: 'concrete', nav: false });
    lvl.box('asphalt', 210, 12.3, -480, 108, 0.35, 10, { rot: 0.18, uv: 6, collide: false, map: false, nav: false });
    this._buildEnterableCompound(156, -472, 16, 12, 4.8, 'concreteWall', 'ashfallSteel', 0.18, 'military', 'ECLIPSE DAM');
    this._addLootSpot(210, -480, 'industrial', 'ECLIPSE DAM', 12.5 - this.sampleHeight(210, -480));
    this._addLootSpot(255, -472, 'military', 'ECLIPSE DAM');
  }

  _buildCoastalAndForest() {
    const lvl = this.level;
    // Redwood Valley Lumber Mill & Ranger Cabins (-380, 420)
    const ly = this.sampleHeight(-380, 420);
    lvl.box('ashfallWood', -380, ly - 0.1, 420, 46, 0.4, 36, { uv: 4, surface: 'wood', nav: false });
    this._buildEnterableCompound(-380, 420, 20, 16, 5.4, 'ashfallWood', 'ashfallSheet', 0.15, 'industrial', 'REDWOOD VALLEY');
    this._buildEnterableCompound(-415, 445, 13, 10, 4.2, 'ashfallWood', 'ashfallClayRoof', -0.25, 'civilian', 'REDWOOD VALLEY');
    this._buildEnterableCompound(-345, 392, 12, 10, 4.2, 'ashfallWood', 'ashfallClayRoof', 0.35, 'civilian', 'REDWOOD VALLEY');
    // Log stacks
    for (const [lx, lz] of [[-362, 434], [-398, 405], [-375, 446]]) {
      const y = this.sampleHeight(lx, lz);
      lvl.cyl('woodDark', V(lx - 4, y + 0.55, lz), V(lx + 4, y + 0.55, lz), 0.55, 8, { nav: false });
      lvl.cyl('woodDark', V(lx - 4, y + 0.55, lz + 1.2), V(lx + 4, y + 0.55, lz + 1.2), 0.55, 8, { nav: false });
    }

    // Southern Coastal Resort & Lighthouse (120, 760)
    const ry = this.sampleHeight(120, 760);
    lvl.box('ashfallCobble', 120, ry - 0.05, 760, 140, 0.35, 76, { uv: 6, surface: 'concrete', nav: false, map: false });
    for (const [vx, vz, rot] of [[65, 745, 0.05], [105, 745, -0.05], [145, 745, 0.08], [185, 745, -0.08]]) {
      this._buildEnterableCompound(vx, vz, 14, 12, 4.6, 'plasterWhite', 'ashfallClayRoof', rot, 'civilian', 'SOUTHERN RESORT');
    }
    // Boardwalk piers into southern sea
    for (const px of [85, 155]) {
      lvl.box('ashfallWood', px, 0.55, 818, 6.5, 0.45, 42, { uv: 3, surface: 'wood', nav: false });
      this._addLootSpot(px, 830, 'civilian', 'SOUTHERN RESORT', 0.85 - this.sampleHeight(px, 830));
    }
    // Southern Headland Lighthouse
    const lhy = Math.max(0.5, this.sampleHeight(235, 785));
    lvl.cyl('plasterWhite', V(235, lhy - 1, 785), V(235, lhy + 20, 785), 2.6, 14, { nav: false });
    lvl.box('dropRust', 235, lhy + 21, 785, 6.0, 1.4, 6.0, { nav: false, map: false });
    lvl.box('ashfallGlass', 235, lhy + 22.5, 785, 4.8, 1.5, 4.8, { collide: false, nav: false, map: false });
    this._addLootSpot(235, 779, 'sniper', 'SOUTHERN RESORT');
  }

  _buildRuralVillage() {
    const homes = [
      [510, 390, 13, 11, 4.4, 0.1], [545, 396, 15, 12, 4.6, -0.18],
      [575, 428, 14, 11, 4.4, 0.22], [525, 455, 16, 12, 4.8, -0.1],
      [580, 475, 17, 14, 6.0, 0.15], [540, 505, 13, 10, 4.2, -0.25],
    ];
    for (const [hx, hz, w, d, h, rot] of homes) {
      this._buildEnterableCompound(hx, hz, w, d, h, 'ashfallPlaster', 'ashfallClayRoof', rot, 'civilian', 'SANDSTONE VILLAGE');
    }
    const lvl = this.level;
    for (const [sx, sz] of [[602, 465], [610, 476]]) {
      const sy = this.sampleHeight(sx, sz);
      lvl.cyl('ashfallSteel', V(sx, sy - 0.5, sz), V(sx, sy + 12, sz), 2.5, 12, { nav: false });
    }
  }

  _buildAirport() {
    const lvl = this.level;
    const ay = 0.85;
    // 460m x 30m Paved Main Runway (x: -80..380, z: 318)
    lvl.box('asphalt', 150, ay + 0.03, 318, 460, 0.08, 30, { uv: 12, nav: false, map: false, surface: 'concrete' });
    for (let x = -65; x <= 365; x += 18) {
      lvl.box('paint', x, ay + 0.08, 318, 9, 0.02, 0.6, { collide: false, nav: false, map: false });
    }
    for (const tx of [-70, 370]) {
      for (let dz = -11; dz <= 11; dz += 3.2) {
        lvl.box('paint', tx, ay + 0.08, 318 + dz, 6, 0.02, 1.1, { collide: false, nav: false, map: false });
      }
    }
    // Apron & Taxiway
    lvl.box('concreteDark', 135, ay + 0.02, 354, 280, 0.06, 36, { uv: 10, nav: false, map: false, surface: 'concrete' });

    // 4 Open-Bay Steel Hangars along apron
    for (const hx of [28, 94, 160, 226]) {
      const hz = 362;
      lvl.box('ashfallSheet', hx, ay + 4.4, hz + 11, 30, 8.8, 0.7, { uv: 3, surface: 'metal', nav: false });
      lvl.box('ashfallSheet', hx - 15, ay + 4.4, hz, 0.7, 8.8, 22, { uv: 3, surface: 'metal', nav: false });
      lvl.box('ashfallSheet', hx + 15, ay + 4.4, hz, 0.7, 8.8, 22, { uv: 3, surface: 'metal', nav: false });
      lvl.box('corrugated', hx, ay + 9.0, hz, 31, 0.7, 23, { uv: 3, surface: 'metal', map: false, nav: false });
      this._addLootSpot(hx - 5, hz, 'military', 'NORTHSTAR AIRPORT', 0.2);
      this._addLootSpot(hx + 6, hz - 3, 'industrial', 'NORTHSTAR AIRPORT', 0.2);
    }

    // Air Traffic Control Tower & Terminal
    this._buildEnterableCompound(284, 358, 36, 18, 7.2, 'ashfallFacade', 'ashfallRoof', 0, 'military', 'NORTHSTAR AIRPORT');
    lvl.box('concreteDark', 316, ay + 12, 358, 6.5, 24, 6.5, { uv: 3, surface: 'concrete' });
    lvl.box('ashfallGlass', 316, ay + 25.2, 358, 8.4, 2.4, 8.4, { collide: false, nav: false, map: false });
    lvl.box('ashfallRoof', 316, ay + 26.6, 358, 9.0, 0.6, 9.0, { collide: false, nav: false, map: false });
    this._addLootSpot(316, 350, 'sniper', 'NORTHSTAR AIRPORT', 0.2);
  }

  _buildMilitaryBase() {
    const lvl = this.level;
    const my = 4.2;
    // Sentinel Military Base (-420, 40)
    lvl.box('concreteDark', -420, my - 0.1, 40, 170, 0.4, 155, { uv: 8, nav: false, map: false, surface: 'concrete' });
    // Perimeter Concrete Blast Walls with north/east/south gates
    lvl.box('concreteWall', -420, my + 2.1, -37, 150, 4.2, 1.2, { uv: 6 });
    lvl.box('concreteWall', -420, my + 2.1, 117, 150, 4.2, 1.2, { uv: 6 });
    lvl.box('concreteWall', -504, my + 2.1, 40, 1.2, 4.2, 130, { uv: 6 });
    // 4 Corner Guard Towers
    for (const [tx, tz] of [[-496, -30], [-344, -30], [-496, 110], [-344, 110]]) {
      lvl.box('ashfallSteel', tx, my + 4.5, tz, 4.5, 9.0, 4.5, { uv: 2, surface: 'metal' });
      lvl.box('ashfallMilitary', tx, my + 9.6, tz, 6.2, 1.4, 6.2, { uv: 2 });
      this._addLootSpot(tx, tz + 3.5, 'sniper', 'SENTINEL BASE');
    }
    // Barracks, Armory Hangar & Command Bunker
    this._buildEnterableCompound(-445, 5, 28, 16, 5.2, 'ashfallMilitary', 'steelPlate', 0, 'military', 'SENTINEL BASE');
    this._buildEnterableCompound(-445, 72, 28, 16, 5.2, 'ashfallMilitary', 'steelPlate', Math.PI, 'military', 'SENTINEL BASE');
    this._buildEnterableCompound(-380, 12, 24, 22, 6.8, 'ashfallSheet', 'ashfallSteel', -Math.PI / 2, 'military', 'SENTINEL BASE');
    // Helipad with Hazard markings
    lvl.box('steelPlate', -385, my + 0.12, 76, 22, 0.24, 22, { uv: 4, surface: 'metal', nav: false });
    lvl.box('ashfallHazard', -385, my + 0.25, 76, 8, 0.05, 1.4, { collide: false, nav: false, map: false });
    this._addLootSpot(-385, 76, 'military', 'SENTINEL BASE', 0.3);
  }

  _buildRefineryAndSolar() {
    const lvl = this.level;
    // Crimson Oil Refinery (560, -420)
    const ry = 3.5;
    lvl.box('concreteDark', 560, ry - 0.1, -420, 165, 0.4, 165, { uv: 8, nav: false, map: false, surface: 'concrete' });
    this._buildEnterableCompound(520, -450, 32, 24, 9.0, 'ashfallSheet', 'steelPlate', 0, 'industrial', 'CRIMSON REFINERY');
    this._buildEnterableCompound(600, -395, 26, 20, 7.5, 'rustSheet', 'steelPlate', Math.PI / 2, 'military', 'CRIMSON REFINERY');
    // Large Fuel Tanks & Cracking Towers
    for (const [tx, tz] of [[520, -380], [548, -380], [576, -380], [608, -455], [632, -455]]) {
      lvl.cyl('steelPlate', V(tx, ry, tz), V(tx, ry + 11, tz), 7.5, 16, { nav: false });
    }
    for (const [cx, cz] of [[565, -445], [580, -445]]) {
      lvl.cyl('ashfallHazard', V(cx, ry, cz), V(cx, ry + 26, cz), 2.4, 12, { nav: false });
    }
    this._addLootSpot(560, -415, 'industrial', 'CRIMSON REFINERY');

    // Solar Research Station (-580, -180)
    const sy = 14.0;
    lvl.box('concreteDark', -580, sy - 0.1, -180, 155, 0.4, 135, { uv: 8, nav: false, map: false, surface: 'concrete' });
    this._buildEnterableCompound(-580, -215, 28, 18, 6.2, 'plasterWhite', 'steelPlate', 0, 'military', 'SOLAR RESEARCH');
    // Rows of angled solar collector arrays
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const px = -635 + col * 26;
        const pz = -165 + row * 18;
        lvl.box('ashfallSteel', px, sy + 1.1, pz, 1.0, 2.2, 1.0, { nav: false });
        lvl.box('ashfallSolar', px, sy + 2.4, pz, 18, 0.25, 7.5, { rot: 0, uv: 2, map: false, nav: false });
      }
    }
    this._addLootSpot(-610, -155, 'industrial', 'SOLAR RESEARCH');
    this._addLootSpot(-550, -155, 'sniper', 'SOLAR RESEARCH');
  }

  _buildOuterOutposts() {
    const lvl = this.level;
    // Westport Submarine Pen (-740, 220)
    const wy = 0.8;
    lvl.box('concreteDark', -740, wy - 0.1, 220, 145, 0.4, 130, { uv: 7, nav: false, map: false, surface: 'concrete' });
    this._buildEnterableCompound(-740, 195, 36, 56, 10.5, 'concreteWall', 'steelPlate', 0, 'military', 'WESTPORT DOCKS');
    this._buildEnterableCompound(-685, 250, 18, 14, 5.2, 'ashfallSheet', 'ashfallSteel', -Math.PI / 2, 'industrial', 'WESTPORT DOCKS');
    lvl.box('ashfallWood', -790, 0.65, 255, 42, 0.5, 8, { uv: 3, surface: 'wood', nav: false });
    this._addLootSpot(-785, 255, 'military', 'WESTPORT DOCKS', 0.9 - wy);

    // Northern Snow Relay Outpost (-40, -760)
    const ny = this.sampleHeight(-40, -760);
    lvl.box('concreteDark', -40, ny - 0.1, -760, 56, 0.5, 48, { uv: 4, nav: false, surface: 'concrete' });
    this._buildEnterableCompound(-40, -760, 20, 16, 5.2, 'steelPlate', 'alpineSnow', 0, 'sniper', 'FROSTLINE OUTPOST');
    lvl.cyl('ashfallHazard', V(-18, ny, -744), V(-18, ny + 22, -744), 0.5, 8, { nav: false });
    this._addLootSpot(-60, -752, 'military', 'FROSTLINE OUTPOST');

    // Eastern Cliff Fortress (820, 100)
    const ey = this.sampleHeight(820, 100);
    lvl.box('ashfallCobble', 820, ey - 0.1, 100, 64, 0.6, 58, { uv: 5, nav: false, surface: 'concrete' });
    this._buildEnterableCompound(820, 100, 24, 20, 6.2, 'ashfallCobble', 'ashfallClayRoof', -Math.PI / 2, 'military', 'CRIMSON FORTRESS');
    lvl.cyl('ashfallCobble', V(842, ey, 84), V(842, ey + 15, 84), 3.2, 12, { nav: false });
    this._addLootSpot(838, 114, 'sniper', 'CRIMSON FORTRESS');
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
      // Central City
      [110, 0], [75, -50], [145, -50], [50, -42], [180, -42], [51, 18], [180, 20],
      [37, 74], [70, 93], [175, 65], [207, 96], [95, 116], [128, -130], [48, 132],
      // Ironport Harbor
      [415, -75], [485, -80], [540, -35], [510, 10],
      // Blackridge & Snow Outpost
      [-320, -395], [-260, -320], [-40, -740], [30, -680],
      // Eclipse Dam & Crimson Refinery
      [165, -455], [250, -470], [520, -420], [585, -395],
      // Sentinel Military Base & Solar Station
      [-420, 40], [-380, 76], [-450, 15], [-580, -160], [-610, -195],
      // Westport, Redwood Valley & Southern Resort
      [-740, 220], [-690, 240], [-380, 420], [-420, 440], [120, 755], [160, 780],
      // Northstar Airport & Sandstone Village & Eastern Fortress
      [65, 345], [160, 345], [245, 345], [530, 415], [565, 455], [810, 100], [760, 135],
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
