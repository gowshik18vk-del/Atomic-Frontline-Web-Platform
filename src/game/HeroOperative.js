import * as THREE from 'three';

/**
 * Hero Operative 3D Model & Gear System.
 * Transforms the player character into a stylish, high-tech tactical hero (inspired by Free Fire / Cyberpunk / SpecOps).
 * Features:
 * - Frosted silver/white multi-spike anime hair with specular highlights.
 * - Tactical cyber combat mask with glowing cyan LED intake grill and comms earpiece.
 * - High-collar cyber trench coat with glowing cyan neon energy trim and shoulder pauldrons.
 * - Armored tactical chest plate with glowing energy core emblem.
 * - Flowing split tailcoats with cyan energy seams attached to hips.
 * - Futuristic Crystal Energy Assault Rifle with glowing blue power emitter, holographic sight, and laser guide.
 */
export class HeroOperative {
  static createHair() {
    const hairGroup = new THREE.Group();
    hairGroup.name = 'Hero_Hair';

    const matHair = new THREE.MeshStandardMaterial({
      color: 0xedf1f8,
      roughness: 0.28,
      metalness: 0.35,
      bumpScale: 0.05,
    });

    const matDarkHair = new THREE.MeshStandardMaterial({
      color: 0xb4c2d4,
      roughness: 0.35,
      metalness: 0.2,
    });

    // Base hair cap
    const baseGeo = new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const baseMesh = new THREE.Mesh(baseGeo, matHair);
    baseMesh.position.set(0, 0.04, -0.02);
    hairGroup.add(baseMesh);

    // Front sweeping bangs (left and right)
    const bangGeo1 = new THREE.ConeGeometry(0.045, 0.16, 5);
    bangGeo1.rotateX(Math.PI * 0.65);
    bangGeo1.rotateZ(0.25);
    const bang1 = new THREE.Mesh(bangGeo1, matHair);
    bang1.position.set(-0.045, 0.075, 0.11);
    hairGroup.add(bang1);

    const bangGeo2 = new THREE.ConeGeometry(0.04, 0.18, 5);
    bangGeo2.rotateX(Math.PI * 0.68);
    bangGeo2.rotateZ(-0.35);
    const bang2 = new THREE.Mesh(bangGeo2, matHair);
    bang2.position.set(0.035, 0.07, 0.115);
    hairGroup.add(bang2);

    const centerBangGeo = new THREE.ConeGeometry(0.035, 0.14, 5);
    centerBangGeo.rotateX(Math.PI * 0.72);
    const centerBang = new THREE.Mesh(centerBangGeo, matDarkHair);
    centerBang.position.set(-0.008, 0.065, 0.125);
    hairGroup.add(centerBang);

    // Crown spikes (top-back)
    const spikeCoords = [
      { x: 0, y: 0.14, z: 0.02, rx: -0.25, ry: 0, rz: 0.1, s: 0.16 },
      { x: -0.05, y: 0.13, z: -0.02, rx: -0.35, ry: 0.2, rz: 0.35, s: 0.15 },
      { x: 0.05, y: 0.13, z: -0.02, rx: -0.35, ry: -0.2, rz: -0.35, s: 0.15 },
      { x: -0.02, y: 0.12, z: -0.08, rx: -0.75, ry: 0.1, rz: 0.15, s: 0.17 },
      { x: 0.03, y: 0.11, z: -0.09, rx: -0.8, ry: -0.15, rz: -0.2, s: 0.16 },
      { x: -0.06, y: 0.08, z: -0.11, rx: -1.1, ry: 0.3, rz: 0.4, s: 0.14 },
      { x: 0.06, y: 0.08, z: -0.11, rx: -1.1, ry: -0.3, rz: -0.4, s: 0.14 },
    ];

    for (const c of spikeCoords) {
      const geo = new THREE.ConeGeometry(0.038, c.s, 5);
      const m = new THREE.Mesh(geo, matHair);
      m.position.set(c.x, c.y, c.z);
      m.rotation.set(c.rx, c.ry, c.rz);
      hairGroup.add(m);
    }

    // Side locks framing the face
    const sideGeoL = new THREE.ConeGeometry(0.03, 0.15, 4);
    sideGeoL.rotateX(Math.PI * 0.45);
    sideGeoL.rotateY(-0.2);
    const sideL = new THREE.Mesh(sideGeoL, matHair);
    sideL.position.set(-0.115, 0.03, 0.05);
    hairGroup.add(sideL);

    const sideGeoR = new THREE.ConeGeometry(0.03, 0.15, 4);
    sideGeoR.rotateX(Math.PI * 0.45);
    sideGeoR.rotateY(0.2);
    const sideR = new THREE.Mesh(sideGeoR, matHair);
    sideR.position.set(0.115, 0.03, 0.05);
    hairGroup.add(sideR);

    return hairGroup;
  }

