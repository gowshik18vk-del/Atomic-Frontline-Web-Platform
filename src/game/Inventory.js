// Tactical Player Inventory & Medical Supplies System for Atomic Frontline

export class Inventory {
  constructor(game) {
    this.game = game;
    this.supplies = {
      medkit: 1,
      bandage: 3,
      armor: 1,
    };
    this.caps = {
      medkit: 4,
      bandage: 10,
      armor: 5,
    };
    this.channeling = null; // { item, remaining, duration, name }
  }

  reset() {
    this.supplies = {
      medkit: 1,
      bandage: 3,
      armor: 1,
    };
    this.cancelChanneling('RESET');
    // Refresh the quick-slot widgets too: otherwise a rematch shows the previous match's ending counts (e.g. 0/0)
    // until the first add()/finishUse(), even though the player is holding 1 medkit / 3 bandages again.
    this.game.hud?.updateInventory?.(this.supplies);
  }

  get(type) {
    return this.supplies[type] || 0;
  }

  add(type, count = 1) {
    if (!this.supplies[type] && this.supplies[type] !== 0) this.supplies[type] = 0;
    const max = this.caps[type] || 10;
    const added = Math.min(count, Math.max(0, max - this.supplies[type]));
    this.supplies[type] += added;
    this.game.hud?.updateInventory?.(this.supplies);
    return added;
  }

  canUse(type) {
    const p = this.game.player;
    if (!p || !p.alive || !this.game.started) return { ok: false, reason: 'NOT IN COMBAT' };
    if (this.channeling) return { ok: false, reason: 'ALREADY HEALING' };
    if (!this.supplies[type] || this.supplies[type] <= 0) return { ok: false, reason: `NO ${type.toUpperCase()} AVAILABLE` };

    if (type === 'medkit') {
      if (p.health >= p.maxHealth) return { ok: false, reason: 'HEALTH ALREADY FULL (200 HP)' };
    } else if (type === 'bandage') {
      if (p.health >= 150) return { ok: false, reason: 'BANDAGES ONLY HEAL UP TO 150 HP' };
    } else if (type === 'armor') {
      const curArmor = p.armor || 0;
      if (curArmor >= 100) return { ok: false, reason: 'ARMOR PLATES FULL (100 AP)' };
    }
    return { ok: true };
  }

  startUse(type) {
    const check = this.canUse(type);
    if (!check.ok) {
      this.game.hud?.prompt(check.reason);
      setTimeout(() => this.game.hud?.prompt(''), 1400);
      return false;
    }

    const durations = {
      medkit: 4.2,
      bandage: 2.0,
      armor: 2.5,
    };
    const names = {
      medkit: 'FIELD MEDKIT',
      bandage: 'TACTICAL BANDAGE',
      armor: 'ARMOR PLATE',
    };

    const duration = durations[type] || 3.0;
    this.channeling = {
      type,
      name: names[type] || type.toUpperCase(),
      duration,
      remaining: duration,
    };

    this.game.audio?.click('cloth', null, 1.3);
    this.game.hud?.setChanneling?.(true, this.channeling.name, 0, duration);
    return true;
  }

  cancelChanneling(reason = 'ACTION CANCELLED') {
    if (!this.channeling) return;
    this.channeling = null;
    this.game.hud?.setChanneling?.(false);
    if (reason && reason !== 'RESET') {
      this.game.hud?.prompt(reason);
      setTimeout(() => this.game.hud?.prompt(''), 1200);
    }
  }

  update(dt) {
    if (!this.channeling) return;
    const p = this.game.player;
    if (!p || !p.alive) {
      this.cancelChanneling('OPERATOR DOWN');
      return;
    }

    // Cancel if aggressively sprinting, sliding, or jumping. Input has no `command` object (the movement cmd is
    // local to Game.update), so the old inp.command?.jumpHeld was always undefined and never cancelled. Use the
    // real binding query and also check sliding, as the comment intends.
    const inp = this.game.input;
    if (p.sprinting || p.sliding || (inp && inp.is('jump') && !p.grounded)) {
      this.cancelChanneling('HEALING CANCELLED · MOVEMENT TOO FAST');
      return;
    }

    this.channeling.remaining -= dt;
    const elapsed = this.channeling.duration - this.channeling.remaining;
    const progress = Math.min(1, Math.max(0, elapsed / this.channeling.duration));

    this.game.hud?.setChanneling?.(true, this.channeling.name, progress, this.channeling.remaining);

    if (this.channeling.remaining <= 0) {
      this.finishUse();
    }
  }

  finishUse() {
    if (!this.channeling) return;
    const { type, name } = this.channeling;
    this.channeling = null;
    this.game.hud?.setChanneling?.(false);

    if (this.supplies[type] > 0) this.supplies[type]--;
    const p = this.game.player;

    if (type === 'medkit') {
      const healed = p.maxHealth - p.health;
      p.health = p.maxHealth;
      p.lastDamageTime = p.time;
      this.game.audio?.ui('medal');
      this.game.audio?.click('cloth', null, 0.9);
      this.game.hud?.prompt(`${name} APPLIED · FULL HEALTH RESTORED (+${Math.round(healed)} HP)`);
    } else if (type === 'bandage') {
      // Heal up to 150 but NEVER reduce health. Regen keeps running during the 2 s channel and can push health
      // above 150; the heal is clamped to >= 0 and added (not capped with min(150, ...), which would drag a
      // regen-buffed 190 HP back down to 150 and damage the player for using a bandage).
      const healAmount = Math.max(0, Math.min(35, 150 - p.health));
      p.health += healAmount;
      p.lastDamageTime = p.time;
      this.game.audio?.ui('medal');
      this.game.audio?.click('cloth', null, 1.0);
      this.game.hud?.prompt(`${name} APPLIED · +${Math.round(healAmount)} HP`);
    } else if (type === 'armor') {
      p.armor = Math.min(100, (p.armor || 0) + 50);
      this.game.audio?.ui('streak');
      this.game.hud?.prompt(`${name} EQUIPPED · +50 ARMOR PLATING`);
    }

    this.game.hud?.updateInventory?.(this.supplies);
    setTimeout(() => this.game.hud?.prompt(''), 1800);
  }
}
