import * as THREE from 'three';
import { clamp, damp } from '../core/MathUtil.js';
import { HeroOperative } from './HeroOperative.js';
import { LobbyEnvironment } from './LobbyEnvironment.js';

/**
 * Creates a high-resolution 3D overhead tactical nametag billboard for party members.
 */
function createNametagSprite(name, level = 50, ready = true, isHost = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  // Dark glass background with rounded corners
  ctx.fillStyle = 'rgba(8, 12, 18, 0.88)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(8, 10, 368, 76, 14); else ctx.rect(8, 10, 368, 76);
  ctx.fill();

  // Glowing border: Gold for host, Emerald for ready, Slate for preparing
  ctx.lineWidth = 3;
  ctx.strokeStyle = isHost ? '#ffc83d' : (ready ? '#00e5ff' : '#64748b');
  ctx.stroke();

  // Level badge
  ctx.fillStyle = isHost ? '#ffc83d' : '#00e5ff';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(20, 22, 64, 52, 8); else ctx.rect(20, 22, 64, 52);
  ctx.fill();
  ctx.fillStyle = '#080c12';
  ctx.font = 'bold 22px Rajdhani, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`LV.${level}`, 52, 48);

  // Callsign / Name
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Rajdhani, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(name || 'OPERATOR').slice(0, 14).toUpperCase(), 96, 48);

  // Ready / Host Status Pill
  ctx.textAlign = 'right';
  if (isHost) {
    ctx.fillStyle = '#ffc83d';
    ctx.font = 'bold 20px Rajdhani, sans-serif';
    ctx.fillText('★ HOST', 360, 48);
  } else if (ready) {
    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 20px Rajdhani, sans-serif';
    ctx.fillText('READY', 360, 48);
  } else {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 18px Rajdhani, sans-serif';
    ctx.fillText('PREPARING', 360, 48);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.4, 0.35, 1);
  return sprite;
}

/**
 * 3D Squad Lobby & Interactive Military Headquarters Environment.
 * Features:
 * - Military hangar with reflective concrete floor, British luxury sports car,
 *   background APCs, holographic tactical world map, and overhead lighting.
 * - Circular futuristic pedestal with concentric glowing gold & cyan rings.
 * - Genuine multiplayer party support: actual connected players stand side-by-side.
 * - Full-body standing characters facing the camera holding weapons across chest.
 * - Overhead 3D tactical nametags with callsign, level, and ready status.
 * - Smooth pointer drag-to-rotate with inertial damping.
 * - Subtle idle breathing and posture animations.
 */
export class Lobby {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;
    this.visible = false;
    this.group = new THREE.Group();
    this.group.name = 'Lobby_Squad_Podium';
    this.scene.add(this.group);

    // Operator profiles & friends
    this.operatorName = localStorage.getItem('atomicfrontline.callsign') || 'OPERATOR';
    this.squadmateName = 'OPEN SQUAD SLOT';
    this.friends = this._loadFriends();

    // Voice comms state
    this.micActive = false;
    this.micStream = null;
    this.audioContext = null;
    this.analyser = null;
    this.voiceLevel = 0;
    this.peerVoiceLevel = 0;

    // Rotation controls
    this.userRotation = 0;
    this.userRotationTarget = 0;

    // Squad & Party configuration
    this.squadSize = 4;
    this.maxSquadSize = 4;
    this.characters = []; // array of { instance, dummy, tag, member }
    this.charTemplate = null;
    this.gunModels = null;
    this.partyMembers = null;

    // 1. Build Military Hangar Environment & British Sports Car
    this.env = new LobbyEnvironment(this.group);

