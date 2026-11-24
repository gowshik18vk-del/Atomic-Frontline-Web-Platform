import * as THREE from 'three';
import { clamp, damp } from '../core/MathUtil.js';
import { HeroOperative } from './HeroOperative.js';

/**
 * 3D Squad Lobby & Interactive Podium.
 * Features:
 * - Dynamic squad formation (Solo: 1, Duo: 2, Squad/Strike Squad: 4).
 * - Player in center, oriented facing the camera with a subtle heroic 3/4 angle.
 * - Interactive pointer drag-to-rotate with smooth inertial damping.
 * - Studio lighting: key spotlight, subtle fill, and crisp rim light for tactical depth.
 * - Idle breathing and posture animations.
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

    // Squad configuration
    this.squadSize = 4;
    this.characters = []; // array of { instance, dummy }
    this.charTemplate = null;
    this.gunModels = null;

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
    // Hexagonal glowing podium base
    const baseGeo = new THREE.CylinderGeometry(3.0, 3.4, 0.45, 6);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x121619,
      roughness: 0.35,
      metalness: 0.85,
    });
    this.base = new THREE.Mesh(baseGeo, baseMat);
    this.base.position.set(0, -0.22, -2.5);
    this.group.add(this.base);

    // Glowing outer rim ring (Signal Gold)
    const ringGeo = new THREE.RingGeometry(2.9, 3.05, 6);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc83d,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(0, 0.02, -2.5);
    this.group.add(ring);

    // Inner squad formation chevron lines (Cyan tactical lines)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x4cb5ff, side: THREE.DoubleSide });
    const positions = [-1.3, -0.45, 0.45, 1.3];
    for (const x of positions) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1.4), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, 0.03, -2.5);
      this.group.add(line);
    }

    // Key spotlight directly overhead the squad
    this.spot = new THREE.SpotLight(0xfff1cf, 4.2, 14, Math.PI / 3.8, 0.4, 1.2);
    this.spot.position.set(0, 4.8, -0.8);
    this.spot.target = this.base;
    this.group.add(this.spot);

    // Warm rim light from rear-top for edge separation against dark backgrounds
    this.rimLight = new THREE.DirectionalLight(0xffdd80, 2.4);
    this.rimLight.position.set(0, 3.2, -5.2);
    this.group.add(this.rimLight);

    // Cool front-fill light to ensure faces and gear details remain crisp
    this.fillLight = new THREE.DirectionalLight(0x7da9c5, 1.1);
    this.fillLight.position.set(-2, 1.5, 0.5);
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

  _rebuildSquad() {
    if (!this.charTemplate) return;

    // Remove existing characters from scene
    for (const entry of this.characters) {
      if (entry.instance?.root) {
        this.group.remove(entry.instance.root);
      }
    }
    this.characters = [];

    // Layout configuration based on squad size:
    // GlTF character yaw: 0 faces -Z (away from camera). Math.PI faces +Z (toward camera).
    let configs = [];
    if (this.squadSize === 1) {
      // Solo: Player in exact center, hero 3/4 pose facing camera
      configs = [
        { pos: new THREE.Vector3(0, 0, -2.4), yaw: Math.PI + 0.15, isLeader: true },
      ];
    } else if (this.squadSize === 2) {
      // Duo: Player center-left, teammate center-right, both facing camera
      configs = [
        { pos: new THREE.Vector3(-0.45, 0, -2.35), yaw: Math.PI + 0.12, isLeader: true },
        { pos: new THREE.Vector3(0.55, 0, -2.45), yaw: Math.PI - 0.14, isLeader: false },
      ];
    } else {
      // Squad 4 (Battle Royale Squad & Strike Squad 4v4)
      configs = [
        { pos: new THREE.Vector3(0, 0, -2.25), yaw: Math.PI + 0.1, isLeader: true },
        { pos: new THREE.Vector3(-0.95, 0, -2.45), yaw: Math.PI + 0.22, isLeader: false },
        { pos: new THREE.Vector3(0.95, 0, -2.45), yaw: Math.PI - 0.22, isLeader: false },
        { pos: new THREE.Vector3(-1.75, 0, -2.7), yaw: Math.PI + 0.32, isLeader: false },
      ];
    }

    const curWeapon = this.game.currentWeapon;

    configs.forEach((cfg, idx) => {
      const instance = this.charTemplate.instance(idx % 2);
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
      this.characters.push({ instance, dummy, baseYaw: cfg.yaw, isLeader: cfg.isLeader });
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

    // Subtle breathing animation on all squad operators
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
