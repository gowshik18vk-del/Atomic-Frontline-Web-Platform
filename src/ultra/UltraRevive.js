/**
 * Atomic Frontline Ultra — Clash Squad knockdown & revival system.
 *
 * Ultra-only. In Clash Squad a lethal hit knocks the operator down instead of eliminating them.
 * A downed operator has 30 seconds of bleed-out. A friendly NPC who reaches them can revive
 * them with a 2 second channel. If nobody revives them in time they are eliminated.
 *
 * The standard edition never instantiates this system (`Game.ultraRevive` stays undefined), so
 * the original Clash Squad rules are byte-for-byte untouched.
 *
 * Design notes:
 *  - A downed operator keeps `alive === true` so the round does not end while someone can still be
 *    picked up, and so the kill feed / score are only settled once the operator is really out.
 *  - `downed === true` marks the knock-down. Everything that used to test `alive` to decide whether
 *    an actor is still fighting also tests `downed`, so a knocked operator never shoots or scores.
 *  - Damage on an already-downed operator is a "finish": it eliminates them immediately.
 */

export const REVIVE = Object.freeze({
  /** Seconds a downed operator survives before bleeding out. */
  DOWNTIME: 30,
  /** Seconds a rescuer must hold the revive to bring the operator back. */
  CHANNEL: 2,
  /** Metres a rescuer must be within to channel a revive. */
  RANGE: 2.8,
  /** Health restored on revive (operators have a 200 max). */
  HEALTH: 100,
  /** Armour restored on revive. */
  ARMOR: 50,
  /** M/s a downed operator can crawl. */
  CRAWL_SPEED: 0.85,
  /** Seconds of spawn protection granted after a revive. */
  PROTECT: 2.0,
});

export class UltraReviveSystem {
  constructor(game) {
    this.game = game;
    /** @type {Map<object, {actor:object, timer:number, rescuer:object|null, progress:number, attacker:object|null, info:object}>} */
    this.downed = new Map();
    /** Player-held revive channel (the player rescuing a downed squadmate). */
    this.playerChannel = 0;
    this.playerChannelTarget = null;
  }

  /** The downed rules only apply to the local Ultra Clash Squad match. */
  get enabled() {
    return !!this.game?.mode?.clashSquad;
  }

  isDowned(actor) {
    return !!actor && this.downed.has(actor);
  }

  get playerDowned() {
    return this.isDowned(this.game.player);
  }

  /** Remaining bleed-out seconds for a downed actor (0 when not downed). */
  timeLeft(actor) {
    const st = this.downed.get(actor);
    return st ? Math.max(0, st.timer) : 0;
  }

  /** Revive channel progress for a downed actor, 0..1. */
  progressOf(actor) {
    const st = this.downed.get(actor);
    return st ? st.progress : 0;
  }

  /** The actor currently being revived, if any. */
  rescuerOf(actor) {
    const st = this.downed.get(actor);
    return st ? st.rescuer : null;
  }

  /** All downed actors as an array (cheap; the list is tiny). */
  list() {
    return [...this.downed.values()];
  }

  /**
   * Turn a lethal hit into a knockdown.
   * Returns true when the system took over (the actor is now downed instead of dead).
   */
  knockDown(actor, attacker, info = {}) {
    if (!this.enabled) return false;
    if (!actor || this.downed.has(actor)) return false;
    if (actor.team === undefined || actor.team === null) return false;

    const state = {
      actor,
      attacker: attacker && attacker !== actor ? attacker : null,
      timer: REVIVE.DOWNTIME,
      rescuer: null,
      progress: 0,
      info: info || {},
    };
    this.downed.set(actor, state);

    actor.downed = true;
    actor.downedTimer = state.timer;
    actor.reviveProgress = 0;
    actor.health = 0;
    actor.velocity?.set?.(0, 0, 0);

    // The attacker stops moving to the target: there is nothing left to shoot at.
    if (state.attacker?.agent) {
      try { state.attacker.agent.requestMoveVelocity({ x: 0, y: 0, z: 0 }); } catch { /* ignore */ }
    }

    this.game.match?.onKnock?.(actor, state.attacker, info);

    if (actor === this.game.player) {
      this.game.hud?.setDowned?.(true);
      this.game.hud?.banner?.('YOU ARE DOWN', 'A SQUADMATE MUST REVIVE YOU', 2.6, 'enemy');
      this.game.audio?.ui?.('hurt');
    } else if (actor.team === this.game.player?.team) {
      this.game.hud?.banner?.('SQUADMATE DOWN', `${actor.name || 'OPERATOR'} NEEDS A REVIVE`, 2.2, 'enemy');
    }
    return true;
  }

