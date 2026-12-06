import * as THREE from 'three';

// Crates only despawn when the PLAYER loots them, but bots fight each other too: every kill adds a
// crate built from 8 fresh geometries plus a permanent rigid body, and nothing ever removes it. A
// 30-operator match therefore accreted hundreds of crates -> hundreds of extra draw calls, shadow
// casters and physics colliders, and the frame rate decayed the longer the match ran (measured:
// 58 -> 43 fps in 2 minutes, +67 GPU geometries). Give unlooted crates the same lifecycle ground
// loot has everywhere else in the genre: a generous lifetime, a hard cap, and a shrink-out.
const MAX_CRATES = 16;          // hard cap; the oldest far-from-player crate is recycled beyond this
const CRATE_LIFETIME_S = 90;    // unlooted crates despawn after 90 s
const DESPAWN_SHRINK_S = 1.2;   // visual shrink-out so removal never pops

// Every crate is identical, so share ONE set of geometries for all of them. Building them per crate
// cost ~8 GPU geometries per kill and was the single largest leak in long matches.
const CRATE_GEO = {
  body: new THREE.BoxGeometry(0.82, 0.42, 0.58),
  stripe: new THREE.BoxGeometry(0.84, 0.08, 0.08),
  lid: new THREE.BoxGeometry(0.84, 0.1, 0.6),
  latch: new THREE.BoxGeometry(0.08, 0.12, 0.08),
};
const BEACON_GEO = (() => {
  const g = new THREE.CylinderGeometry(0.06, 0.22, 6.0, 12, 1, true);
  g.translate(0, 3.0, 0);
  return g;
})();
const HALO_GEO = new THREE.RingGeometry(0.5, 0.8, 24);

export class LootDrops {
  constructor(game) {
    this.game = game;
    this.crates = [];
    this.materials = {
      shell: new THREE.MeshStandardMaterial({ color: 0x223026, roughness: 0.6, metalness: 0.45 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xd4a034, roughness: 0.35, metalness: 0.75 }),
      lid: new THREE.MeshStandardMaterial({ color: 0x1d2720, roughness: 0.55, metalness: 0.5 }),
      band: new THREE.MeshStandardMaterial({ color: 0xc83a28, roughness: 0.45, metalness: 0.2 }),
      beacon: new THREE.MeshBasicMaterial({ color: 0xffd152, transparent: true, opacity: 0.35, depthWrite: false }),
      halo: new THREE.MeshBasicMaterial({ color: 0xffba24, transparent: true, opacity: 0.25, depthWrite: false }),
    };
    this._nearest = null;
    this._prompt = false;
    this.activeCrate = null;
  }

  drop(position, source) {
    const root = new THREE.Group();
    root.name = 'EnemySupplyCrate';

    // Base chest
    const body = new THREE.Mesh(CRATE_GEO.body, this.materials.shell);
    body.position.y = 0.21;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Decorative hazard bands
    for (const z of [-0.22, 0.22]) {
      const stripe = new THREE.Mesh(CRATE_GEO.stripe, this.materials.band);
      stripe.position.set(0, 0.25, z);
      root.add(stripe);
    }

    // Hinged Lid group
    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.42, -0.28); // Pivot at back edge
    const lidMesh = new THREE.Mesh(CRATE_GEO.lid, this.materials.lid);
    lidMesh.position.set(0, 0.05, 0.28);
    lidMesh.castShadow = true;
    lidGroup.add(lidMesh);

    // Gold latches on lid
    for (const x of [-0.32, 0.32]) {
      const latch = new THREE.Mesh(CRATE_GEO.latch, this.materials.trim);
      latch.position.set(x, 0.04, 0.58);
      lidGroup.add(latch);
    }
    root.add(lidGroup);

    // Vertical beacon light pillar
    const beacon = new THREE.Mesh(BEACON_GEO, this.materials.beacon);
    root.add(beacon);

