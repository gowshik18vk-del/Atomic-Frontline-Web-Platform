import * as THREE from 'three';
import { init as recastInit, NavMeshQuery, Crowd, importNavMesh, exportNavMesh } from '@recast-navigation/core';
import { threeToSoloNavMesh } from '@recast-navigation/three';

/** Recast navmesh (generated at load from level geometry) + Detour crowd for bot movement. */
export class Navigation {
  static async create(level) {
    await recastInit();
    const nav = new Navigation(level);
    // Perf: load the baked navmesh (tools/perf/bake_nav.mjs) when the nav input geometry hash matches;
    // otherwise build at boot as before.
    if (!(await nav.loadBaked())) nav.build();
    return nav;
  }

  /** Hash of the navmesh input (rounded positions of level.navGeos), so a stale bake is never used. */
  inputHash() {
    let h = 0x811c9dc5;
    const mix = (v) => { h ^= v; h = Math.imul(h, 16777619); };
    for (const g of this.level.navGeos) {
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i++) mix(Math.round(p[i] * 100) | 0);
      mix(g.index ? g.index.count : -1);
    }
    return (h >>> 0).toString(16);
  }

  async loadBaked(url = './assets/nav/level') {
    const t0 = performance.now();
    try {
      const currentHash = this.inputHash();
      // 1. Check local session cache first for fast repeat loads
      try {
        const cachedRaw = sessionStorage.getItem('af_navmesh_' + currentHash);
        if (cachedRaw) {
          const bin = Uint8Array.from(atob(cachedRaw), (c) => c.charCodeAt(0));
          const { navMesh } = importNavMesh(bin);
          if (navMesh) {
            this._init(navMesh);
            this.buildTime = performance.now() - t0;
            this.baked = true;
            return true;
          }
        }
      } catch (_) {}

      // 2. Fetch pre-baked navmesh binary
      const res = await fetch(url + '.bin');
      if (res.ok) {
        const bin = new Uint8Array(await res.arrayBuffer());
        if (bin && bin.length > 0) {
          const { navMesh } = importNavMesh(bin);
          if (navMesh) {
            this._init(navMesh);
            this.buildTime = performance.now() - t0;
            this.baked = true;
            return true;
          }
        }
      }
      return false;
    } catch (e) { return false; }
  }

  /** For the bake tool: serialised navmesh + input hash. */
  exportBaked() { return { hash: this.inputHash(), bin: exportNavMesh(this.navMesh) }; }

  _init(navMesh) {
    this.navMesh = navMesh;
    this.query = new NavMeshQuery(navMesh);
    this.crowd = new Crowd(navMesh, { maxAgents: 24, maxAgentRadius: 0.6 });
    this.halfExtents = { x: 2, y: 3, z: 2 };
  }

  constructor(level) {
    this.level = level;
    this.terrainAgents = new Set();
  }

  build() {
    const meshes = this.level.navGeos.map((g) => new THREE.Mesh(g));
    const cs = 0.2, ch = 0.15;
    const t0 = performance.now();
    const { success, navMesh, error } = threeToSoloNavMesh(meshes, {
      cs, ch,
      walkableSlopeAngle: 45,
      walkableHeight: Math.ceil(1.7 / ch),
      walkableClimb: Math.floor(0.42 / ch),
      walkableRadius: Math.ceil(0.35 / cs),
      maxEdgeLen: 12 / cs,
      maxSimplificationError: 1.3,
      minRegionArea: 16,
      mergeRegionArea: 40,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
      bounds: [[-60, -1, -60], [60, 12, 60]],
    });
    if (!success) throw new Error('navmesh failed: ' + error);
    this._init(navMesh);
    this.buildTime = performance.now() - t0;
    console.info(`navmesh built in ${this.buildTime.toFixed(0)}ms`);
    try {
      const bin = exportNavMesh(navMesh);
      let s = '';
      for (let i = 0; i < bin.length; i += 0x8000) s += String.fromCharCode.apply(null, bin.subarray(i, i + 0x8000));
      sessionStorage.setItem('af_navmesh_' + this.inputHash(), btoa(s));
    } catch (_) {}
  }

  addAgent(pos) {
    if (this.level.activeMap !== 'dockyard') {
      const ag = new TerrainAgent(this.level, pos);
      this.terrainAgents.add(ag);
      return ag;
    }
    return this.crowd.addAgent(pos, {
      radius: 0.4, height: 1.8, maxAcceleration: 9, maxSpeed: 4.4, // human-like starts/stops/reversals
      collisionQueryRange: 2.5, pathOptimizationRange: 12, separationWeight: 1.5,
      updateFlags: 0x1 | 0x2 | 0x4 | 0x8 | 0x10, // anticipate turns, obstacle avoidance, separation, optimize vis, optimize topo
      obstacleAvoidanceType: 3,
    });
  }

  removeAgent(agent) {
    if (agent instanceof TerrainAgent) {
      this.terrainAgents.delete(agent);
      return;
    }
    this.crowd.removeAgent(agent);
  }

  update(dt) {
    const stepDt = Math.min(dt, 0.05);
    if (this.level.activeMap !== 'dockyard') {
      for (const ag of this.terrainAgents) ag.step(stepDt);
      return;
    }
    this.crowd.update(stepDt);
  }

  closest(p) {
    if (this.level.activeMap !== 'dockyard') {
      const g = this.level.sampleGround?.(p.x, p.z);
      return new THREE.Vector3(p.x, g ? Math.max(g.height, -0.4) : p.y, p.z);
    }
    const r = this.query.findClosestPoint({ x: p.x, y: p.y, z: p.z }, { halfExtents: this.halfExtents });
    if (!r.success) return null;
    return new THREE.Vector3(r.point.x, r.point.y, r.point.z);
  }

  randomPointAround(p, radius) {
    if (this.level.activeMap !== 'dockyard') {
      const ang = Math.random() * Math.PI * 2;
      const dist = (0.3 + Math.random() * 0.7) * radius;
      const x = p.x + Math.cos(ang) * dist;
      const z = p.z + Math.sin(ang) * dist;
      const g = this.level.sampleGround?.(x, z);
      if (g && g.height < -0.5) return null;
      return new THREE.Vector3(x, g ? g.height : p.y, z);
    }
    const near = this.query.findNearestPoly({ x: p.x, y: p.y, z: p.z }, { halfExtents: this.halfExtents });
    if (!near.success) return null;
    const r = this.query.findRandomPointAroundCircle({ x: p.x, y: p.y, z: p.z }, radius, { startRef: near.nearestRef });
    if (!r.success) return null;
    const v = new THREE.Vector3(r.randomPoint.x, r.randomPoint.y, r.randomPoint.z);
    if (Math.abs(v.y - p.y) > 3.5) return null;
    return v;
  }

  randomPatrolPoint(bot) {
    const pts = this.level.patrolPoints;
    // Prefer points not too close, with some randomness; weighted toward map centre & enemy side.
    for (let i = 0; i < 6; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      if (p.distanceTo(bot.position) > 8) return this.closest(p) ?? p.clone();
    }
    return null;
  }

  /** Debug mesh of the navmesh polygons. */
  debugMesh() {
    const [positions, indices] = this.navMesh.getDebugNavMesh();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true, transparent: true, opacity: 0.4 }));
    m.position.y = 0.05;
    return m;
  }
}

