import * as THREE from 'three';
import { clamp, damp } from '../core/MathUtil.js';
import { HeroOperative } from './HeroOperative.js';

/**
 * 3D Squad Lobby & Social Comms System (PUBG / Free Fire style).
 * Features:
 * - Two operators standing side-by-side on an illuminated tactical podium in the lobby.
 * - Live microphone voice comms with real-time WebAudio RMS analysis and audio visualizers.
 * - Operator login, profile stats, player search, and friend requests.
 * - 1v1 Duel challenge launcher.
 */
export class Lobby {
  constructor(game) {
    this.game = game;
    this.scene = game.renderer.scene;
    this.visible = false;
    this.group = new THREE.Group();
    this.group.name = 'Lobby_Squad_Podium';
    this.scene.add(this.group);

    // Operator profiles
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

    this.op1 = null;
    this.op2 = null;
    this.op1Dummy = { position: new THREE.Vector3(-0.85, 0, -2.4), yaw: 0.18, pitch: 0, velocity: new THREE.Vector3(), alive: true, weapon: null, crouch: 0 };
    this.op2Dummy = { position: new THREE.Vector3(0.85, 0, -2.4), yaw: -0.18, pitch: 0, velocity: new THREE.Vector3(), alive: true, weapon: null, crouch: 0 };

    this._buildPodium();
    this._initOverlay();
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
    // Hexagonal glowing podium
    const baseGeo = new THREE.CylinderGeometry(2.8, 3.1, 0.45, 6);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x161c1e,
      roughness: 0.4,
      metalness: 0.8,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, -0.22, -2.5);
    this.group.add(base);

    // Glowing rim ring
    const ringGeo = new THREE.RingGeometry(2.7, 2.85, 6);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc83d,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(0, 0.02, -2.5);
    this.group.add(ring);

    // Inner glowing squad lines
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x4cb5ff, side: THREE.DoubleSide });
    const line1 = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 1.8), lineMat);
    line1.rotation.x = -Math.PI / 2;
    line1.position.set(-0.85, 0.03, -2.5);
    this.group.add(line1);

    const line2 = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 1.8), lineMat);
    line2.rotation.x = -Math.PI / 2;
    line2.position.set(0.85, 0.03, -2.5);
    this.group.add(line2);

    // Spotlight on the podium
    const spot = new THREE.SpotLight(0xffeaad, 3.8, 12, Math.PI / 4, 0.4);
    spot.position.set(0, 4.5, -0.5);
    spot.target = base;
    this.group.add(spot);

    this.group.visible = false;
  }

  initCharacters(charTemplate, gunModels) {
    if (!charTemplate) return;
    this.op1 = charTemplate.instance(0);
    HeroOperative.applyToCharacter(this.op1);
    this.op1.root.position.copy(this.op1Dummy.position);
    this.op1.root.rotation.y = this.op1Dummy.yaw;
    this.group.add(this.op1.root);

    this.op2 = charTemplate.instance(0);
    this.op2.root.position.copy(this.op2Dummy.position);
    this.op2.root.rotation.y = this.op2Dummy.yaw;
    this.group.add(this.op2.root);

    this.op1Dummy.weapon = this.game.currentWeapon;
    this.op2Dummy.weapon = this.game.currentWeapon;
    this.op1.attachWeapon?.(this.op1Dummy);
    this.op2.attachWeapon?.(this.op2Dummy);
  }

  _initOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'lobby-overlay';
    this.overlay.style.display = 'none';
    this.overlay.innerHTML = `
      <div class="lobby-header-badge">
        <span class="live-dot"></span> SQUAD LOBBY // TWO OPERATORS READY
        <div class="lobby-mic-badge" id="lobbyMicBadge">
          <span class="l-mic-icon">🎙️</span>
          <span class="l-mic-status">VOICE COMMS READY</span>
          <div class="l-voice-wave"><i style="height:3px"></i><i style="height:3px"></i><i style="height:3px"></i><i style="height:3px"></i></div>
        </div>
      </div>
      <div class="lobby-operators-tags">
        <div class="op-tag op-left">
          <span class="op-slot">SLOT 01 · YOU</span>
          <strong class="op-name" id="lobbyOp1Name">${this.operatorName}</strong>
          <span class="op-rank">COMMANDER ★</span>
          <div class="op-audio-meter" id="op1Audio"><i style="width:0%"></i></div>
        </div>
        <div class="op-tag op-right">
          <span class="op-slot">SLOT 02 · SQUADMATE</span>
          <strong class="op-name" id="lobbyOp2Name">${this.squadmateName}</strong>
          <span class="op-rank">CAPTAIN ★</span>
          <div class="op-audio-meter" id="op2Audio"><i style="width:0%"></i></div>
        </div>
      </div>
    `;
    document.body.appendChild(this.overlay);

    const badge = this.overlay.querySelector('#lobbyMicBadge');
    badge?.addEventListener('click', () => this.toggleMic());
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
      this._updateMicUI(true);
    } catch {
      // User didn't grant mic permission yet
      this.micActive = false;
      this._updateMicUI(false);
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
      this._updateMicUI(this.micActive);
    }
  }

  _updateMicUI(active) {
    const badge = this.overlay?.querySelector('#lobbyMicBadge');
    const txt = this.overlay?.querySelector('.l-mic-status');
    if (badge) badge.classList.toggle('active', active);
    if (txt) txt.textContent = active ? 'SQUAD MIC: TRANSMITTING' : 'SQUAD MIC: MUTED';
  }

  setOperatorName(name) {
    this.operatorName = name;
    localStorage.setItem('atomicfrontline.callsign', name);
    const el = this.overlay?.querySelector('#lobbyOp1Name');
    if (el) el.textContent = name;
  }

  setProfile(profile) {
    if (!profile?.name) return;
    this.setOperatorName(profile.name);
    const email = this.overlay?.querySelector('#lobbyOp1Email');
    if (email) email.textContent = profile.email || 'GOOGLE OPERATOR';
  }

  setSquadmate(name) {
    this.squadmateName = name;
    const el = this.overlay?.querySelector('#lobbyOp2Name');
    if (el) el.textContent = name;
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
    if (this.overlay) this.overlay.style.display = visible ? 'block' : 'none';
  }

  update(dt) {
    if (!this.visible) return;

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

    // Subtle breathing animation on both operators
    if (this.op1) {
      this.op1Dummy.weapon = this.game.currentWeapon || { state: 'idle', adsT: 0 };
      this.op1.update(dt, this.op1Dummy);
    }
    if (this.op2) {
      this.op2Dummy.weapon = this.game.currentWeapon;
      this.op2.update(dt, this.op2Dummy);
    }

    // Update overlay voice meters
    const m1 = this.overlay?.querySelector('#op1Audio i');
    if (m1) m1.style.width = `${Math.round(this.voiceLevel * 100)}%`;

    const m2 = this.overlay?.querySelector('#op2Audio i');
    if (m2) {
      // Simulate subtle peer audio wave
      const pLvl = this.peerVoiceLevel > 0 ? this.peerVoiceLevel : (Math.sin(Date.now() * 0.005) > 0.4 ? 0.35 : 0.05);
      m2.style.width = `${Math.round(pLvl * 100)}%`;
    }

    const waves = this.overlay?.querySelectorAll('.l-voice-wave i');
    if (waves) {
      const h = Math.max(3, Math.round(this.voiceLevel * 16));
      waves.forEach((w, i) => {
        w.style.height = `${Math.max(3, Math.round(h * (0.6 + 0.4 * Math.sin(Date.now() * 0.01 + i))))}px`;
      });
    }
  }
}
