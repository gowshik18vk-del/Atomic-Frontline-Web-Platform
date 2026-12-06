import * as THREE from 'three';
import { WEAPONS } from './weapons/WeaponDefs.js';
import { Weapon } from './weapons/Weapon.js';
import { isBattleRoyaleMap } from '../config/lobby.js';
import { ISLAND_ROADS } from '../world/RoadNetwork.js';
import { rigidLodTemplate } from '../render/Lod.js';

const RARITY_COLOR = {
  common: 0x6ee7ff,
  rare: 0x3b82f6,
  epic: 0xa855f7,
  legendary: 0xf59e0b,
};

const TIER_TABLES = {
  civilian: [
    { kind: 'weapon', weaponId: 'p226', rarity: 'common', w: 18 },
    { kind: 'weapon', weaponId: 'm1911', rarity: 'common', w: 14 },
    { kind: 'weapon', weaponId: 'mp5', rarity: 'rare', w: 18 },
    { kind: 'weapon', weaponId: 'm870', rarity: 'rare', w: 14 },
    { kind: 'weapon', weaponId: 'm4', rarity: 'epic', w: 10 },
    { kind: 'weapon', weaponId: 'ak', rarity: 'epic', w: 8 },
    { kind: 'ammo', amount: 60, rarity: 'common', w: 16 },
    { kind: 'bandage', amount: 2, rarity: 'common', w: 16 },
    { kind: 'armor', amount: 1, rarity: 'rare', w: 10 },
    { kind: 'medkit', amount: 1, rarity: 'epic', w: 7 },
    { kind: 'grenade', amount: 2, rarity: 'rare', w: 8 },
  ],
  industrial: [
    { kind: 'weapon', weaponId: 'mp5', rarity: 'rare', w: 14 },
    { kind: 'weapon', weaponId: 'm870', rarity: 'rare', w: 14 },
    { kind: 'weapon', weaponId: 'm4', rarity: 'epic', w: 18 },
    { kind: 'weapon', weaponId: 'ak', rarity: 'epic', w: 18 },
    { kind: 'weapon', weaponId: 'scar', rarity: 'epic', w: 10 },
    { kind: 'weapon', weaponId: 'rpk', rarity: 'legendary', w: 6 },
    { kind: 'ammo', amount: 90, rarity: 'common', w: 16 },
    { kind: 'armor', amount: 1, rarity: 'rare', w: 14 },
    { kind: 'medkit', amount: 1, rarity: 'epic', w: 9 },
    { kind: 'grenade', amount: 2, rarity: 'rare', w: 8 },
  ],
  military: [
    { kind: 'weapon', weaponId: 'm4', rarity: 'epic', w: 20 },
    { kind: 'weapon', weaponId: 'mcx', rarity: 'legendary', w: 10 },
    { kind: 'weapon', weaponId: 'ak', rarity: 'epic', w: 16 },
    { kind: 'weapon', weaponId: 'scar', rarity: 'epic', w: 14 },
    { kind: 'weapon', weaponId: 'vss', rarity: 'legendary', w: 10 },
    { kind: 'weapon', weaponId: 'rpk', rarity: 'legendary', w: 10 },
    { kind: 'weapon', weaponId: 'm24', rarity: 'legendary', w: 8 },
    { kind: 'ammo', amount: 90, rarity: 'common', w: 12 },
    { kind: 'armor', amount: 2, rarity: 'rare', w: 14 },
    { kind: 'medkit', amount: 1, rarity: 'epic', w: 10 },
    { kind: 'grenade', amount: 2, rarity: 'rare', w: 8 },
  ],
  sniper: [
    { kind: 'weapon', weaponId: 'm24', rarity: 'legendary', w: 26 },
    { kind: 'weapon', weaponId: 'awm', rarity: 'legendary', w: 18 },
    { kind: 'weapon', weaponId: 'mcx', rarity: 'legendary', w: 14 },
    { kind: 'weapon', weaponId: 'vss', rarity: 'legendary', w: 16 },
    { kind: 'weapon', weaponId: 'scar', rarity: 'epic', w: 16 },
    { kind: 'armor', amount: 2, rarity: 'rare', w: 12 },
    { kind: 'medkit', amount: 1, rarity: 'epic', w: 10 },
  ],
};

function pickWeighted(table) {
  let total = 0;
  for (const e of table) total += e.w;
  let r = Math.random() * total;
  for (const e of table) {
    r -= e.w;
    if (r <= 0) return e;
  }
  return table[0];
}