    // Ground pulse halo
    const halo = new THREE.Mesh(HALO_GEO, this.materials.halo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.03;
    root.add(halo);

    root.position.copy(position);
    root.position.y += 0.3;
    this.game.renderer.scene.add(root);

    const link = this.game.physics.addDynamicBox(root, new THREE.Vector3(0.41, 0.26, 0.3), 18,
      { x: source?.velocity?.x * 0.25 || 0, y: 1.8, z: source?.velocity?.z * 0.25 || 0 },
      { x: 0.2, y: (Math.random() - 0.5) * 1.0, z: 0.1 });

    const roll = Math.random();
    const hasGun = source?.weapon && !source.weapon.stats?.meleeOnly;
    const contents = {
      weapon: hasGun ? source.weapon.id : null,
      weaponName: hasGun ? source.weapon.stats.name : null,
      weaponLoadout: hasGun ? source.weapon.loadout : null,
      medkit: roll < 0.35 ? 1 : 0,
      bandage: roll >= 0.35 && roll < 0.75 ? 2 : 1,
      armor: roll > 0.6 ? 1 : 0,
      ammo: Math.round(roll * 30) + 30,
      grenade: roll < 0.25 ? 1 : 0,
    };

    const crateObj = {
      root,
      lidGroup,
      beacon,
      halo,
      link,
      born: this.game.time,
      phase: Math.random() * Math.PI * 2,
      opening: 0,
      opened: false,
      contents,
      empty: false,
    };

    this.crates.push(crateObj);

    // Hard cap: recycle the oldest crates first, but never one the player has a loot drawer open on,
    // and prefer ones far away so a crate the player is walking towards is not yanked away.
    while (this.crates.length > MAX_CRATES) {
      let victim = -1, fallback = -1;
      for (let i = 0; i < this.crates.length; i++) {
        const c = this.crates[i];
        if (c === this.activeCrate) continue;
        if (fallback === -1) fallback = i;
        if (c.root.position.distanceTo(this.game.player.position) > 15) { victim = i; break; }
      }
      if (victim === -1) victim = fallback;
      if (victim === -1) break; // every remaining crate is open in the loot drawer (cannot happen at cap 24)
      this.remove(this.crates[victim]);
    }
    return crateObj;
  }

  update(dt, player, interact) {
    let nearest = null, nearestDist = 2.6;
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const crate = this.crates[i];
      const dist = crate.root.position.distanceTo(player.position);
      // Skip emptied crates: they linger 15 s after looting, and selecting one as "nearest" blocked the prompt /
      // interact for a full crate just behind it.
      if (!crate.empty && dist < nearestDist) {
        nearest = crate;
        nearestDist = dist;
      }

      // Unlooted crates despawn after their lifetime (shrink-out so it never pops). The crate with an
      // open loot drawer is exempt: the player is actively using it and looting restarts nothing.
      const age = this.game.time - crate.born;
      const remain = CRATE_LIFETIME_S - age;
      if (crate !== this.activeCrate && remain <= 0) {
        this.remove(crate);
        continue;
      }
      if (crate !== this.activeCrate && remain < DESPAWN_SHRINK_S) {
        crate.root.scale.setScalar(Math.max(0.02, remain / DESPAWN_SHRINK_S));
      } else if (crate.root.scale.x < 1) {
        crate.root.scale.setScalar(1); // drawer opened mid-shrink: put the crate back to full size
      }

      crate.phase += dt * 2.2;
      crate.halo.material.opacity = 0.15 + (Math.sin(crate.phase) * 0.5 + 0.5) * 0.25;

      // Animate lid opening smoothly
      if (crate.opened && crate.opening < 1.0) {
        crate.opening = Math.min(1.0, crate.opening + dt * 3.5);
        crate.lidGroup.rotation.x = -crate.opening * (Math.PI * 0.65);
      }
    }

