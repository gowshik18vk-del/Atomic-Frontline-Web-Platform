import * as THREE from 'three';
import { isBattleRoyaleMap } from '../config/lobby.js';

/**
 * AAA Wave Spawn & Enemy Lifecycle Manager for Atomic Frontline.
 * Handles wave progression, safe spawn validation, enemy counts, cleanup of defeated entities,
 * and eliminates the "all enemies dead -> no respawn" bug.
 */
export class SpawnManager {
  constructor(game) {
    this.game = game;
    this.wave = 1;
    this.waveState = 'idle'; // 'idle' | 'active' | 'cleared' | 'cooldown'
    this.cooldownTimer = 0;
    this.totalWaveEnemies = 4;
    this.enemiesRemaining = 0;
    this.maxActiveEnemies = 10;
    this.minPlayerDistance = 22; // meters away from player
    this.spawnCooldown = 4.0; // seconds before next wave spawns
    this.activeSpawns = [];
  }

  reset() {
    this.wave = 1;
    this.waveState = 'idle';
    this.cooldownTimer = 0;
    this.totalWaveEnemies = 4;
    this.enemiesRemaining = 0;
    this.activeSpawns = [];
  }

  startMatch(modeKey) {
    this.wave = 1;
    this.waveState = 'active';
    this.cooldownTimer = 0;

    const botCount = this.game.settings.botCount || 4;
    this.totalWaveEnemies = Math.min(this.maxActiveEnemies, Math.max(3, botCount));
    this.enemiesRemaining = this.totalWaveEnemies;

    this.game.hud?.setWaveInfo?.(this.wave, this.enemiesRemaining);
    this.game.hud?.banner(`WAVE ${this.wave} INITIATED`, `${this.totalWaveEnemies} HOSTILE OPERATORS DETECTED · WEAPONS FREE`, 3.0, 'enemy');
  }

  update(dt) {
    const g = this.game;
    if (!g.started || g.match.state !== 'live') return;
    // Waves are a Warzone (airdrop) mechanic. Classic modes use Match.update's continuous respawn; running waves
    // there spawned extra enemy bots (a 1v1 Duel became 1v7) and counted friendly TDM bots as hostiles.
<<<<<<< HEAD
    // Battle Royale now starts with a fixed 30-operator roster. Reinforcement waves would inflate that roster
    // after eliminations and break alive / eliminated counts, so wave spawning is reserved for non-BR modes.
    if (isBattleRoyaleMap(g.selectedMap)) return;
=======
    if (!isBattleRoyaleMap(g.selectedMap)) return;
>>>>>>> 401b1dd (Update Atomic Frontline)

    // Track active living enemies
    const aliveBots = g.bots.filter((b) => b.alive);
    this.enemiesRemaining = aliveBots.length;
    g.hud?.setWaveInfo?.(this.wave, this.enemiesRemaining);

    // If all enemies are eliminated in the current wave
    if (this.waveState === 'active' && this.enemiesRemaining === 0) {
      this.onWaveCleared();
    }

    if (this.waveState === 'cooldown') {
      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        this.startNextWave();
      }
    }
  }

  onWaveCleared() {
    this.waveState = 'cooldown';
    this.cooldownTimer = this.spawnCooldown;
    const g = this.game;

    g.audio?.ui('streak');
    // Offline only: online rewards are not granted client-side (see Match.onKill / Progression). Without this guard
    // every wave clear in an online room minted ruby into the local account.
    if (!g.multiplayer?.room) g.progression?.awardKill(true); // Wave completion ruby bonus
    g.hud?.banner(`WAVE ${this.wave} CLEARED!`, `REINFORCEMENTS DETECTED INCOMING · PREPARE SQUAD (${Math.round(this.cooldownTimer)}s)`, 3.5, 'ally');
    g.hud?.prompt(`WAVE ${this.wave} SURVIVED · BONUS SUPPLIES AWARDED`);
    
    // Reward medical supplies on wave clear
    g.inventorySystem?.add('medkit', 1);
    g.inventorySystem?.add('bandage', 2);
    g.inventorySystem?.add('armor', 1);
  }

  startNextWave() {
    this.wave++;
    this.waveState = 'active';
    const g = this.game;

    // Scale wave enemies: 4, 6, 8, max 10
    this.totalWaveEnemies = Math.min(this.maxActiveEnemies, 3 + this.wave * 2);
    this.enemiesRemaining = this.totalWaveEnemies;

    g.audio?.ui('streak');
    g.hud?.banner(`WAVE ${this.wave} INCOMING`, `${this.totalWaveEnemies} HOSTILE OPERATORS SPREADING THROUGH WARZONE`, 3.2, 'enemy');

    // Repopulate bots up to target count
    while (g.bots.length < this.totalWaveEnemies) {
      const team = g.mode.teams ? 1 : (10 + g.bots.length);
      g.addBot(team);
    }

    // Safely spawn each bot
    for (let i = 0; i < this.totalWaveEnemies; i++) {
      const b = g.bots[i];
      if (b) {
        this.safeSpawnBot(b);
      }
    }
  }

  /**
   * Safe spawn validation:
   * 1. Check world boundaries and navmesh.
   * 2. Ensure distance > minPlayerDistance away from player.
   * 3. Avoid blocked geometry.
   * 4. Prevent duplicate overlapping spawns.
   */
  safeSpawnBot(bot) {
    const g = this.game;
    const p = g.player;
    const lvl = g.level;

    // Get spawn point pool with null safety
    const brSpawns = g.selectedMap === 'ashfall' ? lvl?.spawns?.ashfall : g.selectedMap === 'airdrop' ? lvl?.spawns?.airdrop : null;
    const spawnsPool = (brSpawns?.ffa || lvl?.spawns?.ffa) || [];

    let candidate = null;
    let bestDist = 0;

    // Shuffle and pick safest candidate
    const shuffled = [...spawnsPool].sort(() => Math.random() - 0.5);
    for (const sp of shuffled) {
      const dist = p.position.distanceTo(sp.pos);
      if (dist >= this.minPlayerDistance) {
        candidate = sp;
        break;
      }
      if (dist > bestDist) {
        bestDist = dist;
        candidate = sp;
      }
    }

    if (!candidate && spawnsPool.length > 0) {
      candidate = spawnsPool[0];
    }

    const spawnPos = candidate?.pos ? candidate.pos.clone() : new THREE.Vector3(110, 0, 0);
    // Add small random jitter so bots don't overlap
    spawnPos.x += (Math.random() - 0.5) * 2.5;
    spawnPos.z += (Math.random() - 0.5) * 2.5;

    // Snap to navigation mesh if available
    const safePos = g.nav?.closest(spawnPos) || spawnPos;

    if (!bot.agent && g.nav) {
      bot.agent = g.nav.addAgent(safePos);
    }

    bot.spawn(safePos, candidate?.yaw || 0);
    bot.model?.attachWeapon?.(bot);
  }
}
