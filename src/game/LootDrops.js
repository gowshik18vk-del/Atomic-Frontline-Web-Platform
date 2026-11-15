import * as THREE from 'three';
export class LootDrops {
  constructor(game) {
    this.game = game;
    this.crates = [];
    this.materials = {
      shell: new THREE.MeshStandardMaterial({ color: 0x25392b, roughness: 0.58, metalness: 0.48 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xd39a3a, roughness: 0.38, metalness: 0.7 }),
      band: new THREE.MeshStandardMaterial({ color: 0xb63b2a, roughness: 0.48, metalness: 0.25 }),
      glow: new THREE.MeshBasicMaterial({ color: 0xffbd52, transparent: true, opacity: 0.28, depthWrite: false }),
    };
    this._nearest = null;
    this._prompt = false;
  }

  drop(position, source) {
    const root = new THREE.Group();
    root.name = 'EnemySupplyCrate';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.46, 0.58), this.materials.shell);
    body.position.y = 0.25;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    for (const z of [-0.22, 0.22]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.08), this.materials.band);
      stripe.position.set(0, 0.27, z);
      stripe.castShadow = true;
      root.add(stripe);
    }
    for (const x of [-0.34, 0.34]) {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.12), this.materials.trim);
      latch.position.set(x, 0.28, 0);
      root.add(latch);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.025, 6, 28), this.materials.glow);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.04;
    root.add(halo);
    root.position.copy(position);
    root.position.y += 0.3;
    this.game.renderer.scene.add(root);

    const link = this.game.physics.addDynamicBox(root, new THREE.Vector3(0.39, 0.23, 0.29), 18,
      { x: source.velocity?.x * 0.25 || 0, y: 1.6, z: source.velocity?.z * 0.25 || 0 },
      { x: 0.3, y: (Math.random() - 0.5) * 1.2, z: 0.2 });
    const roll = Math.random();
    const contents = {
      medkit: roll < 0.28 ? 1 : 0,
      bandage: roll >= 0.28 && roll < 0.68 ? 2 : roll >= 0.68 ? 1 : 0,
      ammo: Math.round(roll * 20) + 20,
    };
    this.crates.push({ root, link, halo, born: this.game.time, phase: Math.random() * Math.PI * 2, opening: 0, source, contents, claimed: false });
  }

  update(dt, player, interact) {
    let nearest = null, nearestDistance = 2.2;
    for (const crate of this.crates) {
      const distance = crate.root.position.distanceTo(player.position);
      if (distance < nearestDistance) { nearest = crate; nearestDistance = distance; }
      crate.phase += dt * 1.7;
      crate.halo.material.opacity = 0.18 + (Math.sin(crate.phase) * 0.5 + 0.5) * 0.22;
    }
    this._nearest = nearest;
    if (nearest) {
      this.game.hud.prompt('<span class="interact">[F]</span> OPEN ENEMY SUPPLY CRATE · <b>MEDICAL SUPPLIES + AMMO</b>');
      this._prompt = true;
      if (interact) this.collect(nearest, player);
    } else if (this._prompt) {
      this.game.hud.prompt('');
      this._prompt = false;
    }
  }

  collect(crate, player) {
    if (crate.claimed || !this.crates.includes(crate)) return;
    crate.claimed = true;
    const { medkit = 0, bandage = 0, ammo: ammoDrop = 0 } = crate.contents;
    this.game.supplies.medkit += medkit;
    this.game.supplies.bandage += bandage;
    let ammo = 0;
    for (const weapon of this.game.inventory) {
      const reserveCap = weapon.stats.reserve;
      const give = Math.min(Math.ceil(ammoDrop / this.game.inventory.length), Math.max(0, reserveCap - weapon.reserve));
      weapon.reserve += give;
      ammo += give;
    }
    crate.opening = 1;
    this.game.hud.prompt(`SUPPLY SECURED · ${medkit} MEDKIT · ${bandage} BANDAGE · +${ammo} AMMO`);
    this.game.audio?.ui('streak');
    setTimeout(() => this.game.hud?.prompt(''), 1500);
    this.remove(crate);
  }

  remove(crate) {
    this.game.physics.removeDynamic(crate.link);
    this.game.renderer.scene.remove(crate.root);
    this.crates.splice(this.crates.indexOf(crate), 1);
  }

  reset() {
    for (const crate of [...this.crates]) this.remove(crate);
    this._nearest = null;
  }
}
