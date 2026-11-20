import * as THREE from 'three';

export class Multiplayer {
  constructor(game) {
    this.g = game;
    this.id = '';
    this.room = '';
    this.ws = null;
    this.peers = new Map();
    this.remote = new Map();
    this.last = 0;
    this.mic = null;
    this.micAnalyser = null;
    this.micData = null;
    this.isSpeaking = false;
    this.hostId = '';
    this.playerCount = 1;
    this.playerName = localStorage.getItem('atomicfrontline.callsign') || `OPERATOR_${Math.floor(100 + Math.random() * 900)}`;
    this.googleCredential = '';
    this.identityProvider = '';
    game.lobby?.setOperatorName(this.playerName);
    this.onlinePlayers = [];
    this.pendingSocketActions = [];
    this.selectedMode = 'tdm';
    this.isQuickMatch = false;

    this.panel = document.createElement('section');
    this.panel.className = 'mp-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'Online Multiplayer and Voice Chat');
    this.panel.innerHTML = `
      <header class="mp-head">
        <span class="mp-mark">A</span>
        <div>
          <b>MULTIPLAYER & VOICE COMMS</b>
          <small>PUBLIC MATCHMAKING · SQUAD VOICE · 8 OPERATORS</small>
        </div>
        <button class="mp-close" data-close aria-label="Close multiplayer">×</button>
      </header>
      
      <div class="mp-entry" data-entry>
        <div class="mp-quick-section">
          <div class="mp-mode-pills">
            <button class="mp-pill on" data-set-mode="tdm">TEAM DEATHMATCH</button>
            <button class="mp-pill" data-set-mode="gungame">GUN GAME (ARMS RACE)</button>
            <button class="mp-pill" data-set-mode="ffa">FREE FOR ALL</button>
            <button class="mp-pill" data-set-mode="duel">1 VS 1 DUEL</button>
          </div>
          <button class="mp-primary mp-quick-cta" data-quick>
            <span class="mp-plus">▶</span>
            <span>
              <b>FIND MATCH · QUICK PLAY</b>
              <small>1-Click instant drop-in · auto-matched with live operators & bots</small>
            </span>
          </button>
        </div>

        <div class="mp-comms-card">
          <div class="mp-comms-head">
            <span>🎙️ TACTICAL VOICE COMMS</span>
            <button class="mp-voice-btn" data-voice aria-pressed="false">ENABLE MIC</button>
          </div>
          <div class="mp-meter-track"><i data-meter style="width:0%"></i></div>
          <small class="mp-comms-tip">Clear 48kHz audio comms with low-latency squad transmission.</small>
        </div>

        <div class="mp-squad-card">
          <div class="mp-party-label"><span>YOUR SQUAD</span><span data-online-count>CONNECT TO SEE ONLINE</span></div>
          <label class="mp-name">YOUR CALLSIGN <input data-name maxlength="20" value="${this.playerName}" placeholder="Choose your callsign" autocomplete="nickname"></label>
          <div class="mp-add-friend"><input data-friend-name maxlength="20" placeholder="Friend's callsign"><button type="button" data-add-friend>ADD FRIEND</button></div>
          <div class="mp-roster mp-friends" data-friends></div>
          <p class="mp-empty-friends" data-empty-friends>You haven't added any friends yet. Add a friend's callsign above to build your squad.</p>
        </div>
        <p class="mp-status" data-status role="status" aria-live="polite">Connect to the game service to see your friends online.</p>
      </div>

      <div class="mp-incoming" data-incoming hidden></div>

      <div class="mp-lobby" data-lobby hidden>
        <div class="mp-room-heading">
          <div><span class="mp-overline">WARZONE LOBBY</span><h2 data-active-room>MATCH ACTIVE</h2></div>
          <span class="mp-lock" data-badge>LIVE MATCH</span>
        </div>
        <div class="mp-actions">
          <button class="mp-voice" data-voice aria-pressed="false">VOICE OFF</button>
        </div>
        <div class="mp-party-label"><span>CONNECTED OPERATORS</span><span data-count>1 / 8 READY</span></div>
        <div class="mp-roster" data-roster></div>
        <div class="mp-lobby-state" data-lobby-state><i></i><span>Live match active. Reinforcements engaged.</span></div>
        <div class="lobby-modes">
          <strong>VOTE NEXT MISSION</strong>
          <button data-mode="tdm">TEAM DEATHMATCH<small>Two squads · 50 kill limit</small></button>
          <button data-mode="gungame">GUN GAME · ARMS RACE<small>Weapon tier upgrade on every elimination</small></button>
          <button data-mode="ffa">FREE FOR ALL<small>Solo survival · 25 kill limit</small></button>
          <button data-mode="duel">1 VS 1 DUEL<small>Head-to-head showdown</small></button>
        </div>
        <p class="mp-status" data-status role="status" aria-live="polite">Connected to live server.</p>
        <small class="mp-id" data-id></small>
        <button class="mp-leave" data-leave>Leave match</button>
      </div>
    `;

    document.body.append(this.panel);

    this.panel.addEventListener('click', (e) => {
      const modePill = e.target.closest('[data-set-mode]');
      if (modePill) {
        this.selectedMode = modePill.dataset.setMode;
        this.panel.querySelectorAll('[data-set-mode]').forEach((b) => b.classList.toggle('on', b === modePill));
        this.g.audio.ui('click');
        return;
      }
      const a = e.target.closest('[data-quick],[data-add-friend],[data-invite-friend],[data-accept-invite],[data-decline-invite],[data-voice],[data-close],[data-leave],[data-mode]');
      if (!a) return;
      if (a.hasAttribute('data-close')) this.close();
      else if (a.hasAttribute('data-quick')) this.quickMatch(this.selectedMode);
      else if (a.hasAttribute('data-add-friend')) this.addFriend();
      else if (a.hasAttribute('data-invite-friend')) this.inviteFriend(a.dataset.inviteFriend);
      else if (a.hasAttribute('data-accept-invite')) this.respondInvite(a.dataset.acceptInvite, true);
      else if (a.hasAttribute('data-decline-invite')) this.respondInvite(a.dataset.declineInvite, false);
      else if (a.hasAttribute('data-voice')) this.voice();
      else if (a.hasAttribute('data-leave')) this.leaveRoom();
      else if (a.hasAttribute('data-mode') && this.id === this.hostId) this.send({ type: 'choose-mode', mode: a.dataset.mode });
    });

    this.panel.querySelector('[data-name]').addEventListener('change', (e) => this.setPlayerName(e.target.value));

    const btn = document.createElement('button');
    btn.className = 'mp-launch';
    btn.innerHTML = '<span aria-hidden="true">🌐</span> MULTIPLAYER & COMMS';
    btn.onclick = () => this.toggle();
    btn.setAttribute('aria-expanded', 'false');
    document.body.append(btn);
    this.launchButton = btn;

    this.onKeyDown = (e) => {
      if (e.key === 'Escape' && this.panel.classList.contains('open')) this.close();
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && this.g.started && !this.panel.classList.contains('open') && !this.g.menu?.isOpen) {
        this.voice();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
    this.refreshFriends();
  }

  status(t) {
    this.panel.querySelectorAll('[data-status]').forEach((node) => node.textContent = t);
  }

  ensureSocialConnection() {
    if (this.ws?.readyState === WebSocket.OPEN || this.ws?.readyState === WebSocket.CONNECTING) return;
    this._connectSocket();
  }

  setPlayerName(value, sync = true) {
    const clean = String(value || '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 20);
    if (clean.length < 3) return;
    this.playerName = clean;
    this.g.lobby?.setOperatorName(clean);
    const input = this.panel.querySelector('[data-name]');
    if (input && input.value !== clean) input.value = clean;
    if (sync && this.ws?.readyState === WebSocket.OPEN) this.send({ type: 'identify', name: clean, credential: this.googleCredential, provider: this.identityProvider });
  }

  setIdentity(credential, profile, provider = '') {
    this.googleCredential = credential || '';
    this.identityProvider = provider;
    if (profile?.name) {
      this.playerName = profile.name;
      const input = this.panel.querySelector('[data-name]');
      if (input) { input.value = profile.name; input.readOnly = true; }
    } else {
      this.playerName = `GUEST_${Math.floor(100 + Math.random() * 900)}`;
      const input = this.panel.querySelector('[data-name]');
      if (input) { input.value = this.playerName; input.readOnly = false; }
    }
    if (this.ws?.readyState === WebSocket.OPEN) this.send({ type: 'identify', name: this.playerName, credential: this.googleCredential, provider: this.identityProvider });
  }

  addFriend() {
    const input = this.panel.querySelector('[data-friend-name]');
    const name = String(input?.value || '').trim().replace(/\s+/g, '_').slice(0, 20);
    if (name.length < 3) return this.status('Enter your friend’s 3–20 character callsign.');
    if (name.toLowerCase() === this.playerName.toLowerCase()) return this.status('That is your own callsign.');
    if (!this.g.lobby?.addFriend(name)) return this.status('That friend is already on your list.');
    if (input) input.value = '';
    this.refreshFriends();
    this.status(`${name} added to your squad list. They must use the same game service to appear online.`);
  }

  refreshFriends() {
    const root = this.panel.querySelector('[data-friends]');
    if (!root) return;
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const friends = this.g.lobby?.friends || [];
    root.innerHTML = friends.map((friend) => {
      const online = this.onlinePlayers.some((p) => p.toLowerCase() === friend.name.toLowerCase());
      return `<div class="mp-player ${online ? 'online' : 'offline'}"><span><i></i>${esc(friend.name)}</span><small>${online ? 'ONLINE' : 'OFFLINE'}</small>${online ? `<button type="button" data-invite-friend="${esc(friend.name)}">INVITE</button>` : ''}</div>`;
    }).join('');
    this.panel.querySelector('[data-empty-friends]').hidden = friends.length > 0;
  }

  inviteFriend(name) {
    if (this.ws?.readyState !== WebSocket.OPEN) {
      if (this.ws?.readyState === WebSocket.CONNECTING) this.pendingSocketActions.push(() => this.inviteFriend(name));
      else this._connectSocket(() => this.inviteFriend(name));
      return this.status('Connecting to the game service…');
    }
    this.setPlayerName(this.panel.querySelector('[data-name]')?.value || this.playerName);
    this.send({ type: 'party-invite', to: name, mode: this.selectedMode, mapKey: this.g.selectedMap });
    this.status(`Sending a squad invite to ${name}…`);
  }

  respondInvite(party, accept) {
    this.send({ type: 'party-response', party, accept });
    this.panel.querySelector('[data-incoming]').hidden = true;
    this.status(accept ? 'Joining your friend’s squad…' : 'Invite declined.');
  }

  open() {
    this.panel.classList.add('open');
    this.launchButton?.setAttribute('aria-expanded', 'true');
    this.ensureSocialConnection();
  }

  close() {
    this.panel.classList.remove('open');
    this.launchButton?.setAttribute('aria-expanded', 'false');
  }

  toggle() {
    this.panel.classList.contains('open') ? this.close() : this.open();
  }

  quickMatch(mode = 'tdm') {
    this.selectedMode = mode;
    this.isQuickMatch = true;
    this.setPlayerName(this.panel.querySelector('[data-name]')?.value || this.playerName);
    this.status(`Finding public ${mode.toUpperCase()} match...`);

    let didLaunch = false;
    const fallbackTimer = setTimeout(() => {
      if (!didLaunch && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
        didLaunch = true;
        this.status('Matchmaking server busy · Deploying local combat simulation');
        this.close();
        this.g.menu?.close();
        this.g.startMatch(mode, this.g.selectedMap);
        if (!this.g.input.touchActive) this.g.input.lock();
        this.g.hud?.banner('COMBAT DEPLOYED', `${mode.toUpperCase()} · LIVE FIRE ACTIVE`, 3.0, 'ally');
      }
    }, 2800);

    const proceed = () => {
      clearTimeout(fallbackTimer);
      didLaunch = true;
      this.ws.send(JSON.stringify({ type: 'quick-match', mode, name: this.playerName, mapKey: this.g.selectedMap }));
    };

    if (this.ws?.readyState === WebSocket.OPEN) {
      proceed();
      return;
    }
    this._connectSocket(proceed);
  }

  _connectSocket(onOpen) {
    if (this.ws?.readyState === WebSocket.OPEN) { onOpen?.(); return; }
    if (this.ws?.readyState === WebSocket.CONNECTING) { if (onOpen) this.pendingSocketActions.push(onOpen); return; }
    this.status('Connecting to multiplayer network...');
    const configuredRelay = import.meta.env.VITE_MULTIPLAYER_URL;
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const relayUrl = configuredRelay || `${protocol}//${location.host}/multiplayer`;
    const socket = new WebSocket(relayUrl);
    this.ws = socket;
    socket.onopen = () => {
      this.setPlayerName(this.panel.querySelector('[data-name]')?.value || this.playerName, false);
      socket.send(JSON.stringify({ type: 'identify', name: this.playerName, credential: this.googleCredential, provider: this.identityProvider }));
      onOpen?.();
      for (const action of this.pendingSocketActions.splice(0)) action();
    };
    socket.onmessage = (e) => { try { this.message(JSON.parse(e.data)); } catch (error) { console.warn('Invalid multiplayer message', error); } };
    socket.onerror = () => this.status('Game service is unreachable. Start the game server or ask the party host to reopen it.');
    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.room) this.status('Disconnected from match. Reopen multiplayer to reconnect.');
      else this.status('Offline. Reopen multiplayer to reconnect.');
    };
  }

