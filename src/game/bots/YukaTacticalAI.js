import * as YUKA from 'yuka';

/**
 * Yuka (Mugen87/yuka) tactical steering & squad-spacing layer for Atomic Frontline NPCs.
 * Blends smooth autonomous steering (Separation, Pursuit, Evade, Arrive) with Recast navmesh crowd movement.
 */
export class YukaSquadCoordinator {
  constructor() {
    this.manager = new YUKA.EntityManager();
    this.vehicles = new Map(); // bot -> YUKA.Vehicle
    this._list = [];
  }

  register(bot) {
    if (this.vehicles.has(bot)) return this.vehicles.get(bot);
    const v = new YUKA.Vehicle();
    v.maxSpeed = 4.5;
    v.maxForce = 12.0;
    v.boundingRadius = 0.55;
    v.neighborhoodRadius = 4.0;
    v.updateNeighborhood = true;

    const sep = new YUKA.SeparationBehavior();
    sep.weight = 1.65;
    v.steering.add(sep);

    const arrive = new YUKA.ArriveBehavior(new YUKA.Vector3(), 2.5, 0.25);
    arrive.weight = 0.9;
    arrive.active = false;
    v.steering.add(arrive);

    const pursuit = new YUKA.PursuitBehavior(new YUKA.Vehicle(), 0.35);
    pursuit.weight = 0.85;
    pursuit.active = false;
    v.steering.add(pursuit);

    const evade = new YUKA.EvadeBehavior(new YUKA.Vehicle(), 0.35);
    evade.weight = 1.1;
    evade.active = false;
    v.steering.add(evade);

    v._behaviors = { sep, arrive, pursuit, evade };
    v._evaderProxy = pursuit.evader;
    v._pursuerProxy = evade.pursuer;

    this.manager.add(v);
    this.vehicles.set(bot, v);
    this._list.push({ bot, v });
    return v;
  }

  unregister(bot) {
    const v = this.vehicles.get(bot);
    if (!v) return;
    this.manager.remove(v);
    this.vehicles.delete(bot);
    this._list = this._list.filter((e) => e.bot !== bot);
  }

  /**
   * Sync all active bot positions/velocities into Yuka and step the entity manager.
   */
  update(dt) {
    for (const { bot, v } of this._list) {
      if (!bot.alive) {
        v.active = false;
        continue;
      }
      v.active = true;
      v.position.set(bot.position.x, bot.position.y, bot.position.z);
      v.velocity.set(bot.velocity.x, 0, bot.velocity.z);
      const { arrive, pursuit, evade } = v._behaviors;
      arrive.active = false;
      pursuit.active = false;
      evade.active = false;

      if (bot.goal === 'engage' && bot.target?.alive) {
        const tp = bot.target.position;
        const tv = bot.target.velocity;
        if (bot.health < bot.maxHealth * 0.32 || bot.suppression > 0.7) {
          evade.active = true;
          v._pursuerProxy.position.set(tp.x, tp.y, tp.z);
          if (tv) v._pursuerProxy.velocity.set(tv.x, 0, tv.z);
        } else {
          pursuit.active = true;
          v._evaderProxy.position.set(tp.x, tp.y, tp.z);
          if (tv) v._evaderProxy.velocity.set(tv.x, 0, tv.z);
        }
      } else if (bot.moveTarget) {
        arrive.active = true;
        arrive.target.set(bot.moveTarget.x, bot.moveTarget.y, bot.moveTarget.z);
      }
    }
    this.manager.update(Math.min(dt, 0.05));
  }

  /**
   * Returns a horizontal steering offset (x, z) from Yuka's separation/pursuit/evade behaviors.
   */
  getSteeringOffset(bot, outVec) {
    const v = this.vehicles.get(bot);
    if (!v || !v.active) return outVec.set(0, 0, 0);
    outVec.set(v.velocity.x - bot.velocity.x, 0, v.velocity.z - bot.velocity.z);
    const len = outVec.length();
    if (len > 1.8) outVec.multiplyScalar(1.8 / len);
    return outVec;
  }
}