    this._nearest = nearest;
    if (nearest && !nearest.empty) {
      this.game.hud?.prompt('<span class="interact">[F]</span> OPEN ENEMY SUPPLY CRATE · <b>ITEMS INSIDE</b>');
      this._prompt = true;
      if (interact) {
        this.openLootWindow(nearest);
      }
    } else if (this._prompt) {
      this.game.hud?.prompt('');
      this._prompt = false;
    }
  }

  openLootWindow(crate) {
    if (!crate || crate.empty) return;
    this.activeCrate = crate;
    crate.opened = true;
    crate.beacon.visible = false;
    this.game.audio?.click('cloth', null, 1.4);
    this.game.hud?.showLootDrawer?.(crate.contents, (action, itemKey) => {
      if (action === 'take_all') {
        this.lootAll(crate);
      } else if (action === 'take_item') {
        this.lootSingle(crate, itemKey);
      }
    });
  }

  lootAll(crate) {
    if (!crate || crate.empty) return;
    const { medkit = 0, bandage = 0, armor = 0, ammo = 0, grenade = 0, weapon, weaponName } = crate.contents;

    if (medkit > 0) this.game.inventorySystem?.add('medkit', medkit);
    if (bandage > 0) this.game.inventorySystem?.add('bandage', bandage);
    if (armor > 0) this.game.inventorySystem?.add('armor', armor);
    if (grenade > 0) this.game.grenades = Math.min(4, this.game.grenades + grenade);

    let ammoGained = 0;
    const guns = (this.game.inventory || []).filter((w) => !w.stats.meleeOnly);
    for (const w of guns) {
      const cap = w.stats?.reserve || 120;
      const give = Math.min(Math.ceil(ammo / Math.max(1, guns.length)), Math.max(0, cap - w.reserve));
      w.reserve += give;
      ammoGained += give;
    }

    if (weapon && this.game.mapLoot && guns.length < 2) {
      this.game.mapLoot.playerPickup({
        kind: 'weapon',
        weaponId: weapon,
        loadout: crate.contents.weaponLoadout || {},
        ammo: 30,
        reserve: 60,
        pos: crate.root.position.clone(),
        claimed: false,
        root: new THREE.Group(),
      });
    }

    crate.contents = { empty: true };
    crate.empty = true;

    this.game.audio?.ui('streak');
    this.game.hud?.prompt(`CRATE LOOTED · +${medkit} MEDKIT · +${bandage} BANDAGE · +${ammoGained} AMMO${weaponName ? ` · ${weaponName}` : ''}`);
    this.game.hud?.closeLootDrawer?.();
    this.game.clearPrompt(1800);

    // Auto cleanup after 15 seconds
    setTimeout(() => {
      if (this.crates.includes(crate)) this.remove(crate);
    }, 15000);
  }

  lootSingle(crate, itemKey) {
    if (itemKey === 'weapon' && crate.contents.weapon) {
      const wid = crate.contents.weapon;
      if (this.game.mapLoot) {
        this.game.mapLoot.playerPickup({
          kind: 'weapon',
          weaponId: wid,
          loadout: crate.contents.weaponLoadout || {},
          ammo: 30,
          reserve: 60,
          pos: crate.root.position.clone(),
          claimed: false,
          root: new THREE.Group(),
        });
      }
      delete crate.contents.weapon;
      delete crate.contents.weaponName;
      const remainingKeys = Object.keys(crate.contents).filter((k) => crate.contents[k] > 0);
      if (remainingKeys.length === 0) {
        crate.empty = true;
        this.game.hud?.closeLootDrawer?.();
      } else {
        this.game.hud?.updateLootDrawer?.(crate.contents);
      }
      return;
    }
    if (!crate.contents[itemKey]) return;
    const count = crate.contents[itemKey];

    if (itemKey === 'medkit' || itemKey === 'bandage' || itemKey === 'armor') {
      this.game.inventorySystem?.add(itemKey, count);
      this.game.audio?.ui('medal');
      this.game.hud?.prompt(`COLLECTED ${count} ${itemKey.toUpperCase()}`);
    } else if (itemKey === 'ammo') {
      // Cap each weapon at its reserve limit, exactly like lootAll. The old unconditional add let repeated crates
      // push reserve far past the weapon's designed cap (and over-granted on odd counts).
      const len = this.game.inventory?.length || 1;
      for (const w of this.game.inventory || []) {
        const cap = w.stats?.reserve || 120;
        w.reserve += Math.min(Math.ceil(count / len), Math.max(0, cap - w.reserve));
      }
      this.game.audio?.ui('medal');
      this.game.hud?.prompt(`COLLECTED +${count} AMMO`);
    } else if (itemKey === 'grenade') {
      this.game.grenades = Math.min(4, this.game.grenades + count);
      this.game.hud?.prompt(`COLLECTED +${count} FRAG GRENADE`);
    }

    delete crate.contents[itemKey];

    // Check if crate is now empty
    const remainingKeys = Object.keys(crate.contents).filter(k => k !== 'weapon' && k !== 'weaponName' && crate.contents[k] > 0);
    if (remainingKeys.length === 0) {
      crate.empty = true;
      this.game.hud?.closeLootDrawer?.();
    } else {
      this.game.hud?.updateLootDrawer?.(crate.contents);
    }
  }

  _destroy(crate) {
    if (crate.link) this.game.physics.removeDynamic(crate.link);
    if (crate.root) {
      this.game.renderer.scene.remove(crate.root);
      // NOTE: do NOT dispose geometries here. Every crate now shares the module-level CRATE_GEO set
      // (identical for all crates), so disposing one crate's geometry would corrupt every other crate
      // still in the scene. Materials were always shared and must not be disposed either.
    }
  }

  remove(crate) {
    this._destroy(crate);
    const idx = this.crates.indexOf(crate);
    if (idx !== -1) this.crates.splice(idx, 1);
  }

  reset() {
    for (const crate of this.crates) this._destroy(crate);
    this.crates.length = 0;
    this.activeCrate = null;
    this._prompt = false;
  }
}
