import * as THREE from 'three';
import { clamp, DEG } from '../core/MathUtil.js';

/**
 * Cinematic Overview & 3D Drone Reconnaissance System.
 * Features:
 * - Sweeping 3D drone camera flythroughs across all tactical sectors:
 *     1. Dockyard Harbor Industrial Depot
 *     2. Airdrop Warzone & High-Altitude Flight Corridor
 *     3. Tactical Combat Courtyard & Barricades
 *     4. SpecOps Forward Base, Squad Lobby & 1v1 Arena
 * - Real-time reconnaissance HUD telemetry (REC indicator, elevation, coordinates, FLIR sensor status).
 * - Interactive controls: Cycle sectors, toggle 1P/2P combat perspective, open tactical game dossier.
 * - Complete in-game combat guide covering lore, ballistics, movement, airdrop parachutes, and squad comms.
 */
export class CinematicOverview {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.time = 0;
    this.currentSector = 0;
    this.dossierOpen = false;
    this.dom = null;
    this._keyHandler = null;

    this.sectors = [
      {
        id: 'dockyard',
        name: 'DOCKYARD HARBOR // SECTOR 01',
        sub: 'INDUSTRIAL COASTAL DEPOT · STRATEGIC INFILTRATION',
        coord: "49°18'24\"N · 0°21'15\"W",
        drone: 'RECON DRONE FALCON-01',
        desc: 'Ground infiltration sector featuring industrial warehouses, container yard catwalks, sniper crane viewpoints, and heavy rail depot.',
        startPos: new THREE.Vector3(-36, 17, 38),
        endPos: new THREE.Vector3(32, 13, -28),
        lookTarget: new THREE.Vector3(0, 3.2, 0),
        duration: 16,
      },
      {
        id: 'airdrop',
        name: 'AIRDROP WARZONE // SECTOR 02',
        sub: 'HIGH-ALTITUDE SKY CORRIDOR · C-130 MILITARY FLIGHT',
        coord: "49°22'10\"N · 0°19'48\"W",
        drone: 'HIGH-ALT SATELLITE OPTICS',
        desc: 'Warzone island featuring tactical C-130 flight ingress, 125m high-altitude freefall skydive, and steerable 3D military parachute landing.',
        startPos: new THREE.Vector3(-15, 52, 60),
        endPos: new THREE.Vector3(45, 36, -42),
        lookTarget: new THREE.Vector3(0, 6, 0),
        duration: 16,
      },
      {
        id: 'courtyard',
        name: 'COMBAT COURTYARD // BARRICADE ALLEY',
        sub: 'CLOSE-QUARTERS CHOKEPOINT · PENETRATION BALLISTICS',
        coord: "49°18'12\"N · 0°20'55\"W",
        drone: 'MICRO-DRONE SWARM ALPHA',
        desc: 'Fortified battlefield with concrete road barriers, sandbags, and wall penetration. Shoot through wood and plaster, take cover behind concrete.',
        startPos: new THREE.Vector3(-19, 4.6, -14),
        endPos: new THREE.Vector3(14, 3.8, 16),
        lookTarget: new THREE.Vector3(0, 1.8, 0),
        duration: 14,
      },
      {
        id: 'lobby',
        name: 'SPECOPS COMMAND // SQUAD LOBBY & 1V1 DUEL',
        sub: 'FORWARD OPERATING PODIUM · LIVE WEBRTC COMMS',
        coord: "49°19'05\"N · 0°20'40\"W",
        drone: 'BASE PERIMETER SURVEILLANCE',
        desc: 'Squad staging area with dual standing 3D operators, live microphone audio testing, operator login callsigns, and instant 1v1 duel showdowns.',
        startPos: new THREE.Vector3(12, 5.5, 12),
        endPos: new THREE.Vector3(-12, 6.2, 12),
        lookTarget: new THREE.Vector3(0, 1.8, 0),
        duration: 14,
      },
    ];
  }

  start(sectorIdx = 0) {
    if (this.active) return;
    this.active = true;
    this.time = 0;
    this.currentSector = Math.max(0, Math.min(this.sectors.length - 1, sectorIdx));
    this.dossierOpen = false;

    // Close menu & hide weapons
    if (this.game.menu?.isOpen) this.game.menu.close();
    if (this.game.hud) this.game.hud.show(false);
    if (this.game.viewmodel?.holder) this.game.viewmodel.holder.visible = false;
    if (this.game.playerModel?.root) this.game.playerModel.root.visible = false;

    // Show 3D characters in lobby sector
    this.game.lobby?.show(true);

    this._buildUI();
    this._attachEvents();
    this.game.audio?.ui('streak');
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this._detachEvents();
    if (this.dom) {
      this.dom.remove();
      this.dom = null;
    }
    this.game.audio?.ui('click');
    if (this.game.menu) this.game.menu.open(false);
  }

  setSector(idx) {
    const total = this.sectors.length;
    this.currentSector = ((idx % total) + total) % total;
    this.time = 0;
    this.game.audio?.ui('hover');
    this._updateTelemetryText();
  }

  toggleDossier() {
    this.dossierOpen = !this.dossierOpen;
    const modal = this.dom?.querySelector('#cinematicDossier');
    if (modal) {
      modal.style.display = this.dossierOpen ? 'flex' : 'none';
      this.game.audio?.ui(this.dossierOpen ? 'medal' : 'click');
    }
  }

  togglePerspective() {
    this.game.togglePerspective();
    const btn = this.dom?.querySelector('#btnTogglePerspCinematic');
    if (btn) {
      const isFirst = this.game.perspective === 'first';
      btn.innerHTML = `<span class="icon">${isFirst ? '🎯' : '🏃'}</span> ${isFirst ? 'PERSPECTIVE: 1P FIRST PERSON' : 'PERSPECTIVE: 2P OVER-SHOULDER'}`;
    }
  }

  _buildUI() {
    if (this.dom) this.dom.remove();
    const cur = this.sectors[this.currentSector];
    const isFirst = this.game.perspective === 'first';

    const div = document.createElement('div');
    div.id = 'cinematicOverviewUI';
    div.className = 'cinematic-overview-ui';
    div.innerHTML = `
      <!-- Top Letterbox Bar & Drone Telemetry -->
      <div class="cinematic-bar top">
        <div class="drone-status-strip">
          <div class="drone-rec-badge"><span class="rec-dot"></span> LIVE RECON // SAT-FEED</div>
          <div class="drone-sector-info">
            <strong id="droneSectorName">${cur.name}</strong>
            <small id="droneSectorSub">${cur.sub}</small>
          </div>
          <div class="drone-coords-info">
            <span id="droneCoord">${cur.coord}</span>
            <span id="droneElevation">ALT: 18.4M · FLIR PASSIVE</span>
          </div>
        </div>
      </div>

      <!-- Center Crosshair & Corner Tactical Graticules -->
      <div class="cinematic-graticule-layer">
        <div class="grat-corner tl"></div>
        <div class="grat-corner tr"></div>
        <div class="grat-corner bl"></div>
        <div class="grat-corner br"></div>
        <div class="grat-center-reticle">
          <div class="grat-ret-ring"></div>
          <div class="grat-ret-cross"></div>
          <span class="grat-ret-label" id="droneDroneName">${cur.drone}</span>
        </div>
        <div class="sector-description-pill" id="droneDescPill">
          ${cur.desc}
        </div>
      </div>

      <!-- Bottom Letterbox Bar & Controls -->
      <div class="cinematic-bar bottom">
        <div class="cinematic-controls-strip">
          <div class="nav-btn-group">
            <button type="button" class="btn-cine" id="btnPrevSector">◀ PREV SECTOR</button>
            <span class="sector-counter-badge" id="sectorCounter">${this.currentSector + 1} / ${this.sectors.length}</span>
            <button type="button" class="btn-cine" id="btnNextSector">NEXT SECTOR ▶</button>
          </div>

          <div class="center-btn-group">
            <button type="button" class="btn-cine btn-persp-toggle" id="btnTogglePerspCinematic">
              <span class="icon">${isFirst ? '🎯' : '🏃'}</span>
              ${isFirst ? 'PERSPECTIVE: 1P FIRST PERSON' : 'PERSPECTIVE: 2P OVER-SHOULDER'}
            </button>
            <button type="button" class="btn-cine btn-dossier" id="btnOpenDossier">
              📖 GAME DOSSIER &amp; LORE
            </button>
          </div>

          <div class="exit-btn-group">
            <button type="button" class="btn-cine btn-exit" id="btnExitCinematic">✕ EXIT OVERVIEW [ESC]</button>
          </div>
        </div>
      </div>

      <!-- Tactical Game Dossier & Manual Modal -->
      <div class="cinematic-dossier-modal" id="cinematicDossier" style="display:none">
        <div class="dossier-window">
          <header class="dossier-header">
            <div class="dossier-title">
              <span class="dossier-badge">CONFIDENTIAL</span>
              <h2>ATOMIC FRONTLINE // TACTICAL FIELD DOSSIER</h2>
            </div>
            <button type="button" class="dossier-close" id="btnCloseDossier">✕</button>
          </header>

          <main class="dossier-body">
            <!-- Section 1: Lore -->
            <section class="dossier-section">
              <h3>1. STRATEGIC LORE &amp; THEATRE (1944)</h3>
              <p>
                Late 1944. A secret deep-water atomic fuel depot nestled on the European coastline has fallen under hostile occupation.
                Allied Special Operations teams infiltrate under the cover of a passing Atlantic squall. The objective: secure the heavy water reactors,
                neutralize high-value garrison personnel, and establish tactical dominance across land and sea corridors.
              </p>
            </section>

            <!-- Section 2: Combat Perspectives -->
            <section class="dossier-section">
              <h3>2. COMBAT SHOOTING PERSPECTIVES</h3>
              <div class="dossier-grid">
                <div class="dossier-card">
                  <h4>🎯 1P · FIRST-PERSON SHOOTING MODE</h4>
                  <p>True iron sights and high-magnification optical scopes. Bullets align strictly with the barrel axis. Ideal for precision long-range engagements, sniper overwatch, and tactical recoil feathering.</p>
                </div>
                <div class="dossier-card">
                  <h4>🏃 2P · OVER-THE-SHOULDER MODE</h4>
                  <p>Third-person tactical shoulder camera (like PUBG, Free Fire, Gears). Full body situational awareness, unobstructed field of vision during sprint and knee-slides, and fluid corner awareness.</p>
                </div>
              </div>
            </section>

            <!-- Section 3: Dual Battlefields -->
            <section class="dossier-section">
              <h3>3. DEPLOYMENT THEATRES &amp; MAPS</h3>
              <div class="dossier-grid">
                <div class="dossier-card">
                  <h4>MAP 01 · DOCKYARD HARBOR</h4>
                  <p>Industrial coastal compound with corrugated steel warehouses, elevated catwalks, shipping container mazes, and ruined residential outposts. Features high and low vertical combat alleys.</p>
                </div>
                <div class="dossier-card">
                  <h4>MAP 02 · AIRDROP WARZONE</h4>
                  <p>High-altitude military insertion! Infiltrate via a roaring C-130 military transport aircraft. Freefall through the clouds from 125m, deploy your steerable military parachute, and choose your exact touchdown landing zone.</p>
                </div>
              </div>
            </section>

            <!-- Section 4: Movement & Ballistics -->
            <section class="dossier-section">
              <h3>4. ADVANCED MOVEMENT &amp; BALLISTICS</h3>
              <ul>
                <li><strong>Tactical Sprint:</strong> Double-tap <kbd>Shift</kbd> (or push mobile stick up) to sprint with weapon elevated.</li>
                <li><strong>Knee Slide:</strong> Press <kbd>C</kbd> while sprinting to drop into an evasive combat knee slide under fire.</li>
                <li><strong>Vault &amp; Mantle:</strong> Approach any waist-high wall or crate and press <kbd>Space</kbd> to seamlessly mantle without breaking forward momentum.</li>
                <li><strong>Material Penetration:</strong> Thin wood crates, plaster walls, and sheet metal can be penetrated by high-caliber rifle rounds. Thick concrete barriers provide total cover.</li>
                <li><strong>32-Bit DSP Spatial Audio:</strong> Authentic mechanical weapon sounds, supersonic bullet cracks, distance-based reverb tails, and dynamic occlusion behind walls.</li>
              </ul>
            </section>

            <!-- Section 5: Squad Comms & 1v1 Duels -->
            <section class="dossier-section">
              <h3>5. SQUAD LOBBY &amp; 1V1 DUELS</h3>
              <p>
                Stand side-by-side with your squadmates on the 3D illuminated podium. Built-in real-time microphone volume analysis and voice frequency waves ensure clear tactical coordination.
                Challenge any friend or bot to an instant 1v1 Duel showdown with first-to-10 kills victory conditions!
              </p>
            </section>
          </main>

          <footer class="dossier-footer">
            <span>PRESS <kbd>D</kbd> OR CLICK CLOSE TO RETURN TO DRONE CAMERA</span>
            <button type="button" class="btn-cine" id="btnCloseDossierBottom">RESUME DRONE RECON</button>
          </footer>
        </div>
      </div>
    `;

    document.body.appendChild(div);
    this.dom = div;
  }

  _attachEvents() {
    this._keyHandler = (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') {
        if (this.dossierOpen) {
          this.toggleDossier();
        } else {
          this.stop();
        }
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (!this.dossierOpen) this.setSector(this.currentSector + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (!this.dossierOpen) this.setSector(this.currentSector - 1);
      } else if (e.key === 'p' || e.key === 'P') {
        this.togglePerspective();
      } else if (e.key === 'm' || e.key === 'M') {
        this.toggleDossier();
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    this.dom.querySelector('#btnPrevSector')?.addEventListener('click', () => this.setSector(this.currentSector - 1));
    this.dom.querySelector('#btnNextSector')?.addEventListener('click', () => this.setSector(this.currentSector + 1));
    this.dom.querySelector('#btnTogglePerspCinematic')?.addEventListener('click', () => this.togglePerspective());
    this.dom.querySelector('#btnOpenDossier')?.addEventListener('click', () => this.toggleDossier());
    this.dom.querySelector('#btnCloseDossier')?.addEventListener('click', () => this.toggleDossier());
    this.dom.querySelector('#btnCloseDossierBottom')?.addEventListener('click', () => this.toggleDossier());
    this.dom.querySelector('#btnExitCinematic')?.addEventListener('click', () => this.stop());
  }

  _detachEvents() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  _updateTelemetryText() {
    if (!this.dom) return;
    const cur = this.sectors[this.currentSector];
    const sName = this.dom.querySelector('#droneSectorName');
    const sSub = this.dom.querySelector('#droneSectorSub');
    const sCoord = this.dom.querySelector('#droneCoord');
    const sDrone = this.dom.querySelector('#droneDroneName');
    const sDesc = this.dom.querySelector('#droneDescPill');
    const sCounter = this.dom.querySelector('#sectorCounter');

    if (sName) sName.textContent = cur.name;
    if (sSub) sSub.textContent = cur.sub;
    if (sCoord) sCoord.textContent = cur.coord;
    if (sDrone) sDrone.textContent = cur.drone;
    if (sDesc) sDesc.textContent = cur.desc;
    if (sCounter) sCounter.textContent = `${this.currentSector + 1} / ${this.sectors.length}`;
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;

    const cur = this.sectors[this.currentSector];
    if (this.time >= cur.duration) {
      this.setSector(this.currentSector + 1);
      return;
    }

    // Normalized progress in current sector (0 to 1) with smooth cosine ease
    const rawT = clamp(this.time / cur.duration, 0, 1);
    const easeT = 0.5 - 0.5 * Math.cos(rawT * Math.PI);

    // Compute camera position with gentle drone sway
    const cam = this.game.renderer.camera;
    const p = new THREE.Vector3().lerpVectors(cur.startPos, cur.endPos, easeT);
    p.y += Math.sin(this.time * 0.75) * 0.35;
    p.x += Math.cos(this.time * 0.5) * 0.25;

    // Look target
    const target = cur.lookTarget.clone();
    target.y += Math.sin(this.time * 0.4) * 0.2;

    cam.position.copy(p);
    cam.lookAt(target);
    cam.updateMatrixWorld();

    // Update real-time elevation telemetry
    const elSpan = this.dom?.querySelector('#droneElevation');
    if (elSpan) {
      const heading = Math.round(((Math.atan2(target.x - p.x, target.z - p.z) * 180 / Math.PI + 360) % 360));
      elSpan.textContent = `ALT: ${p.y.toFixed(1)}M · BRG: ${heading}° · FLIR PASSIVE`;
    }
  }
}