  static createCyberMask() {
    const maskGroup = new THREE.Group();
    maskGroup.name = 'Hero_CyberMask';

    const matMask = new THREE.MeshStandardMaterial({
      color: 0x121720,
      roughness: 0.4,
      metalness: 0.8,
    });

    const matGlowCyan = new THREE.MeshStandardMaterial({
      color: 0x00d4ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
    });

    // Faceplate covering mouth and lower jaw
    const faceGeo = new THREE.BoxGeometry(0.13, 0.085, 0.1);
    const faceMesh = new THREE.Mesh(faceGeo, matMask);
    faceMesh.position.set(0, -0.035, 0.09);
    maskGroup.add(faceMesh);

    // Angular chin guard
    const chinGeo = new THREE.ConeGeometry(0.065, 0.08, 4);
    chinGeo.rotateX(Math.PI * 0.85);
    chinGeo.rotateY(Math.PI * 0.25);
    const chinMesh = new THREE.Mesh(chinGeo, matMask);
    chinMesh.position.set(0, -0.07, 0.095);
    maskGroup.add(chinMesh);

    // Glowing cyan intake vents / neon visor lines
    const ventGeo = new THREE.BoxGeometry(0.085, 0.012, 0.015);
    const vent1 = new THREE.Mesh(ventGeo, matGlowCyan);
    vent1.position.set(0, -0.025, 0.145);
    maskGroup.add(vent1);

    const vent2 = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.01, 0.015), matGlowCyan);
    vent2.position.set(0, -0.048, 0.142);
    maskGroup.add(vent2);

    // Tactical side communication earpiece
    const earGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.025, 8);
    earGeo.rotateZ(Math.PI / 2);
    const earL = new THREE.Mesh(earGeo, matMask);
    earL.position.set(-0.11, 0.01, -0.01);
    maskGroup.add(earL);

    // Small glowing LED on earpiece
    const ledGeo = new THREE.SphereGeometry(0.008, 6, 6);
    const led = new THREE.Mesh(ledGeo, matGlowCyan);
    led.position.set(-0.125, 0.01, -0.01);
    maskGroup.add(led);

    return maskGroup;
  }

  static createTrenchCoat() {
    const coatGroup = new THREE.Group();
    coatGroup.name = 'Hero_TrenchCoat';

    const matCoat = new THREE.MeshStandardMaterial({
      color: 0x161c24,
      roughness: 0.6,
      metalness: 0.25,
    });

    const matGlowCyan = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.2,
    });

    // High popped tactical collar (left, right, back)
    const collarLGeo = new THREE.BoxGeometry(0.03, 0.14, 0.15);
    collarLGeo.rotateZ(-0.25);
    const collarL = new THREE.Mesh(collarLGeo, matCoat);
    collarL.position.set(-0.13, 0.14, 0.01);
    coatGroup.add(collarL);

    const collarRGeo = new THREE.BoxGeometry(0.03, 0.14, 0.15);
    collarRGeo.rotateZ(0.25);
    const collarR = new THREE.Mesh(collarRGeo, matCoat);
    collarR.position.set(0.13, 0.14, 0.01);
    coatGroup.add(collarR);

    // Glowing cyan trim along inner collar
    const trimGeo = new THREE.BoxGeometry(0.01, 0.13, 0.01);
    const trimL = new THREE.Mesh(trimGeo, matGlowCyan);
    trimL.position.set(-0.115, 0.14, 0.08);
    coatGroup.add(trimL);

    const trimR = new THREE.Mesh(trimGeo, matGlowCyan);
    trimR.position.set(0.115, 0.14, 0.08);
    coatGroup.add(trimR);

    // Back collar
    const collarBGeo = new THREE.BoxGeometry(0.24, 0.15, 0.03);
    collarBGeo.rotateX(0.2);
    const collarB = new THREE.Mesh(collarBGeo, matCoat);
    collarB.position.set(0, 0.14, -0.07);
    coatGroup.add(collarB);

    return coatGroup;
  }

  static createPauldrons() {
    const pGroup = new THREE.Group();
    pGroup.name = 'Hero_Pauldrons';

    const matArmor = new THREE.MeshStandardMaterial({
      color: 0x1e2632,
      roughness: 0.35,
      metalness: 0.75,
    });

    const matCyan = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 1.5,
    });

    // Left shoulder plate
    const padGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.14, 8, 1, false, 0, Math.PI);
    padGeo.rotateZ(Math.PI / 2);
    const padL = new THREE.Mesh(padGeo, matArmor);
    padL.position.set(-0.19, 0.04, 0);
    pGroup.add(padL);

    const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.02), matCyan);
    stripL.position.set(-0.19, 0.09, 0.02);
    pGroup.add(stripL);

    // Right shoulder plate
    const padR = new THREE.Mesh(padGeo, matArmor);
    padR.rotation.y = Math.PI;
    padR.position.set(0.19, 0.04, 0);
    pGroup.add(padR);

    const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.02), matCyan);
    stripR.position.set(0.19, 0.09, 0.02);
    pGroup.add(stripR);

    return pGroup;
  }

  static createChestArmor() {
    const chestGroup = new THREE.Group();
    chestGroup.name = 'Hero_ChestArmor';

    const matPlate = new THREE.MeshStandardMaterial({
      color: 0x181e28,
      roughness: 0.4,
      metalness: 0.7,
    });

    const matCoreGlow = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.8,
      roughness: 0.1,
    });

    // Tactical breastplate
    const plateGeo = new THREE.BoxGeometry(0.28, 0.26, 0.07);
    const plate = new THREE.Mesh(plateGeo, matPlate);
    plate.position.set(0, 0, 0.11);
    chestGroup.add(plate);

    // Glowing SpecOps energy core in center
    const coreGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.015, 6);
    coreGeo.rotateX(Math.PI / 2);
    const core = new THREE.Mesh(coreGeo, matCoreGlow);
    core.position.set(0, 0.02, 0.15);
    chestGroup.add(core);

    // Dual chest energy conduits
    const pipeGeo = new THREE.BoxGeometry(0.24, 0.008, 0.01);
    const pipe1 = new THREE.Mesh(pipeGeo, matCoreGlow);
    pipe1.position.set(0, 0.07, 0.148);
    chestGroup.add(pipe1);

    const pipe2 = new THREE.Mesh(pipeGeo, matCoreGlow);
    pipe2.position.set(0, -0.04, 0.148);
    chestGroup.add(pipe2);

    return chestGroup;
  }

  static createTailcoats() {
    const tailsGroup = new THREE.Group();
    tailsGroup.name = 'Hero_Tailcoats';

    const matCoat = new THREE.MeshStandardMaterial({
      color: 0x141820,
      roughness: 0.6,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });

    const matGlow = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 1.3,
      side: THREE.DoubleSide,
    });

    // Left tailcoat hanging behind
    const tailL = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.65), matCoat);
    tailL.position.set(-0.11, -0.32, -0.12);
    tailL.rotation.set(0.15, 0.1, 0);
    tailsGroup.add(tailL);

    // Left tailcoat glowing cyan border
    const borderL = new THREE.Mesh(new THREE.PlaneGeometry(0.015, 0.65), matGlow);
    borderL.position.set(-0.19, -0.32, -0.118);
    borderL.rotation.set(0.15, 0.1, 0);
    tailsGroup.add(borderL);

    // Right tailcoat hanging behind
    const tailR = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.65), matCoat);
    tailR.position.set(0.11, -0.32, -0.12);
    tailR.rotation.set(0.15, -0.1, 0);
    tailsGroup.add(tailR);

    // Right tailcoat glowing cyan border
    const borderR = new THREE.Mesh(new THREE.PlaneGeometry(0.015, 0.65), matGlow);
    borderR.position.set(0.19, -0.32, -0.118);
    borderR.rotation.set(0.15, -0.1, 0);
    tailsGroup.add(borderR);

    return tailsGroup;
  }

  static createCrystalEnergyRifle() {
    const gun = new THREE.Group();
    gun.name = 'Hero_CrystalEnergyRifle';

    const matBody = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      roughness: 0.35,
      metalness: 0.85,
    });

    const matGrip = new THREE.MeshStandardMaterial({
      color: 0x222a36,
      roughness: 0.7,
      metalness: 0.2,
    });

    const matCrystal = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 2.2,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    });

    const matLens = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0.8,
    });

    // Main receiver
    const recGeo = new THREE.BoxGeometry(0.065, 0.11, 0.44);
    const receiver = new THREE.Mesh(recGeo, matBody);
    receiver.position.set(0, 0.02, -0.05);
    gun.add(receiver);

    // Stock
    const stockGeo = new THREE.BoxGeometry(0.05, 0.09, 0.22);
    const stock = new THREE.Mesh(stockGeo, matBody);
    stock.position.set(0, 0, 0.22);
    gun.add(stock);

    // Handgrip
    const gripGeo = new THREE.BoxGeometry(0.045, 0.14, 0.055);
    gripGeo.rotateX(-0.35);
    const grip = new THREE.Mesh(gripGeo, matGrip);
    grip.position.set(0, -0.08, 0.06);
    gun.add(grip);

    // Angled foregrip
    const fGripGeo = new THREE.BoxGeometry(0.04, 0.09, 0.045);
    fGripGeo.rotateX(0.3);
    const foregrip = new THREE.Mesh(fGripGeo, matGrip);
    foregrip.position.set(0, -0.06, -0.19);
    gun.add(foregrip);

    // Top rail
    const railGeo = new THREE.BoxGeometry(0.045, 0.025, 0.42);
    const rail = new THREE.Mesh(railGeo, matBody);
    rail.position.set(0, 0.085, -0.08);
    gun.add(rail);

    // Holographic sight
    const sightGeo = new THREE.BoxGeometry(0.05, 0.055, 0.1);
    const sight = new THREE.Mesh(sightGeo, matBody);
    sight.position.set(0, 0.125, -0.04);
    gun.add(sight);

    // Glowing reticle lens inside sight
    const lensGeo = new THREE.PlaneGeometry(0.035, 0.035);
    const lens = new THREE.Mesh(lensGeo, matLens);
    lens.position.set(0, 0.125, -0.09);
    gun.add(lens);

    // Dual glowing crystal energy cores along barrel
    const crystalGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.32, 8);
    crystalGeo.rotateX(Math.PI / 2);
    const crystal = new THREE.Mesh(crystalGeo, matCrystal);
    crystal.position.set(0, 0.035, -0.32);
    gun.add(crystal);

    // Outer barrel shroud with heat vents
    const shroudGeo = new THREE.BoxGeometry(0.055, 0.06, 0.28);
    const shroud = new THREE.Mesh(shroudGeo, matBody);
    shroud.position.set(0, 0.035, -0.3);
    gun.add(shroud);

    // Muzzle brake
    const muzGeo = new THREE.CylinderGeometry(0.022, 0.025, 0.09, 8);
    muzGeo.rotateX(Math.PI / 2);
    const muzzle = new THREE.Mesh(muzGeo, matBody);
    muzzle.position.set(0, 0.035, -0.5);
    gun.add(muzzle);

    // Muzzle tip emitter
    const tipGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.015, 8);
    tipGeo.rotateX(Math.PI / 2);
    const tip = new THREE.Mesh(tipGeo, matCrystal);
    tip.position.set(0, 0.035, -0.55);
    gun.add(tip);

    // Energy Magazine
    const magGeo = new THREE.BoxGeometry(0.045, 0.16, 0.07);
    magGeo.rotateX(0.2);
    const mag = new THREE.Mesh(magGeo, matBody);
    mag.position.set(0, -0.09, -0.04);
    gun.add(mag);

    const magGlow = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.03, 0.06), matCrystal);
    magGlow.position.set(0, -0.14, -0.05);
    gun.add(magGlow);

    // Gun scaling to match character hands
    gun.scale.setScalar(0.9);

    return gun;
  }

  /**
   * Applies the complete Hero Operative gear to an existing rigged Character instance.
   * Attaches hair, mask, coat collar, pauldrons, chest plate, and tailcoats directly to the skeleton bones!
   */
  static applyToCharacter(character) {
    if (!character || !character.bones) return;
    const b = character.bones;

    // Remove any previously attached hero gear
    const existing = character.root.getObjectByName('HeroGearContainer');
    if (existing) existing.parent?.remove(existing);

    const container = new THREE.Group();
    container.name = 'HeroGearContainer';
    character.root.add(container);

    // 1. Frosted Silver Hair & Cyber Mask on Head
    if (b.head) {
      const hair = HeroOperative.createHair();
      b.head.add(hair);

      const mask = HeroOperative.createCyberMask();
      b.head.add(mask);
    }

    // 2. High-Collar Trench Coat & Chest Plate on Spine2
    if (b.spine2) {
      const coat = HeroOperative.createTrenchCoat();
      b.spine2.add(coat);

      const chest = HeroOperative.createChestArmor();
      b.spine2.add(chest);
    }

    // 3. Pauldrons on Shoulders
    if (b.lSh && b.rSh) {
      const pauldrons = HeroOperative.createPauldrons();
      b.spine2?.add(pauldrons);
    }

    // 4. Flowing Tailcoats on Hips
    if (b.hips) {
      const tailcoats = HeroOperative.createTailcoats();
      b.hips.add(tailcoats);
    }

    // 5. Replace Default Weapon with Glowing Crystal Energy Rifle
    if (b.rHand) {
      const heroRifle = HeroOperative.createCrystalEnergyRifle();
      // Position and orient rifle into soldier right palm
      heroRifle.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      heroRifle.position.set(0.04, 0.08, 0.03);
      b.rHand.add(heroRifle);
      character.heroRifle = heroRifle;
    }

    character.isHeroOperative = true;
  }

  /**
   * Builds a full standalone 3D hero operative model in an action pose holding the rifle.
   * Used for the 3D cinematic loading screen and preview displays!
   */
  static createActionPoseModel() {
    const root = new THREE.Group();
    root.name = 'Hero_ActionPoseModel';

    const matSkin = new THREE.MeshStandardMaterial({ color: 0xefd3c2, roughness: 0.6 });
    const matSuit = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.5, metalness: 0.3 });
    const matBoots = new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.4, metalness: 0.6 });
    const matGlow = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00d4ff, emissiveIntensity: 1.6 });

    // Torso (leaning forward in aggressive ready combat stance)
    const torso = new THREE.Group();
    torso.position.set(0, 0.95, 0);
    torso.rotation.set(0.12, -0.32, 0);
    root.add(torso);

    const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.45, 0.22), matSuit);
    torso.add(chestMesh);

    // Add chest armor and high collar
    torso.add(HeroOperative.createChestArmor());
    torso.add(HeroOperative.createTrenchCoat());
    torso.add(HeroOperative.createPauldrons());

    // Head (aiming slightly right towards the rifle sights)
    const head = new THREE.Group();
    head.position.set(0, 0.35, 0.02);
    head.rotation.set(0.05, 0.3, 0);
    torso.add(head);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 14), matSkin);
    head.add(headMesh);
    head.add(HeroOperative.createHair());
    head.add(HeroOperative.createCyberMask());

    // Right Arm (holding the rifle grip)
    const rArm = new THREE.Group();
    rArm.position.set(0.24, 0.16, 0.02);
    rArm.rotation.set(-0.85, 0.35, -0.3);
    torso.add(rArm);
    const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.28, 8), matSuit);
    rUpper.position.y = -0.14;
    rArm.add(rUpper);

    const rFore = new THREE.Group();
    rFore.position.set(0, -0.28, 0);
    rFore.rotation.set(-0.65, 0, 0.2);
    rArm.add(rFore);
    const rForeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.26, 8), matSuit);
    rForeMesh.position.y = -0.13;
    rFore.add(rForeMesh);

    // Hand & Rifle
    const rHand = new THREE.Group();
    rHand.position.set(0, -0.26, 0);
    rFore.add(rHand);

    const rifle = HeroOperative.createCrystalEnergyRifle();
    rifle.position.set(0.05, -0.04, -0.2);
    rifle.rotation.set(Math.PI * 0.45, -0.2, 0.3);
    rHand.add(rifle);

    // Left Arm (extended forward supporting the rifle barrel)
    const lArm = new THREE.Group();
    lArm.position.set(-0.24, 0.16, 0.02);
    lArm.rotation.set(-1.15, -0.5, 0.45);
    torso.add(lArm);
    const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.28, 8), matSuit);
    lUpper.position.y = -0.14;
    lArm.add(lUpper);

    const lFore = new THREE.Group();
    lFore.position.set(0, -0.28, 0);
    lFore.rotation.set(-0.75, 0.4, -0.3);
    lArm.add(lFore);
    const lForeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.26, 8), matSuit);
    lForeMesh.position.y = -0.13;
    lFore.add(lForeMesh);

    // Hips & Legs (wide dynamic combat stance: right leg forward, left leg braced back)
    const hips = new THREE.Group();
    hips.position.set(0, 0.88, 0);
    root.add(hips);
    hips.add(HeroOperative.createTailcoats());

    // Right Leg (bent forward knee)
    const rLeg = new THREE.Group();
    rLeg.position.set(0.16, 0, 0.05);
    rLeg.rotation.set(-0.35, -0.1, -0.15);
    hips.add(rLeg);
    const rThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.42, 8), matSuit);
    rThigh.position.y = -0.21;
    rLeg.add(rThigh);

    const rShinGroup = new THREE.Group();
    rShinGroup.position.set(0, -0.42, 0);
    rShinGroup.rotation.set(0.65, 0, 0);
    rLeg.add(rShinGroup);
    const rShin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.42, 8), matBoots);
    rShin.position.y = -0.21;
    rShinGroup.add(rShin);

    // Left Leg (braced back)
    const lLeg = new THREE.Group();
    lLeg.position.set(-0.16, 0, -0.05);
    lLeg.rotation.set(0.45, 0.15, 0.2);
    hips.add(lLeg);
    const lThigh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.44, 8), matSuit);
    lThigh.position.y = -0.22;
    lLeg.add(lThigh);

    const lShinGroup = new THREE.Group();
    lShinGroup.position.set(0, -0.44, 0);
    lShinGroup.rotation.set(0.4, 0, 0);
    lLeg.add(lShinGroup);
    const lShin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.42, 8), matBoots);
    lShin.position.y = -0.21;
    lShinGroup.add(lShin);

    return root;
  }
}
