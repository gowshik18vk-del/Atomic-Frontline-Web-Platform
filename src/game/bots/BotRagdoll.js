import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { G, groups } from '../../core/Physics.js';

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * Articulated Rapier3D ragdoll (mattvb91/rapierjs-ragdoll spherical-joint pattern)
 * for Atomic Frontline NPCs. Spawns dynamic rigid bodies for torso, head, and limbs
 * connected via spherical joints so killed NPCs collapse physically against stairs, walls, and terrain.
 */
export class BotRagdoll {
  constructor(physics, rig, originPos, yaw, hitImpulse = null) {
    this.physics = physics;
    this.world = physics?.world;
    this.rig = rig;
    this.bodies = [];
    this.colliders = [];
    this.joints = [];
    this.links = [];
    this.alive = false;
    this.age = 0;

    if (!this.world || !rig?.pivots) return;
    this._spawn(originPos, yaw, hitImpulse);
  }

  _makeSegment(name, halfHeight, radius, mass, worldPos, worldQuat, pivot) {
    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(worldPos.x, worldPos.y, worldPos.z)
      .setRotation({ x: worldQuat.x, y: worldQuat.y, z: worldQuat.z, w: worldQuat.w })
      .setLinearDamping(1.1)
      .setAngularDamping(2.4);
    const body = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setMass(mass)
      .setFriction(0.75)
      .setRestitution(0.08)
      .setCollisionGroups(groups(G.DEBRIS, G.WORLD));
    const collider = this.world.createCollider(cd, body);
    this.bodies.push(body);
    this.colliders.push(collider);
    if (pivot) this.links.push({ name, body, pivot, halfHeight });
    return body;
  }

  _join(bA, bB, a1, a2) {
    const jd = RAPIER.JointData.spherical(
      { x: a1[0], y: a1[1], z: a1[2] },
      { x: a2[0], y: a2[1], z: a2[2] }
    );
    const j = this.world.createImpulseJoint(jd, bA, bB, true);
    this.joints.push(j);
  }

  _spawn(originPos, yaw, hitImpulse) {
    const p = this.rig.pivots;
    const baseQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const wp = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyQuaternion(baseQ).add(originPos);

    const torsoBody = this._makeSegment('torso', 0.20, 0.14, 28, wp(0, 1.24, 0), baseQ, p.torso);
    const headBody = this._makeSegment('head', 0.08, 0.10, 5, wp(0, 1.63, 0), baseQ, p.head);
    const thighLBody = this._makeSegment('thigh_l', 0.17, 0.075, 9, wp(-0.10, 0.69, 0), baseQ, p.thighL);
    const thighRBody = this._makeSegment('thigh_r', 0.17, 0.075, 9, wp(0.10, 0.69, 0), baseQ, p.thighR);
    const shinLBody = this._makeSegment('shin_l', 0.17, 0.06, 5, wp(-0.10, 0.30, 0), baseQ, p.shinL);
    const shinRBody = this._makeSegment('shin_r', 0.17, 0.06, 5, wp(0.10, 0.30, 0), baseQ, p.shinR);
    const armLBody = this._makeSegment('arm_l', 0.12, 0.05, 3.5, wp(-0.23, 1.25, 0), baseQ, p.armL);
    const armRBody = this._makeSegment('arm_r', 0.12, 0.05, 3.5, wp(0.23, 1.25, 0), baseQ, p.armR);

    this._join(torsoBody, headBody, [0, 0.24, 0], [0, -0.14, 0]);
    this._join(torsoBody, thighLBody, [-0.10, -0.26, 0], [0, 0.19, 0]);
    this._join(torsoBody, thighRBody, [0.10, -0.26, 0], [0, 0.19, 0]);
    this._join(thighLBody, shinLBody, [0, -0.19, 0], [0, 0.19, 0]);
    this._join(thighRBody, shinRBody, [0, -0.19, 0], [0, 0.19, 0]);
    this._join(torsoBody, armLBody, [-0.23, 0.16, 0], [0, 0.14, 0]);
    this._join(torsoBody, armRBody, [0.23, 0.16, 0], [0, 0.14, 0]);

    // Apply directional hit impulse to torso/head for realistic knockback
    const imp = hitImpulse || new THREE.Vector3(0, 1.2, -3.5).applyQuaternion(baseQ);
    torsoBody.applyImpulse({ x: imp.x * 16, y: Math.max(2, imp.y * 8), z: imp.z * 16 }, true);
    headBody.applyImpulse({ x: imp.x * 4, y: 1.5, z: imp.z * 4 }, true);
    this.alive = true;
  }

  /**
   * Sync visual pivots to the simulated Rapier rigid bodies.
   */
  sync(dt, rootObj) {
    if (!this.alive) return;
    this.age += dt;
    if (!this.bodies.length) return;

    // Position the root at the torso's world XZ and lowest ground reference, then orient torso
    const torsoLink = this.links[0];
    if (torsoLink && rootObj) {
      const t = torsoLink.body.translation();
      const r = torsoLink.body.rotation();
      _pos.set(t.x, t.y, t.z);
      _quat.set(r.x, r.y, r.z, r.w);
      rootObj.position.copy(_pos).add(new THREE.Vector3(0, -1.24, 0));
      rootObj.quaternion.copy(_quat);
    }
  }

  dispose() {
    if (!this.world) return;
    for (const j of this.joints) {
      try { this.world.removeImpulseJoint(j, true); } catch {}
    }
    for (const c of this.colliders) {
      try { this.world.removeCollider(c, true); } catch {}
    }
    for (const b of this.bodies) {
      try { this.world.removeRigidBody(b); } catch {}
    }
    this.joints.length = 0;
    this.colliders.length = 0;
    this.bodies.length = 0;
    this.links.length = 0;
    this.alive = false;
  }
}
