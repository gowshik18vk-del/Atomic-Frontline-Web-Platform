import * as THREE from 'three';

/**
 * 3D Military Headquarters Hangar & British Luxury Sports Car Environment.
 * Features:
 * - Industrial military hangar base: reflective concrete floor, hazard caution stripes,
 *   structural steel I-beams, ceiling gantry trusses, and overhead industrial lighting.
 * - Premium British Luxury Sports Car (Aston Martin / Bentley Continental GT style):
 *   aerodynamic sculpted bodywork, metallic British Racing Green / Obsidian paint,
 *   diamond-cut multi-spoke alloy wheels, drilled ceramic brake rotors, gold calipers,
 *   aerodynamic front splitter, quad exhausts, glass LED headlights with glowing cyan halos.
 * - Tactical Armored Personnel Carriers (APCs) in background flanks with heavy armor,
 *   turrets, autocannon barrels, and all-terrain wheels.
 * - Tactical Holographic World Map Display with continental outlines, targeting crosshairs,
 *   coordinates, and animated holographic scanlines.
 * - Industrial tactical crates, ammo boxes, and fuel containers.
 */
export class LobbyEnvironment {
  constructor(group) {
    this.root = new THREE.Group();
    this.root.name = 'Lobby_Environment_HQ';
    group.add(this.root);

    this.holoMaterial = null;
    this.holoScanTime = 0;
    this.carGroup = null;

    this._buildHangar();
    this._buildBritishSportsCar();
    this._buildBackgroundAPCs();
    this._buildHoloMap();
    this._buildTacticalProps();
  }

  _buildHangar() {
    // 1. Reflective Industrial Concrete Hangar Floor (covers map terrain)
    const floorGeo = new THREE.PlaneGeometry(44, 44);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x11161d,
      roughness: 0.22,
      metalness: 0.82,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, 0.005, -4);
    floor.receiveShadow = true;
    this.root.add(floor);