/**
 * Terrain-following crowd agent proxy for expanded open-world BR maps (Ashfall / Airdrop),
 * supporting target steering, direct strafe velocities, terrain height tracking, and obstacle avoidance.
 */
class TerrainAgent {
  constructor(level, pos) {
    this.level = level;
    this._pos = new THREE.Vector3(pos.x, pos.y, pos.z);
    this._vel = new THREE.Vector3();
    this._reqVel = new THREE.Vector3();
    this._target = null;
    this._velMode = false;
    this.maxSpeed = 4.4;
    this._rayDir = new THREE.Vector3();
    this._rayOrig = new THREE.Vector3();
    this._steerFlip = Math.random() < 0.5 ? 1 : -1;
    this._avoidTimer = Math.random() * 0.12;
    this._avoiding = false;
  }

  position() { return { x: this._pos.x, y: this._pos.y, z: this._pos.z }; }
  velocity() { return { x: this._vel.x, y: this._vel.y, z: this._vel.z }; }
  updateParameters(p) { if (p?.maxSpeed !== undefined) this.maxSpeed = p.maxSpeed; }
  teleport(p) { this._pos.set(p.x, p.y, p.z); this._vel.set(0, 0, 0); }

  requestMoveVelocity(v) {
    this._velMode = true;
    this._reqVel.set(v.x || 0, 0, v.z || 0);
  }

  requestMoveTarget(t) {
    this._velMode = false;
    this._target = new THREE.Vector3(t.x, t.y, t.z);
  }

  step(dt) {
    let wantX = 0, wantZ = 0;
    if (this._velMode) {
      wantX = this._reqVel.x;
      wantZ = this._reqVel.z;
    } else if (this._target) {
      const dx = this._target.x - this._pos.x;
      const dz = this._target.z - this._pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.6) {
        wantX = (dx / d) * this.maxSpeed;
        wantZ = (dz / d) * this.maxSpeed;
      }
    }
    const sp = Math.hypot(wantX, wantZ);
    if (sp > this.maxSpeed && sp > 1e-4) {
      wantX *= this.maxSpeed / sp;
      wantZ *= this.maxSpeed / sp;
    }
    // Obstacle avoidance raycast ahead at chest height (~8 Hz instead of every frame)
    this._avoidTimer -= dt;
    if (sp > 0.3 && this.level.game?.physics) {
      if (this._avoidTimer <= 0) {
        this._avoidTimer = 0.12;
        this._rayOrig.set(this._pos.x, this._pos.y + 1.0, this._pos.z);
        this._rayDir.set(wantX / sp, 0, wantZ / sp);
        const hit = this.level.game.physics.raycast(this._rayOrig, this._rayDir, 1.8, 1);
        this._avoiding = !!(hit && Math.abs(hit.normal.y) < 0.5);
      }
      if (this._avoiding) {
        const sx = -(wantZ / sp) * this._steerFlip;
        const sz = (wantX / sp) * this._steerFlip;
        wantX = sx * this.maxSpeed * 0.85;
        wantZ = sz * this.maxSpeed * 0.85;
      }
    } else {
      this._avoiding = false;
    }

    const k = 1 - Math.exp(-9 * dt);
    this._vel.x += (wantX - this._vel.x) * k;
    this._vel.z += (wantZ - this._vel.z) * k;

    const nx = this._pos.x + this._vel.x * dt;
    const nz = this._pos.z + this._vel.z * dt;
    const g = this.level.sampleGround?.(nx, nz);
    const groundY = g ? Math.max(g.height, -0.45) : 0;
    this._pos.set(nx, groundY, nz);
  }
}