    // 2. Build Concentric Glowing Tactical Pedestal
    this._buildPodium();
  }

  _loadFriends() {
    try {
      const raw = localStorage.getItem('atomicfrontline.friends');
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return [];
  }

  saveFriends() {
    try { localStorage.setItem('atomicfrontline.friends', JSON.stringify(this.friends)); } catch { /* ignore */ }
  }

  _buildPodium() {
    // A. Hexagonal beveled industrial base
    const baseGeo = new THREE.CylinderGeometry(3.05, 3.45, 0.42, 6);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x12161c,
      roughness: 0.32,
      metalness: 0.88,
    });
    this.base = new THREE.Mesh(baseGeo, baseMat);
    this.base.position.set(0, -0.21, -2.4);
    this.base.receiveShadow = true;
    this.group.add(this.base);

    // B. Outer Glowing Neon Ring — Signal Gold (#ffc83d / #ffaa00)
    const goldRingGeo = new THREE.RingGeometry(2.92, 3.06, 48);
    goldRingGeo.rotateX(-Math.PI / 2);
    const goldRingMat = new THREE.MeshBasicMaterial({
      color: 0xffc83d,
      side: THREE.DoubleSide,
    });
    const goldRing = new THREE.Mesh(goldRingGeo, goldRingMat);
    goldRing.position.set(0, 0.015, -2.4);
    this.group.add(goldRing);

    // C. Inner Glowing Neon Ring — Tactical Cyan (#00e5ff)
    const cyanRingGeo = new THREE.RingGeometry(2.15, 2.26, 48);
    cyanRingGeo.rotateX(-Math.PI / 2);
    const cyanRingMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      side: THREE.DoubleSide,
    });
    const cyanRing = new THREE.Mesh(cyanRingGeo, cyanRingMat);
    cyanRing.position.set(0, 0.02, -2.4);
    this.group.add(cyanRing);

    // D. Concentric Inner Tactical Directional Chevrons
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide });
    const positions = [-1.35, -0.45, 0.45, 1.35];
    for (const x of positions) {
      const chevron = new THREE.Mesh(new THREE.PlaneGeometry(0.065, 1.25), chevronMat);
      chevron.rotation.x = -Math.PI / 2;
      chevron.position.set(x, 0.025, -2.4);
      this.group.add(chevron);
    }

    // E. Overhead Key Spotlight directly illuminating the player & pedestal
    this.spot = new THREE.SpotLight(0xfff3d6, 4.4, 15, Math.PI / 3.4, 0.45, 1.2);
    this.spot.position.set(0, 5.2, -0.9);
    this.spot.target = this.base;
    this.spot.castShadow = true;
    this.group.add(this.spot);

    // Atmospheric volumetric dust cone
    const dustConeGeo = new THREE.CylinderGeometry(0.35, 3.2, 5.2, 24, 1, true);
    const dustConeMat = new THREE.MeshBasicMaterial({
      color: 0xffecd0,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const dustCone = new THREE.Mesh(dustConeGeo, dustConeMat);
    dustCone.position.set(0, 2.5, -1.65);
    dustCone.rotation.x = -0.22;
    this.group.add(dustCone);

    // F. Warm Rim Light from rear for edge definition
    this.rimLight = new THREE.DirectionalLight(0xffd580, 2.6);
    this.rimLight.position.set(0, 3.4, -5.5);
    this.group.add(this.rimLight);

    // G. Cool Fill Light for face and gear clarity
    this.fillLight = new THREE.DirectionalLight(0x7dc0ea, 1.25);
    this.fillLight.position.set(-2.2, 1.6, 0.6);
    this.group.add(this.fillLight);

    this.group.visible = false;
  }

  initCharacters(charTemplate, gunModels) {
    if (!charTemplate) return;
    this.charTemplate = charTemplate;
    this.gunModels = gunModels;
    this._rebuildSquad();
  }

  setSquadSize(size = 4) {
    const s = clamp(Math.floor(size), 1, 4);
    if (this.squadSize === s && this.characters.length === s) return;
    this.squadSize = s;
    this.maxSquadSize = s;
    this._rebuildSquad();
  }

  /**
   * Sets genuine multiplayer party members array and synchronizes the 3D lobby.
   * @param {Array} members Array of { id, name, level, avatar, weapon, ready, isHost }
   */
  setPartyMembers(members) {
    if (!Array.isArray(members) || members.length === 0) return;
    this.partyMembers = members;
    this.squadSize = clamp(members.length, 1, 4);
    this.maxSquadSize = this.squadSize;
    this._rebuildSquad();
  }

  _rebuildSquad() {
    if (!this.charTemplate) return;

    // Remove existing characters and nametag sprites
    for (const entry of this.characters) {
      if (entry.instance?.root) {
        this.group.remove(entry.instance.root);
      }
      if (entry.tag) {
        this.group.remove(entry.tag);
      }
    }
    this.characters = [];

    // Layout configuration:
    // Slot 0 (Host / Center): Centered on the illuminated pedestal facing camera
    // Slot 1 (Left flank): Angled slightly toward camera
    // Slot 2 (Right flank): Angled slightly toward camera
    // Slot 3 (Far left wing): Angled inward
    const slotConfigs = [
      { pos: new THREE.Vector3(0, 0, -2.4), yaw: Math.PI + 0.1, isLeader: true },
      { pos: new THREE.Vector3(-1.25, 0, -2.35), yaw: Math.PI + 0.22, isLeader: false },
      { pos: new THREE.Vector3(1.25, 0, -2.35), yaw: Math.PI - 0.22, isLeader: false },
      { pos: new THREE.Vector3(-2.15, 0, -2.55), yaw: Math.PI + 0.32, isLeader: false },
    ];

    // Determine roster to display: real party members if connected, or host-only / capacity
    const roster = this.partyMembers && this.partyMembers.length > 0
      ? this.partyMembers.slice(0, 4)
      : [
          {
            id: 'host',
            name: this.operatorName || 'OPERATOR',
            level: 50,
            avatar: 'recon',
            weapon: this.game.currentWeapon?.id || 'm4',
            ready: true,
            isHost: true,
          },
        ];

    const curWeapon = this.game.currentWeapon;

    roster.forEach((member, idx) => {
      const cfg = slotConfigs[idx] || slotConfigs[0];
      // Use soldier_tac (avatar 0) or alternative skin (avatar 1)
      const avatarIndex = member.avatar === 'sniper' || member.avatar === 1 ? 1 : 0;
      const instance = this.charTemplate.instance(avatarIndex);
      HeroOperative.applyToCharacter(instance);

      instance.root.position.copy(cfg.pos);
      instance.root.rotation.y = cfg.yaw;
      this.group.add(instance.root);

      const dummy = {
        position: cfg.pos.clone(),
        yaw: cfg.yaw,
        pitch: 0,
        velocity: new THREE.Vector3(),
        alive: true,
        weapon: curWeapon,
        crouch: 0,
      };

      instance.attachWeapon?.(dummy);

      // Create overhead 3D tactical nametag billboard
      const tag = createNametagSprite(
        member.name || (cfg.isLeader ? this.operatorName : `OPERATOR 0${idx + 1}`),
        member.level || 50,
        member.ready ?? true,
        member.isHost ?? cfg.isLeader
      );
      tag.position.set(cfg.pos.x, cfg.pos.y + 2.18, cfg.pos.z);
      this.group.add(tag);

      this.characters.push({
        instance,
        dummy,
        tag,
        member,
        baseYaw: cfg.yaw,
        isLeader: cfg.isLeader,
      });
    });
  }

  // Pointer drag-to-rotate support
  rotate(deltaRad) {
    this.userRotationTarget += deltaRad;
  }

  resetRotation() {
    this.userRotationTarget = 0;
  }

  async _initMic() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioContext = new AudioCtx();
      const source = this.audioContext.createMediaStreamSource(this.micStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 64;
      source.connect(this.analyser);
      this.micActive = true;
    } catch {
      this.micActive = false;
    }
  }

  toggleMic() {
    if (!this.micActive) {
      this._initMic();
    } else {
      this.micActive = !this.micActive;
      if (this.micStream) {
        this.micStream.getAudioTracks().forEach((t) => (t.enabled = this.micActive));
      }
    }
    return this.micActive;
  }

  setOperatorName(name) {
    this.operatorName = name;
    localStorage.setItem('atomicfrontline.callsign', name);
    if (!this.partyMembers || this.partyMembers.length <= 1) {
      this._rebuildSquad();
    }
  }

  setProfile(profile) {
    if (!profile?.name) return;
    this.setOperatorName(profile.name);
  }

  setSquadmate(name) {
    this.squadmateName = name;
  }

  addFriend(name) {
    const callsign = String(name || '').trim().replace(/\s+/g, '_').slice(0, 20);
    if (callsign.length < 3 || callsign.toLowerCase() === this.operatorName.toLowerCase() || this.friends.some((f) => f.name.toLowerCase() === callsign.toLowerCase())) return false;
    this.friends.push({
      id: 'f_' + Date.now(),
      name: callsign,
      rank: 'SPECIALIST',
      status: 'OFFLINE',
      ready: false,
    });
    this.saveFriends();
    return true;
  }

  show(visible) {
    this.visible = visible;
    this.group.visible = visible;
  }

  update(dt) {
    if (!this.visible) return;

    // Update environment animations (holographic scanline oscillation, etc.)
    this.env?.update(dt);

    // Smooth inertial drag rotation damping
    this.userRotation = damp(this.userRotation, this.userRotationTarget, 10, dt);
    this.group.rotation.y = this.userRotation;

    // Read microphone volume
    if (this.micActive && this.analyser) {
      const data = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      this.voiceLevel = damp(this.voiceLevel, clamp(avg / 128, 0, 1), 14, dt);
    } else {
      this.voiceLevel = damp(this.voiceLevel, 0, 10, dt);
    }

    // Subtle idle standing posture & breathing animation on all squad operators
    const curWeapon = this.game.currentWeapon || { state: 'idle', adsT: 0 };
    for (let i = 0; i < this.characters.length; i++) {
      const entry = this.characters[i];
      if (entry.instance) {
        entry.dummy.weapon = curWeapon;
        entry.instance.update(dt, entry.dummy);
      }
    }
  }
}