  message(m) {
    if (m.type === 'welcome') {
      this.id = m.id;
      this.panel.querySelector('[data-id]').textContent = `OPERATOR ID · ${this.id}`;
      this.renderRoster();
    }
    if (m.type === 'joined') {
      this.room = m.room;
      if (m.mapKey === 'airdrop' || m.mapKey === 'dockyard') this.g.selectedMap = m.mapKey;
      this.hostId = m.hostId;
      this.playerCount = m.count;
      this.team = m.team;
      this.g.player.team = m.team;
      this.panel.dataset.connected = 'true';
      this.panel.querySelector('[data-entry]').hidden = true;
      this.panel.querySelector('[data-lobby]').hidden = false;
      this.panel.querySelector('[data-active-room]').textContent = `${(m.mode || this.selectedMode).toUpperCase()} · SQUAD MATCH`;
      this.renderLobby();
      this.status('Your squad is deployed.');
      for (const p of m.roster || []) {
        this.makeAvatar(p.id, p.name, p.team);
        this.ensureVoice(p.id, true);
      }
      // If player clicked quick match or auto-connect, drop directly into the action
      if (this.isQuickMatch || !this.g.started) {
        this.close();
        this.g.menu?.close();
        const mode = m.mode || this.selectedMode || 'tdm';
        this.g.startMatch(mode, m.mapKey || this.g.selectedMap);
        this.g.paused = false;
        if (!this.g.input.touchActive) this.g.input.lock();
        this.g.hud.banner(`WARZONE: ${this.room}`, `${mode.toUpperCase()} · LIVE FIRE ACTIVE`, 3.5, 'ally');
      }
    }
    if (m.type === 'peer-joined') {
      this.playerCount = m.count;
      this.hostId = m.hostId;
      this.makeAvatar(m.id, m.name, m.team);
      this.ensureVoice(m.id, true);
      this.renderLobby();
      this.status(`${m.name} joined the squad.`);
      this.g.hud.banner('OPERATOR DEPLOYED', `${m.name.toUpperCase()} HAS JOINED THE MATCH`, 2.5, m.team === this.team ? 'ally' : 'enemy');
      this.g.audio.ui('streak');
    }
    if (m.type === 'peer-left') {
      this.remove(m.id);
      this.playerCount = m.count;
      this.hostId = m.hostId;
      this.renderLobby();
      this.status('An operator disconnected.');
    }
    if (m.type === 'online-list') {
      this.onlinePlayers = (m.players || []).filter((name) => String(name).toLowerCase() !== this.playerName.toLowerCase());
      this.panel.querySelector('[data-online-count]').textContent = this.onlinePlayers.length > 0 ? `${this.onlinePlayers.length} ONLINE` : 'NO PLAYERS ONLINE';
      this.refreshFriends();
    }
    if (m.type === 'party-invitation') {
      const region = this.panel.querySelector('[data-incoming]');
      const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      region.innerHTML = `<div><b>${esc(m.from)} invited you to a squad</b><small>${esc((m.mode || 'tdm').toUpperCase())} · ${m.mapKey === 'airdrop' ? 'AIRDROP WARZONE' : 'DOCKYARD HARBOR'}</small></div><button type="button" data-accept-invite="${esc(m.party)}">ACCEPT</button><button type="button" data-decline-invite="${esc(m.party)}">DECLINE</button>`;
      region.hidden = false; this.open(); this.status(`Squad invite from ${m.from}.`);
    }
    if (m.type === 'party-invite-sent') this.status(`Squad invite sent to ${m.to}. Waiting for them to accept…`);
    if (m.type === 'party-declined') this.status(`${m.name} declined the squad invite.`);
    if (m.type === 'party-member-joined') this.status(`${m.name} joined your squad. Deploying…`);
    if (m.type === 'party-expired') this.status('The party host went offline.');
    if (m.type === 'state') {
      const p = this.remote.get(m.id);
      if (p && m.state) {
        p.target.set(m.state.x, m.state.y, m.state.z);
        p.yaw = m.state.yaw;
      }
    }
    if (m.type === 'shot') this.receiveShot(m.id, m.team, m.shot);
    if (m.type === 'player-down' && m.killer === this.id) {
      const team = this.g.player.team === 0 ? 0 : 1;
      this.g.mode.score[team]++;
      this.g.matchStats.kills++;
      this.g.hud.score('ENEMY PLAYER KILLED', 100);
      if (this.g.mode.score[team] >= this.g.mode.scoreLimit) this.g.match.end();
    }
    if (m.type === 'voice-ready' && this.mic && this.id < m.id) {
      this.ensureVoice(m.id, true);
    }
    if (m.type === 'voice-active') {
      const p = this.remote.get(m.id);
      this.g.hud?.setVoiceIndicator(m.active, p?.name || 'SQUAD MATE');
    }
    if (m.type === 'match-mode') {
      this.status(`${m.mode.toUpperCase()} STARTING`);
      this.close();
      this.g.menu?.close();
      this.g.paused = false;
      this.g.startMatch(m.mode);
      if (!this.g.input.touchActive) this.g.input.lock();
    }
    if (m.type === 'signal') this.signal(m.from, m.signal);
    if (m.type === 'error') this.status(m.message);
  }