    // Hazard parking / alignment stripes (Signal Gold & Black)
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffb822, side: THREE.DoubleSide });

    // Center runway / podium perimeter caution lines
    const stripeLeft = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 10), stripeMat);
    stripeLeft.rotation.x = -Math.PI / 2;
    stripeLeft.position.set(-1.8, 0.01, -3.5);
    this.root.add(stripeLeft);

    const stripeRight = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 10), stripeMat);
    stripeRight.rotation.x = -Math.PI / 2;
    stripeRight.position.set(1.8, 0.01, -3.5);
    this.root.add(stripeRight);

    // Diagonal hazard hashes on floor flanks
    for (let i = -3.6; i <= 3.6; i += 1.4) {
      const hash = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.65), stripeMat);
      hash.rotation.x = -Math.PI / 2;
      hash.rotation.z = Math.PI / 4;
      hash.position.set(-2.05, 0.01, -3.5 + i);
      this.root.add(hash);

      const hashR = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.65), stripeMat);
      hashR.rotation.x = -Math.PI / 2;
      hashR.rotation.z = -Math.PI / 4;
      hashR.position.set(2.05, 0.01, -3.5 + i);
      this.root.add(hashR);
    }

    // 2. Rear Hangar Wall (Industrial Steel with Ribs)
    const wallGeo = new THREE.PlaneGeometry(34, 11);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x161c24,
      roughness: 0.65,
      metalness: 0.55,
    });
    const backWall = new THREE.Mesh(wallGeo, wallMat);
    backWall.position.set(0, 5.0, -9.5);
    this.root.add(backWall);

    // Vertical structural steel I-beams along back wall
    const beamGeo = new THREE.BoxGeometry(0.35, 11, 0.35);
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x1b222d, roughness: 0.5, metalness: 0.8 });
    const beamPositions = [-10, -6, -2, 2, 6, 10];
    for (const x of beamPositions) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(x, 5.0, -9.3);
      this.root.add(beam);
    }

    // Horizontal reinforcement girder
    const girderGeo = new THREE.BoxGeometry(34, 0.4, 0.4);
    const girder = new THREE.Mesh(girderGeo, beamMat);
    girder.position.set(0, 5.8, -9.2);
    this.root.add(girder);

    // 3. Overhead Ceiling Gantry Framework & Industrial Fixtures
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e2733, roughness: 0.4, metalness: 0.85 });
    for (let z = -2; z >= -8; z -= 3) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(28, 0.25, 0.25), trussMat);
      truss.position.set(0, 6.2, z);
      this.root.add(truss);
    }

    // Industrial suspended linear light bars (warm-white / daylight banks)
    const lightBankGeo = new THREE.BoxGeometry(2.4, 0.12, 0.4);
    const lightBankMat = new THREE.MeshStandardMaterial({ color: 0x222a36, roughness: 0.4, metalness: 0.8 });
    const emissiveTubeMat = new THREE.MeshBasicMaterial({ color: 0xf5f8ff });

    const bankCoords = [
      { x: -3.5, y: 5.6, z: -2.5 },
      { x: 3.5, y: 5.6, z: -2.5 },
      { x: -3.5, y: 5.6, z: -5.8 },
      { x: 3.5, y: 5.6, z: -5.8 },
    ];

    for (const c of bankCoords) {
      const fixture = new THREE.Mesh(lightBankGeo, lightBankMat);
      fixture.position.set(c.x, c.y, c.z);
      this.root.add(fixture);

      const tube = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.28), emissiveTubeMat);
      tube.position.set(c.x, c.y - 0.06, c.z);
      this.root.add(tube);

      // Downward point light from fixture
      const pLight = new THREE.PointLight(0xdce7ff, 1.2, 8, 1.4);
      pLight.position.set(c.x, c.y - 0.2, c.z);
      this.root.add(pLight);
    }
  }

  _buildBritishSportsCar() {
    // ---------------------------------------------------------------------------------------------
    // Premium British Luxury Grand Tourer / Sports Coupe
    // Inspired by Aston Martin DBS Superleggera / Bentley Continental GT.
    // Deep metallic British Racing Green paint, diamond-cut alloy rims, cross-drilled ceramic brakes,
    // sculpted hood vents, aerodynamic front splitter, quad chrome exhausts, and glowing LED DRLs.
    // ---------------------------------------------------------------------------------------------
    const car = new THREE.Group();
    car.name = 'British_Luxury_Sports_Car';
    // Parked prominently beside the player on the left flank (front 3/4 angle)
    car.position.set(-2.45, 0.01, -3.85);
    car.rotation.y = 0.42; // ~24 degrees angled toward player & camera
    this.root.add(car);
    this.carGroup = car;

    // Dedicated showcase spotlight highlighting British Racing Green metallic paint and diamond-cut rims
    const carSpotlight = new THREE.SpotLight(0xfffaee, 4.5, 14, Math.PI / 3.2, 0.42, 1.2);
    carSpotlight.position.set(-2.4, 4.8, -1.8);
    carSpotlight.target = car;
    this.root.add(carSpotlight);

    // Materials - Rich vibrant Emerald British Racing Green with high specular shine
    const bodyPaintMat = new THREE.MeshStandardMaterial({
      color: 0x146845, // Rich British Racing Green
      roughness: 0.24,
      metalness: 0.52,
    });

    const carbonFiberMat = new THREE.MeshStandardMaterial({
      color: 0x181a1e,
      roughness: 0.32,
      metalness: 0.65,
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf5f8ff,
      roughness: 0.12,
      metalness: 0.75,
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x122432,
      roughness: 0.08,
      metalness: 0.82,
      opacity: 0.88,
      transparent: true,
    });

    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.82,
      metalness: 0.15,
    });

    const alloyRimMat = new THREE.MeshStandardMaterial({
      color: 0xf0f4f8,
      roughness: 0.18,
      metalness: 0.82,
    });

    const goldCaliperMat = new THREE.MeshBasicMaterial({ color: 0xffb800 });
    const brakeRotorMat = new THREE.MeshStandardMaterial({
      color: 0x8a949f,
      roughness: 0.28,
      metalness: 0.75,
    });

    const ledDrlMat = new THREE.MeshBasicMaterial({ color: 0x40f0ff });
    const headlightLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff1824 });

    // A. Main Sculpted Lower Chassis (Length: 4.6m, Width: 1.95m, Height: 0.42m)
    const lowerBodyGeo = new THREE.BoxGeometry(1.92, 0.42, 4.45);
    const lowerBody = new THREE.Mesh(lowerBodyGeo, bodyPaintMat);
    lowerBody.position.set(0, 0.36, 0);
    car.add(lowerBody);

    // Front Sloping Hood
    const hoodGeo = new THREE.BoxGeometry(1.86, 0.24, 1.6);
    hoodGeo.rotateX(-0.1);
    const hood = new THREE.Mesh(hoodGeo, bodyPaintMat);
    hood.position.set(0, 0.52, 1.15);
    car.add(hood);

    // Hood Twin Air Extractors (Carbon Louvers)
    const ventL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.55), carbonFiberMat);
    ventL.position.set(-0.45, 0.65, 1.05);
    ventL.rotation.x = -0.1;
    car.add(ventL);

    const ventR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.55), carbonFiberMat);
    ventR.position.set(0.45, 0.65, 1.05);
    ventR.rotation.x = -0.1;
    car.add(ventR);

    // B. Aerodynamic Cabin Greenhouse (Roof, Windshield, Side Glass)
    const cabinGeo = new THREE.BoxGeometry(1.58, 0.48, 2.15);
    cabinGeo.rotateX(0.08);
    const cabin = new THREE.Mesh(cabinGeo, bodyPaintMat);
    cabin.position.set(0, 0.82, -0.42);
    car.add(cabin);

    // Windshield (Front rake ~58 deg)
    const windshieldGeo = new THREE.PlaneGeometry(1.52, 0.92);
    windshieldGeo.rotateX(-Math.PI * 0.32);
    const windshield = new THREE.Mesh(windshieldGeo, glassMat);
    windshield.position.set(0, 0.81, 0.52);
    car.add(windshield);

    // Rear Fastback Windshield
    const rearGlassGeo = new THREE.PlaneGeometry(1.48, 0.98);
    rearGlassGeo.rotateX(Math.PI * 0.36);
    const rearGlass = new THREE.Mesh(rearGlassGeo, glassMat);
    rearGlass.position.set(0, 0.8, -1.35);
    car.add(rearGlass);

    // Side Windows
    const sideGlassL = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.36), glassMat);
    sideGlassL.rotation.y = -Math.PI / 2;
    sideGlassL.position.set(-0.795, 0.82, -0.4);
    car.add(sideGlassL);

    const sideGlassR = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.36), glassMat);
    sideGlassR.rotation.y = Math.PI / 2;
    sideGlassR.position.set(0.795, 0.82, -0.4);
    car.add(sideGlassR);

    // Interior visible silhouette (Steering wheel and twin sports bucket seats)
    const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.65, 0.42), carbonFiberMat);
    seatL.position.set(-0.35, 0.65, -0.35);
    car.add(seatL);

    const seatR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.65, 0.42), carbonFiberMat);
    seatR.position.set(0.35, 0.65, -0.35);
    car.add(seatR);

    const wheelTorus = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 16), carbonFiberMat);
    wheelTorus.rotation.x = -Math.PI * 0.35;
    wheelTorus.position.set(-0.35, 0.72, 0.15);
    car.add(wheelTorus);

    // C. Iconic British Winged Grille & Front Splitter
    const grilleBorder = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 0.1), chromeMat);
    grilleBorder.position.set(0, 0.32, 2.22);
    car.add(grilleBorder);

    const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.28, 0.12), carbonFiberMat);
    grilleMesh.position.set(0, 0.32, 2.23);
    car.add(grilleMesh);

    // Front Carbon Fiber Aerodynamic Splitter
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.05, 0.45), carbonFiberMat);
    splitter.position.set(0, 0.12, 2.18);
    car.add(splitter);

    // Luxury British Winged Badge on Grille Crown
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), chromeMat);
    badge.position.set(0, 0.52, 2.12);
    car.add(badge);

    // D. Aerodynamic Headlights with Glowing LED DRL Halos
    const headlightL = new THREE.Group();
    headlightL.position.set(-0.72, 0.46, 2.05);
    const drlBarL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.08), ledDrlMat);
    drlBarL.rotation.y = -0.22;
    headlightL.add(drlBarL);
    const bulbL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 12), headlightLensMat);
    bulbL.rotation.x = Math.PI / 2;
    bulbL.position.set(0.06, 0.02, 0.02);
    headlightL.add(bulbL);
    car.add(headlightL);

    const headlightR = new THREE.Group();
    headlightR.position.set(0.72, 0.46, 2.05);
    const drlBarR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.08), ledDrlMat);
    drlBarR.rotation.y = 0.22;
    headlightR.add(drlBarR);
    const bulbR = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 12), headlightLensMat);
    bulbR.rotation.x = Math.PI / 2;
    bulbR.position.set(-0.06, 0.02, 0.02);
    headlightR.add(bulbR);
    car.add(headlightR);

    // Headlight forward floor glow (warm xenon beam)
    const headlampSpot = new THREE.SpotLight(0xcde6ff, 3.2, 9, Math.PI / 4, 0.6, 1.5);
    headlampSpot.position.set(0, 0.45, 2.1);
    headlampSpot.target.position.set(0, 0, 8);
    car.add(headlampSpot);
    car.add(headlampSpot.target);

    // E. Rear Ducktail Spoiler, Diffuser & Quad Exhausts
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, 0.35), bodyPaintMat);
    spoiler.position.set(0, 0.72, -2.15);
    car.add(spoiler);

    const taillightBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.05, 0.06), taillightMat);
    taillightBar.position.set(0, 0.58, -2.24);
    car.add(taillightBar);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.16, 0.35), carbonFiberMat);
    diffuser.position.set(0, 0.18, -2.18);
    car.add(diffuser);

    // Quad Exhaust Tips (2 left, 2 right)
    const exhaustCoords = [-0.65, -0.52, 0.52, 0.65];
    for (const exX of exhaustCoords) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.22, 12), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(exX, 0.18, -2.32);
      car.add(tip);
    }

    // F. Diamond-Cut Alloy Sports Wheels (4x)
    const wheelCoords = [
      { x: -0.98, z: 1.35, isLeft: true },
      { x: 0.98, z: 1.35, isLeft: false },
      { x: -0.98, z: -1.35, isLeft: true },
      { x: 0.98, z: -1.35, isLeft: false },
    ];

    for (const wc of wheelCoords) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wc.x, 0.34, wc.z);

      // Low-profile high-performance tire (Radius: 0.34m, Width: 0.28m)
      const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 24);
      tireGeo.rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      wheelGroup.add(tire);

      // Diamond-cut 10-spoke alloy rim
      const rimGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.29, 20);
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, alloyRimMat);
      wheelGroup.add(rim);

      // Center hub cap with British emblem
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.305, 12), chromeMat);
      hubCap.rotateZ(Math.PI / 2);
      wheelGroup.add(hubCap);

      // Cross-drilled ceramic brake rotor
      const rotorGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.025, 16);
      rotorGeo.rotateZ(Math.PI / 2);
      const rotor = new THREE.Mesh(rotorGeo, brakeRotorMat);
      rotor.position.x = wc.isLeft ? 0.04 : -0.04;
      wheelGroup.add(rotor);

      // Performance Gold Brake Caliper
      const caliperGeo = new THREE.BoxGeometry(0.07, 0.14, 0.11);
      const caliper = new THREE.Mesh(caliperGeo, goldCaliperMat);
      caliper.position.set(wc.isLeft ? 0.05 : -0.05, 0.12, 0.06);
      wheelGroup.add(caliper);

      car.add(wheelGroup);
    }

    // G. Soft Ambient Occlusion Contact Shadow on Ground
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.85,
    });
    const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 4.8), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.015, 0);
    car.add(shadowMesh);
  }

  _buildBackgroundAPCs() {
    // ---------------------------------------------------------------------------------------------
    // Tactical Armored Personnel Carriers / Combat Recon Vehicles
    // Positioned in the left & right background flanks matching the reference image.
    // ---------------------------------------------------------------------------------------------
    const apcMat = new THREE.MeshStandardMaterial({
      color: 0x222930, // Military dark slate grey
      roughness: 0.6,
      metalness: 0.7,
    });
    const armorPlateMat = new THREE.MeshStandardMaterial({
      color: 0x1b2027,
      roughness: 0.5,
      metalness: 0.8,
    });
    const tireHeavyMat = new THREE.MeshStandardMaterial({
      color: 0x111316,
      roughness: 0.85,
      metalness: 0.1,
    });
    const headlampMat = new THREE.MeshBasicMaterial({ color: 0xfff6cf });

    const apcConfigs = [
      { x: -7.5, z: -9.0, yaw: 0.35 },
      { x: 4.6, z: -5.4, yaw: -0.38 },
    ];

    for (const cfg of apcConfigs) {
      const apc = new THREE.Group();
      apc.position.set(cfg.x, 0.01, cfg.z);
      apc.rotation.y = cfg.yaw;
      this.root.add(apc);

      // Main armored hull (Sloped angular armor)
      const hullLower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 4.8), apcMat);
      hullLower.position.set(0, 0.8, 0);
      apc.add(hullLower);

      // Sloped Upper Glacis & Cabin
      const hullUpper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 3.4), armorPlateMat);
      hullUpper.position.set(0, 1.5, -0.2);
      apc.add(hullUpper);

      // Armored Viewport Slits
      const visor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: 0x081016 }));
      visor.position.set(0, 1.62, 1.48);
      apc.add(visor);

      // Roof Combat Weapon Turret
      const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.45, 12), armorPlateMat);
      turretBase.position.set(0, 2.05, -0.4);
      apc.add(turretBase);

      // 30mm Autocannon Barrel
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 2.2, 10), armorPlateMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(0, 2.12, 0.95);
      apc.add(cannon);

      // Antenna Mast
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 1.8, 6), armorPlateMat);
      antenna.position.set(0.75, 2.7, -1.2);
      apc.add(antenna);

      // Front Combat Headlamps
      const lampL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), headlampMat);
      lampL.position.set(-0.95, 1.1, 2.42);
      apc.add(lampL);

      const lampR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), headlampMat);
      lampR.position.set(0.95, 1.1, 2.42);
      apc.add(lampR);

      // 6 Heavy All-Terrain Tires
      const tireOffsets = [-1.4, 0, 1.4];
      for (const zOff of tireOffsets) {
        for (const side of [-1.22, 1.22]) {
          const tMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 16), tireHeavyMat);
          tMesh.rotateZ(Math.PI / 2);
          tMesh.position.set(side, 0.48, zOff);
          apc.add(tMesh);
        }
      }
    }
  }

  _buildHoloMap() {
    // ---------------------------------------------------------------------------------------------
    // Tactical Holographic World Map Display
    // Semi-transparent glowing cyan terminal floating in the right midground as seen in reference.
    // ---------------------------------------------------------------------------------------------
    const holoGroup = new THREE.Group();
    holoGroup.position.set(2.4, 1.45, -3.8);
    holoGroup.rotation.y = -0.32; // Angled facing camera
    this.root.add(holoGroup);

    // Glowing cyan holographic outer border frame
    const frameGeo = new THREE.BoxGeometry(2.7, 1.6, 0.04);
    const frameEdgeGeo = new THREE.EdgesGeometry(frameGeo);
    const frameEdgeMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, linewidth: 2 });
    const wireFrame = new THREE.LineSegments(frameEdgeGeo, frameEdgeMat);
    holoGroup.add(wireFrame);

    // Corner bracket markers
    const bracketMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const corners = [
      { x: -1.3, y: 0.75 }, { x: 1.3, y: 0.75 },
      { x: -1.3, y: -0.75 }, { x: 1.3, y: -0.75 },
    ];
    for (const c of corners) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), bracketMat);
      b.position.set(c.x, c.y, 0);
      holoGroup.add(b);
    }

    // Dynamic Hologram Canvas Texture (World Map Continents + Tactical Reticles + Coordinates)
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');

    // Draw base holographic graphics
    ctx.fillStyle = 'rgba(0, 18, 28, 0.4)';
    ctx.fillRect(0, 0, 512, 300);

    // Tactical grid lines
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 300); ctx.stroke();
    }
    for (let y = 0; y <= 300; y += 35) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }

    // Stylized continent outlines
    ctx.fillStyle = 'rgba(0, 230, 255, 0.65)';
    // Americas
    ctx.beginPath(); ctx.arc(110, 100, 36, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(140, 190, 32, 0, Math.PI * 2); ctx.fill();
    // Europe & Africa
    ctx.beginPath(); ctx.arc(260, 95, 28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(275, 175, 42, 0, Math.PI * 2); ctx.fill();
    // Asia & Oceania
    ctx.beginPath(); ctx.arc(375, 105, 50, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(415, 210, 25, 0, Math.PI * 2); ctx.fill();

    // Targeting circles / Hot zones
    ctx.strokeStyle = '#ffb822';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(260, 95, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(110, 100, 18, 0, Math.PI * 2); ctx.stroke();

    // Header & Telemetry
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText('GLOBAL WARZONE GRID // SEC 07', 20, 30);
    ctx.font = '12px monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillText('SAT-COMM: LINK ACTIVE · 48.8566 N, 2.3522 E', 20, 275);
    ctx.fillText('HOTSPOTS: 3 ENGAGED', 350, 30);

    const texture = new THREE.CanvasTexture(canvas);
    this.holoCanvas = canvas;
    this.holoCtx = ctx;
    this.holoTexture = texture;

    const holoScreenMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.holoMaterial = holoScreenMat;

    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.55), holoScreenMat);
    holoGroup.add(screenMesh);

    // Floor holographic projection pedestal emitter
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.15, 12), new THREE.MeshStandardMaterial({ color: 0x1c2430, metalness: 0.9 }));
    emitter.position.set(0, -1.6, 0);
    holoGroup.add(emitter);

    // Glowing cyan emitter beacon ring
    const emitterRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 16), new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide }));
    emitterRing.rotation.x = -Math.PI / 2;
    emitterRing.position.set(0, -1.52, 0);
    holoGroup.add(emitterRing);
  }

  _buildTacticalProps() {
    // Environmental Tactical Crates & Containers on Hangar Perimeters
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x242d38, roughness: 0.65, metalness: 0.6 });
    const crateTrimMat = new THREE.MeshStandardMaterial({ color: 0x141a22, roughness: 0.4, metalness: 0.85 });

    const crateCoords = [
      { x: -5.2, y: 0.2, z: -2.0, sx: 0.9, sy: 0.8, sz: 1.2 },
      { x: -5.0, y: 0.2, z: -0.9, sx: 0.85, sy: 0.8, sz: 0.9 },
      { x: 5.2, y: 0.2, z: -2.2, sx: 1.1, sy: 0.85, sz: 1.4 },
      { x: 5.4, y: 0.2, z: -0.8, sx: 0.8, sy: 0.75, sz: 0.8 },
    ];

    for (const c of crateCoords) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(c.sx, c.sy, c.sz), crateMat);
      box.position.set(c.x, c.y - 0.22 + c.sy / 2, c.z);
      this.root.add(box);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(c.sx * 1.02, c.sy * 0.15, c.sz * 1.02), crateTrimMat);
      trim.position.copy(box.position);
      this.root.add(trim);
    }
  }

  update(dt) {
    // Subtle holographic scanline oscillation & pulse
    this.holoScanTime += dt;
    if (this.holoMaterial) {
      this.holoMaterial.opacity = 0.80 + Math.sin(this.holoScanTime * 4.5) * 0.08;
    }
  }
}