  /**
   * Damage dealt to an already-downed operator finishes them immediately.
   * Returns true when the finish was handled here.
   */
  finish(actor, attacker, info = {}) {
    const st = this.downed.get(actor);
    if (!st) return false;
    this.downed.delete(actor);
    actor.downed = false;
    actor.downedTimer = 0;
    actor.reviveProgress = 0;
    actor.alive = false;
    actor.health = 0;
    actor.velocity?.set?.(0, 0, 0);

    if (this.playerChannelTarget === actor) {
      this.playerChannelTarget = null;
      this.playerChannel = 0;
    }

    const finalInfo = { ...info, type: info.type || 'execute' };
    this.game.match?.onKnockResolved?.(actor, attacker, finalInfo);
    this.game.onActorKilled(actor, attacker, finalInfo);
    return true;
  }

  /**
   * Advance a revive channel. Called every frame by a rescuer that is next to the target.
   * Returns true while the channel is running.
   */
  channelRevive(rescuer, target, dt) {
    const st = this.downed.get(target);
    if (!st || !rescuer || rescuer === target) return false;
    if (!rescuer.alive || rescuer.downed) return false;
    if (rescuer.team !== target.team) return false;
    if (rescuer.position.distanceTo(target.position) > REVIVE.RANGE) {
      this._cancelChannel(st);
      return false;
    }
    if (st.rescuer !== rescuer) {
      // A different rescuer takes over the channel from scratch.
      if (st.rescuer) this._cancelChannel(st);
      st.rescuer = rescuer;
      st.progress = 0;
    }
    st.progress += dt / REVIVE.CHANNEL;
    target.reviveProgress = st.progress;
    if (st.progress >= 1) {
      this.completeRevive(target);
      return false;
    }
    return true;
  }

  _cancelChannel(st) {
    if (!st) return;
    st.rescuer = null;
    st.progress = 0;
    if (st.actor) st.actor.reviveProgress = 0;
  }

  /** Bring a downed operator back on their feet. */
  completeRevive(target) {
    const st = this.downed.get(target);
    if (!st) return false;
    this.downed.delete(target);
    target.downed = false;
    target.downedTimer = 0;
    target.reviveProgress = 0;
    target.alive = true;
    target.health = Math.max(1, Math.min(target.maxHealth || 200, REVIVE.HEALTH));
    target.armor = Math.max(target.armor || 0, REVIVE.ARMOR);
    target.spawnProtect = Math.max(target.spawnProtect || 0, REVIVE.PROTECT);
    target.velocity?.set?.(0, 0, 0);
    // Ultra has no passive regeneration, so the restore above is the only health the operator gets.
    target.lastDamageTime = target.time ?? 0;

    if (target === this.game.player) {
      this.game.hud?.setDowned?.(false);
      this.game.hud?.banner?.('REVIVED', 'BACK IN THE FIGHT', 2.2, 'ally');
    } else {
      this.game.hud?.banner?.('REVIVED', `${target.name || 'OPERATOR'} IS BACK UP`, 2.0, 'ally');
    }
    this.game.audio?.ui?.('click');
    return true;
  }

  /**
   * Find the best downed squadmate a rescuer should go and pick up.
   * Returns null when there is nobody to revive.
   */
  findReviveTarget(rescuer) {
    if (!this.enabled || !rescuer || !rescuer.alive || rescuer.downed) return null;
    let best = null, bestD = Infinity;
    for (const st of this.downed.values()) {
      const a = st.actor;
      if (!a || !a.alive || a.downed === false) continue;
      if (a.team !== rescuer.team) continue;
      if (a === rescuer) continue;
      const d = rescuer.position.distanceTo(a.position);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }

  /** Per-frame tick: bleed-out clocks and channel validity. */
  update(dt) {
    if (this.downed.size === 0) {
      this.playerChannel = 0;
      this.playerChannelTarget = null;
      return;
    }
    const expired = [];
    for (const st of this.downed.values()) {
      const actor = st.actor;
      st.timer -= dt;
      if (actor) actor.downedTimer = Math.max(0, st.timer);

      // A rescuer that wandered off, died, or got knocked down loses the channel.
      if (st.rescuer) {
        const r = st.rescuer;
        const valid = r.alive && !r.downed && r.team === actor?.team
          && r.position.distanceTo(actor.position) <= REVIVE.RANGE;
        if (!valid) this._cancelChannel(st);
      }
      if (st.timer <= 0) expired.push(st);
    }

    for (const st of expired) {
      // Nobody reached them in time — they bleed out and are eliminated.
      this.finish(st.actor, st.attacker, { ...st.info, type: st.info?.type || 'bleedout' });
      const actor = st.actor;
      if (actor === this.game.player) {
        this.game.hud?.setDowned?.(false);
        this.game.hud?.banner?.('BLEED OUT', 'NO ONE COULD REVIVE YOU', 2.4, 'enemy');
      }
    }
  }

  /** Called when a match ends so stale downed state cannot leak into the next match. */
  reset() {
    for (const st of this.downed.values()) {
      st.actor.downed = false;
      st.actor.downedTimer = 0;
      st.actor.reviveProgress = 0;
    }
    this.downed.clear();
    this.playerChannel = 0;
    this.playerChannelTarget = null;
  }
}