const RING_GEO = new THREE.RingGeometry(0.45, 0.68, 20);
RING_GEO.rotateX(-Math.PI / 2);
const GUN_BODY_GEO = new THREE.BoxGeometry(0.12, 0.14, 0.72);
const GUN_BARREL_GEO = new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8);
GUN_BARREL_GEO.rotateX(Math.PI / 2);
const BOX_ITEM_GEO = new THREE.BoxGeometry(0.42, 0.24, 0.34);
const CARE_CRATE_GEO = new THREE.BoxGeometry(1.5, 1.15, 1.5);
const CARE_CHUTE_GEO = new THREE.SphereGeometry(2.8, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
const CARE_FLARE_GEO = new THREE.CylinderGeometry(0.14, 0.48, 42, 10, 1, true);
CARE_FLARE_GEO.translate(0, 21, 0);

/**
 * Battle Royale In-Map Ground Loot & Periodic C-130 Care Packages.
 * All weapons, ammo, armor, medkits, and grenades live inside the map so both
 * the player and NPCs drop unarmed from the plane and scavenge gear on the ground.
 */
export class MapLoot {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;
    this.items = [];
    this.carePackages = [];
    this.group = new THREE.Group();
    this.group.name = 'BR_MapLoot';
    this.scene.add(this.group);

    this._ringMats = {};
    for (const [k, hex] of Object.entries(RARITY_COLOR)) {
      this._ringMats[k] = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
    }
    this._gunMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.42, metalness: 0.78 });
    this._ammoMat = new THREE.MeshStandardMaterial({ color: 0x4b5d3a, roughness: 0.6, metalness: 0.35 });
    this._medMat = new THREE.MeshStandardMaterial({ color: 0xd94136, roughness: 0.45, metalness: 0.15 });
    this._armorMat = new THREE.MeshStandardMaterial({ color: 0x2f5378, roughness: 0.48, metalness: 0.55 });
    this._careMat = new THREE.MeshStandardMaterial({ color: 0x8f2820, roughness: 0.52, metalness: 0.4 });
    this._chuteMat = new THREE.MeshStandardMaterial({ color: 0xdf9e38, roughness: 0.85, side: THREE.DoubleSide });
    this._flareMat = new THREE.MeshBasicMaterial({ color: 0xff4c24, transparent: true, opacity: 0.32, depthWrite: false });

    this._nextCareDrop = 35;
    this._careDropsSpawned = 0;
    this._promptActive = false;
    this._time = 0;
    this._gunTemplates = new Map();
  }

  _buildGunPickupMesh(wDef) {
    const modelKey = wDef?.model;
    const src = modelKey && this.game.gunModels?.src?.[modelKey];
    if (src) {
      let tpl = this._gunTemplates.get(modelKey);
      if (!tpl) {
        const simplified = rigidLodTemplate(src, 1200, 0.014, /^(SpareMagazine)$/).clone(true);
        simplified.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        const wrap = new THREE.Group();
        wrap.add(simplified);
        wrap.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(wrap);
        const sz = bb.getSize(new THREE.Vector3());
        const c = bb.getCenter(new THREE.Vector3());
        simplified.position.sub(c);
        const targetLen = wDef.pistol ? 0.44 : 0.86;
        const maxDim = Math.max(sz.x, sz.y, sz.z, 1e-4);
        wrap.scale.setScalar(targetLen / maxDim);
        tpl = wrap;
        this._gunTemplates.set(modelKey, tpl);
      }
      const inst = tpl.clone(true);
      inst.rotation.set(0.18, 0.35, 0.18);
      return inst;
    }
    const fallback = new THREE.Group();
    const body = new THREE.Mesh(GUN_BODY_GEO, this._gunMat);
    const barrel = new THREE.Mesh(GUN_BARREL_GEO, this._gunMat);
    barrel.position.set(0, 0.03, -0.45);
    fallback.add(body, barrel);
    fallback.rotation.z = 0.25;
    return fallback;
  }

  _buildSupplyMesh(kind) {
    const props = this.game.level?.props;
    if (kind === 'ammo' && props?.ammo?.parts?.length) {
      const grp = new THREE.Group();
      for (const p of props.ammo.parts) grp.add(new THREE.Mesh(p.geo, p.mat));
      const bb = new THREE.Box3().setFromObject(grp);
      const sz = bb.getSize(new THREE.Vector3());
      const c = bb.getCenter(new THREE.Vector3());
      for (const m of grp.children) m.position.sub(c);
      grp.scale.setScalar(0.52 / Math.max(sz.x, sz.y, sz.z, 1e-4));
      return grp;
    }
    const mat = kind === 'armor' ? this._armorMat : kind === 'ammo' ? this._ammoMat : this._medMat;
    return new THREE.Mesh(BOX_ITEM_GEO, mat);
  }

  populate(mapKey) {
    this.reset();
    if (!isBattleRoyaleMap(mapKey)) return;

    const lvl = this.game.level;
    const spots = [];
    if (mapKey === 'ashfall' && lvl.ashfallWorld) {
      spots.push(...lvl.ashfallWorld.lootSpots);
      // Add roadside & compound loot along highways so every drop zone has nearby weapons
      for (const rd of ISLAND_ROADS) {
        for (let i = 0; i < rd.pts.length - 1; i++) {
          const [ax, az] = rd.pts[i], [bx, bz] = rd.pts[i + 1];
          const mx = (ax + bx) * 0.5 + (Math.random() - 0.5) * 14;
          const mz = (az + bz) * 0.5 + (Math.random() - 0.5) * 14;
          const my = lvl.ashfallWorld.sampleHeight(mx, mz);
          if (my > -0.2) spots.push({ x: mx, y: my, z: mz, tier: i % 2 === 0 ? 'civilian' : 'industrial', region: 'HIGHWAY' });
        }
      }
    } else if (mapKey === 'airdrop' && lvl.airdropLootSpots) {
      spots.push(...lvl.airdropLootSpots);
    }

    // Spawn 1-2 items per spot, ensuring high weapon availability
    for (let idx = 0; idx < spots.length; idx++) {
      const sp = spots[idx];
      const table = TIER_TABLES[sp.tier] || TIER_TABLES.civilian;
      // Guarantee ~2/3 of spots have a firearm so all 50 NPCs + player always have guns nearby
      const forceGun = idx % 3 !== 1;
      let spec = pickWeighted(table);
      if (forceGun && spec.kind !== 'weapon') {
        const gunChoices = table.filter((e) => e.kind === 'weapon');
        spec = gunChoices[(Math.random() * gunChoices.length) | 0] || spec;
      }
      this.spawnItem(spec, new THREE.Vector3(sp.x, sp.y + 0.05, sp.z));

      // Pair gun spawns with an adjacent supply pickup (ammo/armor/med)
      if (spec.kind === 'weapon' && Math.random() < 0.65) {
        const subSpec = Math.random() < 0.45
          ? { kind: 'ammo', amount: 45, rarity: 'common' }
          : Math.random() < 0.6
            ? { kind: 'armor', amount: 1, rarity: 'rare' }
            : { kind: 'bandage', amount: 2, rarity: 'common' };
        const ang = Math.random() * Math.PI * 2;
        const sx = sp.x + Math.cos(ang) * 2.1;
        const sz = sp.z + Math.sin(ang) * 2.1;
        const sy = mapKey === 'ashfall' ? (lvl.ashfallWorld?.sampleHeight(sx, sz) ?? sp.y) : sp.y;
        this.spawnItem(subSpec, new THREE.Vector3(sx, sy + 0.05, sz));
      }
    }

    this._nextCareDrop = 32;
    this._careDropsSpawned = 0;
  }

  spawnItem(spec, pos, customWeapon = null) {
    const rarity = spec.rarity || 'common';
    const root = new THREE.Group();
    root.position.copy(pos);

    const ring = new THREE.Mesh(RING_GEO, this._ringMats[rarity] || this._ringMats.common);
    ring.position.y = 0.04;
    root.add(ring);

    const meshGrp = new THREE.Group();
    meshGrp.position.y = 0.42;
    const wDef = spec.kind === 'weapon' ? WEAPONS[spec.weaponId] : null;
    if (spec.kind === 'weapon') {
      meshGrp.add(this._buildGunPickupMesh(wDef));
    } else {
      meshGrp.add(this._buildSupplyMesh(spec.kind));
    }
    root.add(meshGrp);
    this.group.add(root);

    const item = {
      id: `${spec.kind}_${this.items.length}_${Math.random().toString(36).slice(2, 6)}`,
      kind: spec.kind,
      weaponId: spec.weaponId || null,
      loadout: spec.loadout || (wDef?.defaults ? { ...wDef.defaults } : {}),
      label: wDef ? wDef.name : spec.kind === 'ammo' ? `${spec.amount} ROUNDS` : spec.kind === 'armor' ? 'ARMOR PLATE' : spec.kind === 'medkit' ? 'FIELD MEDKIT' : spec.kind === 'grenade' ? 'FRAG GRENADE' : 'BANDAGE',
      cls: wDef?.cls || '',
      rarity,
      amount: spec.amount || 1,
      ammo: customWeapon ? customWeapon.ammo : (wDef ? wDef.mag : 0),
      reserve: customWeapon ? customWeapon.reserve : (wDef ? Math.min(wDef.reserve, wDef.mag * 2) : 0),
      pos: pos.clone(),
      root,
      meshGrp,
      ring,
      claimed: false,
      phase: Math.random() * Math.PI * 2,
    };
    this.items.push(item);
    return item;
  }

  spawnCarePackage() {
    const zc = this.game.zoneCircle;
    const cx = zc?.active ? zc.center.x : 110;
    const cz = zc?.active ? zc.center.y : 0;
    const rad = zc?.active ? Math.max(25, zc.currentRadius * 0.55) : 180;
    const ang = Math.random() * Math.PI * 2;
    const r = Math.random() * rad;
    const tx = cx + Math.cos(ang) * r;
    const tz = cz + Math.sin(ang) * r;
    const groundY = this.game.level?.sampleGround?.(tx, tz)?.height ?? 0;

    const root = new THREE.Group();
    root.position.set(tx, Math.max(groundY + 140, 175), tz);
    const crateProp = this.game.level?.props?.crate;
    if (crateProp?.parts?.length) {
      const crateGrp = new THREE.Group();
      for (const p of crateProp.parts) {
        const m = new THREE.Mesh(p.geo, p.mat);
        m.castShadow = true;
        crateGrp.add(m);
      }
      const bb = new THREE.Box3().setFromObject(crateGrp);
      const sz = bb.getSize(new THREE.Vector3());
      const c = bb.getCenter(new THREE.Vector3());
      for (const m of crateGrp.children) m.position.sub(c);
      crateGrp.scale.setScalar(1.65 / Math.max(sz.x, sz.y, sz.z, 1e-4));
      root.add(crateGrp);
    } else {
      const crate = new THREE.Mesh(CARE_CRATE_GEO, this._careMat);
      crate.castShadow = true;
      root.add(crate);
    }

    const chute = new THREE.Mesh(CARE_CHUTE_GEO, this._chuteMat);
    chute.position.y = 4.2;
    root.add(chute);

    const flare = new THREE.Mesh(CARE_FLARE_GEO, this._flareMat);
    flare.visible = false;
    root.add(flare);

    this.group.add(root);

    const legendaries = ['mcx', 'awm', 'rpk', 'scar', 'vss'];
    const wid = legendaries[(Math.random() * legendaries.length) | 0];
    this.carePackages.push({
      root, chute, flare,
      x: tx, z: tz, groundY,
      landed: false,
      opened: false,
      weaponId: wid,
    });
    this.game.hud?.banner('AIRDROP INBOUND', 'LEGENDARY SUPPLY CARE PACKAGE DROPPING IN SAFE ZONE', 3.4, 'ally');
    this.game.audio?.ui('streak');
  }

  update(dt, player, interact) {
    if (!this.game.mode?.battleRoyale) return;
    this._time += dt;

    // Periodic Care Packages
    if (this._careDropsSpawned < 4) {
      this._nextCareDrop -= dt;
      if (this._nextCareDrop <= 0) {
        this._careDropsSpawned++;
        this._nextCareDrop = 70;
        this.spawnCarePackage();
      }
    }

    // Animate Care Packages descending
    for (const cp of this.carePackages) {
      if (!cp.landed) {
        cp.root.position.y -= 14 * dt;
        cp.root.rotation.y += 0.35 * dt;
        if (cp.root.position.y <= cp.groundY + 0.6) {
          cp.root.position.y = cp.groundY + 0.6;
          cp.landed = true;
          cp.chute.visible = false;
          cp.flare.visible = true;
          this.game.effects?.explosion?.(cp.root.position.clone());
        }
      }
    }

    // Bob/spin nearby ground loot items (only animate within 85m of player for GPU efficiency)
    const px = player.position.x, pz = player.position.z;
    let nearest = null;
    let nearestDist = 2.6;
    let nearestCare = null;
    let nearestCareDist = 3.4;

    for (const cp of this.carePackages) {
      if (!cp.landed || cp.opened) continue;
      const d = Math.hypot(cp.x - px, cp.z - pz);
      if (d < nearestCareDist && Math.abs(cp.groundY - player.position.y) < 3.5) {
        nearestCare = cp;
        nearestCareDist = d;
      }
    }

    const canLoot = player.alive && (!player.deploymentState || player.deploymentState === 'on-foot');
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.claimed) continue;
      const dx = it.pos.x - px, dz = it.pos.z - pz;
      const dSq = dx * dx + dz * dz;
      const inRange = dSq < 11025; // 105m visibility cull
      if (it.root.visible !== inRange) it.root.visible = inRange;
      if (dSq < 7225) { // 85m
        it.meshGrp.rotation.y += dt * 1.4;
        it.meshGrp.position.y = 0.42 + Math.sin(this._time * 2.5 + it.phase) * 0.08;
      }
      if (!canLoot || dSq > 9.0) continue;
      const d = Math.hypot(dx, it.pos.y - player.position.y, dz);
      // Auto-pickup supplies if player has room
      if (d < 1.85 && it.kind !== 'weapon') {
        if (this._tryAutoCollectSupply(it)) continue;
      }
      if (d < nearestDist) {
        nearest = it;
        nearestDist = d;
      }
    }

    if (nearestCare) {
      const wName = WEAPONS[nearestCare.weaponId]?.name || 'SUPPLY WEAPON';
      this.game.hud?.prompt(`<span class="interact">[F]</span> OPEN CARE PACKAGE · <b>${wName} + LEVEL-3 GEAR</b>`);
      this._promptActive = true;
      if (interact) this._openCarePackage(nearestCare);
    } else if (nearest) {
      if (nearest.kind === 'weapon') {
        const cur = this.game.currentWeapon;
        const verb = cur?.stats?.meleeOnly ? 'EQUIP' : (this.game.inventory?.filter((w) => !w.stats.meleeOnly).length < 2 ? 'PICK UP' : 'SWAP');
        this.game.hud?.prompt(`<span class="interact">[F]</span> ${verb} <b>${nearest.label}</b> (${nearest.cls})`);
        if (interact) this.playerPickup(nearest);
      } else {
        this.game.hud?.prompt(`<span class="interact">[F]</span> PICK UP <b>${nearest.label}</b>`);
        if (interact) this.playerPickup(nearest);
      }
      this._promptActive = true;
    } else if (this._promptActive) {
      this._promptActive = false;
      if (!this.game.lootDrops?._nearest) this.game.hud?.prompt('');
    }
  }

  _tryAutoCollectSupply(item) {
    const g = this.game;
    if (item.kind === 'ammo') {
      const guns = (g.inventory || []).filter((w) => !w.stats.meleeOnly);
      if (!guns.length) return false;
      let took = false;
      for (const w of guns) {
        const cap = w.stats?.reserve || 180;
        if (w.reserve < cap) {
          w.reserve = Math.min(cap, w.reserve + Math.ceil(item.amount / guns.length));
          took = true;
        }
      }
      if (took) {
        this._consume(item);
        g.audio?.ui('click');
        return true;
      }
      return false;
    }
    if (item.kind === 'grenade') {
      if (g.grenades >= 4) return false;
      g.grenades = Math.min(4, g.grenades + item.amount);
      this._consume(item);
      g.audio?.ui('click');
      return true;
    }
    if (item.kind === 'armor' || item.kind === 'medkit' || item.kind === 'bandage') {
      const added = g.inventorySystem?.add(item.kind, item.amount) || 0;
      if (added > 0) {
        this._consume(item);
        g.audio?.ui('click');
        return true;
      }
      return false;
    }
    return false;
  }

  playerPickup(item) {
    if (!item || item.claimed) return false;
    const g = this.game;
    if (item.kind === 'weapon') {
      const newW = new Weapon(item.weaponId, item.loadout || {}, g.player);
      g._wireWeapon(newW);
      newW.ammo = Math.min(newW.stats.mag, item.ammo || newW.stats.mag);
      newW.reserve = Math.min(newW.stats.reserve, item.reserve ?? newW.stats.mag * 2);

      // Build clean [gun1, gun2?, knife] inventory
      const guns = (g.inventory || []).filter((w) => !w.stats.meleeOnly);
      const knife = (g.inventory || []).find((w) => w.stats.meleeOnly) || (() => {
        const k = new Weapon('knife', {}, g.player);
        g._wireWeapon(k);
        return k;
      })();

      let replaced = null;
      if (guns.length < 2) {
        guns.push(newW);
        g.inventory = [...guns, knife];
        g.slot = guns.length - 1;
      } else {
        const replaceIdx = g.currentWeapon && !g.currentWeapon.stats.meleeOnly ? g.slot : 0;
        replaced = guns[replaceIdx];
        guns[replaceIdx] = newW;
        g.inventory = [...guns, knife];
        g.slot = replaceIdx;
      }

      g.currentWeapon = newW;
      g.player.weapon = newW;
      g.viewmodel.setWeapon(newW);
      newW.equip();
      g.audio?.ui('medal');
      g.hud?.prompt(`EQUIPPED ${newW.stats.name.toUpperCase()}`);
      g.clearPrompt(1500);

      const dropPos = item.pos.clone();
      this._consume(item);
      if (replaced && !replaced.stats.meleeOnly) {
        this.spawnItem({
          kind: 'weapon',
          weaponId: replaced.id,
          loadout: replaced.loadout,
          rarity: 'rare',
        }, dropPos, replaced);
      }
      return true;
    }
    return this._tryAutoCollectSupply(item);
  }

  _openCarePackage(cp) {
    if (!cp || cp.opened) return;
    cp.opened = true;
    cp.flare.visible = false;
    const g = this.game;
    g.inventorySystem?.add('medkit', 2);
    g.inventorySystem?.add('armor', 2);
    g.player.armor = Math.min(100, (g.player.armor || 0) + 100);
    g.grenades = Math.min(4, g.grenades + 2);
    const wid = cp.weaponId;
    const wDef = WEAPONS[wid];
    this.spawnItem({
      kind: 'weapon',
      weaponId: wid,
      loadout: wDef?.defaults || {},
      rarity: 'legendary',
    }, new THREE.Vector3(cp.x + 1.5, cp.groundY + 0.05, cp.z));
    g.audio?.ui('streak');
    g.hud?.prompt(`CARE PACKAGE LOOTED · +100 ARMOR · +2 MEDKITS · ${wDef?.name || wid.toUpperCase()} DROPPED`);
    g.clearPrompt(2500);
  }

  /** Find nearest unclaimed weapon pickup for an unarmed/upgrading bot. */
  nearestWeaponFor(pos, maxDist = 180) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.claimed || it.kind !== 'weapon') continue;
      const dx = it.pos.x - pos.x, dz = it.pos.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = it;
      }
    }
    return best;
  }

  botPickup(bot, item) {
    if (!item || item.claimed || !bot.alive) return false;
    if (item.kind === 'weapon') {
      const w = new Weapon(item.weaponId, item.loadout || {}, bot);
      w.laserOn = false;
      w.ammo = item.ammo || w.stats.mag;
      w.reserve = Math.max(w.stats.mag * 2, item.reserve || w.stats.mag * 2);
      bot.weapon = w;
      bot.hasGun = true;
      bot.model?.attachWeapon?.(bot);
      this._consume(item);
      return true;
    }
    if (item.kind === 'armor' && (bot.armor || 0) < 100) {
      bot.armor = Math.min(100, (bot.armor || 0) + 50);
      this._consume(item);
      return true;
    }
    if (item.kind === 'medkit' && bot.health < bot.maxHealth) {
      bot.health = bot.maxHealth;
      this._consume(item);
      return true;
    }
    return false;
  }

  _consume(item) {
    item.claimed = true;
    if (item.root.parent) item.root.parent.remove(item.root);
    const idx = this.items.indexOf(item);
    if (idx !== -1) this.items.splice(idx, 1);
  }

  reset() {
    for (const it of this.items) {
      if (it.root.parent) it.root.parent.remove(it.root);
    }
    this.items.length = 0;
    for (const cp of this.carePackages) {
      if (cp.root.parent) cp.root.parent.remove(cp.root);
    }
    this.carePackages.length = 0;
    this._promptActive = false;
    this._nextCareDrop = 35;
    this._careDropsSpawned = 0;
  }
}
