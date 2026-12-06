import * as THREE from 'three';

/**
 * Battle Royale Safe Zone & Shrinking Storm System for Atomic Frontline.
 * Handles zone phases, shrinking ring calculations, damage ticks outside circle,
 * and 3D visual storm barrier in the world.
 */
export class ZoneCircle {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.center = new THREE.Vector2(110, 0); // Center of Airdrop Warzone
    this.nextCenter = new THREE.Vector2(110, 0);
    this.currentRadius = 160; // Initial radius in meters
    this.targetRadius = 160;
    this.initialRadius = 160;
    this.phase = 0;
    this.phaseTimer = 0;
    this.phaseDuration = 60;
    this.isShrinking = false;
    this.dps = 4; // damage per second outside circle
    this.damageAccum = 0;

    // 3D Visual Storm Barrier Cylinder
    this.barrierGroup = new THREE.Group();
    this.barrierGroup.name = 'BR_StormBarrier';
    this._buildBarrierMesh();
  }

  _buildBarrierMesh() {
    // Translucent glowing electric storm wall
    const radius = 160;
    const height = 45;
    const geo = new THREE.CylinderGeometry(radius, radius, height, 48, 1, true);
    geo.translate(0, height / 2, 0);

    const mat = new THREE.MeshBasicMaterial({
      color: 0x00d4ff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.barrierMesh = new THREE.Mesh(geo, mat);
    this.barrierGroup.add(this.barrierMesh);

    // Glowing ground ring
    const ringGeo = new THREE.RingGeometry(radius - 0.4, radius + 0.4, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    });
    this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
    this.ringMesh.position.y = 0.1;
    this.barrierGroup.add(this.ringMesh);

    this.barrierGroup.position.set(this.center.x, 0, this.center.y);
    this.barrierGroup.visible = false;
    this.game.renderer.scene.add(this.barrierGroup);
  }

  start(mapCenter = new THREE.Vector2(110, 0), initialRadius = 160) {
    this.active = true;
    this.center.copy(mapCenter);
    this.nextCenter.copy(mapCenter);
    this.currentRadius = initialRadius;
    this.initialRadius = initialRadius;
    this._scaleBase = initialRadius;
    // Phase 1 collapses to ~68% of initialRadius (110m on 160m map, 380m on 560m map).
    this.targetRadius = Math.round(initialRadius * 0.6875);
    this.phase = 1;
    this.phaseDuration = 45;
    this.phaseTimer = this.phaseDuration;
    this.isShrinking = false;
    this.dps = 5;
    this.barrierGroup.visible = true;
    this.updateMesh();

    this.game.hud?.setZoneState?.({
      phase: this.phase,
      timer: this.phaseTimer,
      isShrinking: false,
      radius: this.currentRadius,
    });
  }

  stop() {
    this.active = false;
    this.barrierGroup.visible = false;
  }

  update(dt) {
    if (!this.active || !this.game.started) return;

    this.phaseTimer -= dt;

    if (this.isShrinking) {
      // Smoothly shrink radius and interpolate center towards next center
      const progress = Math.min(1, Math.max(0, 1 - (this.phaseTimer / this.phaseDuration)));
      this.currentRadius = THREE.MathUtils.lerp(this.initialRadius, this.targetRadius, progress);
      this.center.lerpVectors(this.center, this.nextCenter, 0.05 * dt);

      if (this.phaseTimer <= 0) {
        // Shrinking finished, enter waiting period before next collapse
        this.isShrinking = false;
        this.phase++;
        this.setupNextPhase();
      }
    } else {
      // Waiting countdown before storm starts collapsing
      if (this.phaseTimer <= 0) {
        this.startShrinking();
      }
    }

    this.updateMesh();
    this.checkPlayerDamage(dt);
    this.checkBotDamage(dt);

    this.game.hud?.setZoneState?.({
      phase: this.phase,
      timer: Math.max(0, Math.ceil(this.phaseTimer)),
      isShrinking: this.isShrinking,
      radius: this.currentRadius,
      nextRadius: this.targetRadius,
    });
  }

  setupNextPhase() {
    const k = (this._scaleBase || 160) / 160;
    const phases = [
      { radius: Math.round(110 * k), wait: 40, shrinkTime: 35, dps: 5 },
      { radius: Math.round(65 * k),  wait: 35, shrinkTime: 30, dps: 8 },
      { radius: Math.round(32 * k),  wait: 25, shrinkTime: 25, dps: 12 },
      { radius: Math.round(12 * k),  wait: 20, shrinkTime: 20, dps: 18 },
    ];

    const idx = Math.min(phases.length - 1, this.phase - 1);
    const conf = phases[idx];

    this.phaseDuration = conf.wait;
    this.phaseTimer = conf.wait;
    this.targetRadius = conf.radius;
    this.dps = conf.dps;

    // Pick a new safe center inside the current circle
    const maxOffset = (this.currentRadius - this.targetRadius) * 0.45;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * maxOffset;
    this.nextCenter.set(
      this.center.x + Math.cos(ang) * dist,
      this.center.y + Math.sin(ang) * dist
    );

    this.game.hud?.banner(`SAFE ZONE DESIGNATED`, `NEW SAFE PERIMETER LOCATED · COLLAPSE IN ${conf.wait}s`, 3.0, 'ally');
    this.game.audio?.ui('streak');
  }

  startShrinking() {
    this.isShrinking = true;
    this.initialRadius = this.currentRadius;
    const shrinkDurations = [35, 30, 25, 20];
    const duration = shrinkDurations[Math.min(shrinkDurations.length - 1, this.phase - 1)] || 30;
    this.phaseDuration = duration;
    this.phaseTimer = duration;

    this.game.hud?.banner(`ZONE COLLAPSING!`, `TOXIC STORM IS ADVANCING · GET TO THE SAFE ZONE`, 3.5, 'enemy');
    this.game.audio?.ui('streak');
  }

  checkPlayerDamage(dt) {
    const p = this.game.player;
    if (!p || !p.alive) return;

    // The insertion sequence (C-130 ride, freefall, parachute, touchdown) is not part of the ground
    // battle: the flight path is deliberately outside the first safe zone, so storm damage here would
    // silently eat the player's health before they ever land. Skip damage and the "return immediately"
    // warning until the drop is complete.
    const inserting = this.game.airdrop?.active
      || ['aircraft', 'deployment', 'airborne', 'landing'].includes(p.deploymentState);
    if (inserting) {
      this.damageAccum = 0;
      this.game.hud?.setStormAlert?.(false);
      return;
    }

    const playerDist = Math.hypot(p.position.x - this.center.x, p.position.z - this.center.y);
    const isOutside = playerDist > this.currentRadius;

    this.game.hud?.setStormAlert?.(isOutside, Math.round(playerDist - this.currentRadius));

    if (isOutside) {
      this.damageAccum += this.dps * dt;
      if (this.damageAccum >= 1.0) {
        const dmg = Math.floor(this.damageAccum);
        this.damageAccum -= dmg;
        p.takeDamage(dmg, null, { type: 'storm' });
        this.game.renderer.setDamage(0.12);
        this.game.fpcam?.addTrauma(0.04);
      }
    } else {
      this.damageAccum = 0;
    }
  }

  checkBotDamage(dt) {
    const bots = this.game.bots;
    if (!bots?.length) return;
    for (const b of bots) {
      if (!b.alive || (b.brState && b.brState !== 'on-foot')) continue;
      const dist = Math.hypot(b.position.x - this.center.x, b.position.z - this.center.y);
      if (dist > this.currentRadius) {
        b._stormAccum = (b._stormAccum || 0) + this.dps * dt;
        if (b._stormAccum >= 1.0) {
          const dmg = Math.floor(b._stormAccum);
          b._stormAccum -= dmg;
          b.takeDamage(dmg, null, { type: 'storm' });
        }
      } else {
        b._stormAccum = 0;
      }
    }
  }

  updateMesh() {
    if (!this.barrierMesh) return;
    this.barrierGroup.position.set(this.center.x, 0, this.center.y);
    const scale = Math.max(0.01, this.currentRadius / 160);
    this.barrierMesh.scale.set(scale, this._scaleBase > 200 ? 4.2 : 1, scale);
    this.ringMesh.scale.set(scale, scale, 1);

    // Pulse barrier color when shrinking
    if (this.isShrinking) {
      this.barrierMesh.material.color.setHex(0xff7700);
      this.ringMesh.material.color.setHex(0xff9900);
      this.barrierMesh.material.opacity = 0.24 + Math.sin(Date.now() * 0.005) * 0.08;
    } else {
      this.barrierMesh.material.color.setHex(0x00d4ff);
      this.ringMesh.material.color.setHex(0x00f0ff);
      this.barrierMesh.material.opacity = 0.16 + Math.sin(Date.now() * 0.003) * 0.04;
    }
  }
}