  makeAvatar(id, name, team = 1) {
    if (this.remote.has(id)) return;
    const character = this.g.charTemplate.instance(team);
    const root = character.root;
    const proxy = { position: new THREE.Vector3(), team, alive: true, health: 100, stats: { kills: 0, deaths: 0, assists: 0, score: 0 } };
    this.g.renderer.scene.add(root);
    root.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.g.materials.applyIndoor(m); });
    this.remote.set(id, { root, character, target: new THREE.Vector3(), yaw: 0, name, team, proxy });
    this.renderRoster();
  }

  renderRoster() {
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const remote = [...this.remote].map(([id, p]) => `<div class="mp-player"><span><i></i>${esc(p.name)}</span><small>ID · ${esc(id)}</small></div>`);
    const local = `<div class="mp-player own"><span><i></i>${esc(this.playerName)} <b>YOU</b></span><small>${this.id ? 'ID · ' + esc(this.id) : 'READY'}</small></div>`;
    this.panel.querySelector('[data-roster]').innerHTML = local + remote.join('');
    this.panel.querySelector('[data-count]').textContent = `${this.playerCount} / 8 OPERATORS`;
  }

  renderLobby() {
    this.panel.querySelectorAll('[data-mode]').forEach((b) => {
      b.disabled = this.id !== this.hostId;
    });
    this.renderRoster();
  }

  leaveRoom() {
    const socket = this.ws;
    this.ws = null;
    socket?.close();
    if (this.mic) {
      this.mic.getTracks().forEach((t) => t.stop());
      this.mic = null;
    }
    for (const pc of this.peers.values()) pc.close();
    this.peers.clear();
    this.panel.querySelectorAll('[data-voice]').forEach((b) => {
      b.textContent = 'ENABLE MIC';
      b.setAttribute('aria-pressed', 'false');
    });
    this.room = '';
    this.id = '';
    this.hostId = '';
    this.playerCount = 1;
    this.panel.dataset.connected = 'false';
    for (const id of [...this.remote.keys()]) this.remove(id);
    this.panel.querySelector('[data-lobby]').hidden = true;
    this.panel.querySelector('[data-entry]').hidden = false;
    this.status('Match exited. You can quick match or host another game.');
  }

  remove(id) {
    const p = this.remote.get(id);
    if (p) {
      this.g.renderer.scene.remove(p.root);
      p.character.mixer.stopAllAction();
      this.remote.delete(id);
    }
    const pc = this.peers.get(id);
    pc?.close();
    this.peers.delete(id);
    this.renderRoster();
  }

  async voice() {
    try {
      if (!this.mic) {
        this.mic = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });

        // Set up real-time audio volume analyser for visualizer
        try {
          const actx = this.g.audio.ctx || new AudioContext();
          if (actx.state === 'suspended') await actx.resume();
          const src = actx.createMediaStreamSource(this.mic);
          this.micAnalyser = actx.createAnalyser();
          this.micAnalyser.fftSize = 64;
          this.micData = new Uint8Array(this.micAnalyser.frequencyBinCount);
          src.connect(this.micAnalyser);
        } catch (e) {
          console.warn('Mic analyser fallback:', e);
        }

        this.panel.querySelectorAll('[data-voice]').forEach((b) => {
          b.textContent = 'MIC ON · BROADCASTING';
          b.setAttribute('aria-pressed', 'true');
        });
        this.send({ type: 'voice-ready' });
        for (const id of this.remote.keys()) this.ensureVoice(id, true);
        this.status('Microphone live. Talking to squad.');
        this.g.hud.banner('VOICE COMMS ONLINE', 'MICROPHONE ACTIVE · KEY M TO MUTE', 2.5, 'ally');
        this.g.audio.ui('click');
      } else {
        this.mic.getTracks().forEach((t) => t.stop());
        this.mic = null;
        this.micAnalyser = null;
        for (const pc of this.peers.values()) pc.close();
        this.peers.clear();
        this.panel.querySelectorAll('[data-voice]').forEach((b) => {
          b.textContent = 'ENABLE MIC';
          b.setAttribute('aria-pressed', 'false');
        });
        const meter = this.panel.querySelector('[data-meter]');
        if (meter) meter.style.width = '0%';
        this.g.hud?.setVoiceIndicator(false);
        this.status('Voice comms muted.');
        this.g.hud.banner('VOICE MUTED', 'MICROPHONE DEACTIVATED', 2);
      }
    } catch {
      this.status('Microphone permission unavailable or denied.');
      // Simulated tactical comms feedback
      this.g.hud.banner('RADIO COMMS', 'SQUAD RADIO ONLINE (SIMULATED)', 2.5, 'ally');
    }
  }

  ensureVoice(id, renegotiate = false) {
    if (!this.mic) return;
    let pc = this.peers.get(id);
    if (!pc) {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      this.peers.set(id, pc);
      for (const t of this.mic.getTracks()) pc.addTrack(t, this.mic);
      pc.onicecandidate = (e) => {
        if (e.candidate) this.send({ type: 'signal', to: id, signal: { candidate: e.candidate } });
      };
      pc.ontrack = (e) => {
        const a = new Audio();
        a.srcObject = e.streams[0];
        a.autoplay = true;
        a.play().catch(() => {});
      };
    }
    if (renegotiate && this.id < id) this.offer(id, pc);
  }

  async offer(id, pc) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.send({ type: 'signal', to: id, signal: { description: pc.localDescription } });
  }

  async signal(id, s) {
    try {
      this.ensureVoice(id);
      const pc = this.peers.get(id);
      if (!pc) return;
      if (s.description) {
        await pc.setRemoteDescription(s.description);
        if (s.description.type === 'offer') {
          const a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          this.send({ type: 'signal', to: id, signal: { description: pc.localDescription } });
        } else this.ensureVoice(id, true);
      } else if (s.candidate) await pc.addIceCandidate(s.candidate);
    } catch (e) {
      console.warn('Voice negotiation:', e);
    }
  }

  send(m) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  sendShot(origin, dir, near, far, range, team) {
    if (!this.room || !this.g.started) return;
    this.send({ type: 'shot', shot: { origin: origin.toArray(), dir: dir.toArray(), near, far, range, team } });
  }

  receiveShot(id, team, shot) {
    const r = this.remote.get(id), p = this.g.player;
    if (!r || !p.alive || !shot || (this.g.mode.teams && team === p.team)) return;
    const origin = new THREE.Vector3(...shot.origin);
    const dir = new THREE.Vector3(...shot.dir).normalize();
    const target = p.position.clone().add(new THREE.Vector3(0, 1.05, 0));
    const to = target.sub(origin);
    const along = to.dot(dir);
    if (along < 0 || along > Math.min(220, Number(shot.range) || 120)) return;
    const closest = origin.clone().addScaledVector(dir, along);
    if (closest.distanceTo(target) > 0.62 || !this.g.physics.lineOfSight(origin, target)) return;
    const value = Number.isFinite(along < 35 ? shot.near : shot.far) ? (along < 35 ? shot.near : shot.far) : 20;
    const damage = Math.max(1, Math.min(100, value));
    const wasAlive = p.alive;
    r.proxy.position.copy(r.target);
    p.takeDamage(damage, r.proxy, { type: 'bullet', origin, point: closest, dir, weapon: null, distance: along });
    if (wasAlive && !p.alive) this.send({ type: 'player-down', killer: id });
  }

  update(dt) {
    // Process real-time voice meter and speaking state
    if (this.micAnalyser && this.micData) {
      this.micAnalyser.getByteFrequencyData(this.micData);
      let sum = 0;
      for (let i = 0; i < this.micData.length; i++) sum += this.micData[i];
      const avg = sum / this.micData.length;
      const level = Math.min(100, Math.round((avg / 128) * 100));
      const meterEl = this.panel.querySelector('[data-meter]');
      if (meterEl) meterEl.style.width = `${level}%`;
      const speaking = level > 12;
      if (speaking !== this.isSpeaking) {
        this.isSpeaking = speaking;
        this.send({ type: 'voice-active', active: speaking });
        this.g.hud?.setVoiceIndicator(speaking, this.playerName || 'YOU');
      }
    }

    if (!this.room || this.ws?.readyState !== WebSocket.OPEN) return;
    this.last += dt;
    if (this.last >= 0.05) {
      this.last = 0;
      const p = this.g.player.position;
      this.send({ type: 'state', state: { x: p.x, y: p.y, z: p.z, yaw: this.g.player.yaw } });
    }
    for (const r of this.remote.values()) {
      r.root.position.lerp(r.target, Math.min(1, dt * 12));
      r.root.rotation.y = r.yaw;
      r.proxy.position.copy(r.root.position);
      r.character.mixer.update(dt);
    }
  }
}
