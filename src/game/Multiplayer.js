import * as THREE from 'three';
import { fxFor } from '../config/WeaponFx.js';
import { G } from '../core/Physics.js';

const REMOTE_FX = fxFor({ id: 'remote', cls: 'Assault Rifle' });

export class Multiplayer {
  /** How far behind the newest snapshot remote players are rendered (ms). Three snapshot intervals (30 Hz send) plus
   *  a little slack: always enough history to have two snapshots to interpolate between, small enough to stay
   *  responsive. */
  static INTERP_DELAY = 110;
  /** A packet older than this is ignored when estimating the clock offset (it means the sender went quiet, not
   *  that the network is slow). */
  static MAX_ESTIMATE_DELAY = 1000;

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
    this.selectedMode = 'br';
    this.isQuickMatch = false;
    this.currentParty = {
      id: 'SOLO_' + Math.floor(1000 + Math.random() * 9000),
      code: `AF-${Math.floor(1000 + Math.random() * 9000)}`,
      hostId: this.id || 'LOCAL_HOST',
      mode: 'br',
      mapKey: 'ashfall',
      members: [
        { id: this.id || 'LOCAL_HOST', name: this.playerName, level: 50, avatar: 'recon', weapon: 'm4', ready: true, isHost: true }
      ],
      maxSize: 4,
    };
    this.playerLevel = 50;

    this.panel = document.createElement('section');
    this.panel.className = 'mp-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', 'Online Multiplayer and Voice Chat');
    this.panel.innerHTML = `
      <header class="mp-head">
        <span class="mp-mark">A</span>
        <div>
          <b>MULTIPLAYER & VOICE COMMS</b>
          <small>SQUAD VOICE · FRIEND INVITES</small>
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
              <b>PLAY VS AI OPERATORS</b>
              <small>Instant local match · no player search or wait</small>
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
      this.playerLevel = profile.level || 50;
      const input = this.panel.querySelector('[data-name]');
      if (input) { input.value = profile.name; input.readOnly = true; }
    } else {
      this.playerName = `GUEST_${Math.floor(100 + Math.random() * 900)}`;
      this.playerLevel = 50;
      const input = this.panel.querySelector('[data-name]');
      if (input) { input.value = this.playerName; input.readOnly = false; }
    }
    if (this.currentParty && this.currentParty.members[0]) {
      this.currentParty.members[0].name = this.playerName;
      this.currentParty.members[0].level = this.playerLevel;
      this.g.lobby?.setPartyMembers(this.currentParty.members);
      this.g.menu?.onPartyUpdated?.(this.currentParty);
    }
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.send({
        type: 'identify',
        name: this.playerName,
        level: this.playerLevel,
        weapon: this.g.currentWeapon?.id || 'm4',
        credential: this.googleCredential,
        provider: this.identityProvider,
      });
    }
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
    this.status(`Starting local ${mode.toUpperCase()} match against AI operators.`);
    this.close();
    this.g.menu?.close();
    this.g.startMatch(mode, this.g.selectedMap);
    if (!this.g.input.touchActive) this.g.input.lock();
    this.g.hud?.banner('COMBAT DEPLOYED', `${mode.toUpperCase()} · AI OPERATORS ENGAGED`, 3.0, 'ally');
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
      if (['airdrop', 'dockyard', 'ashfall'].includes(m.mapKey)) this.g.selectedMap = m.mapKey;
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
      // The relay sends either plain callsign strings (older builds) or { name, room } objects (current build).
      // Normalise to name strings here: every consumer (refreshFriends and the Menu home/friends lists) calls
      // .toLowerCase() on each entry, so an object would throw "p.toLowerCase is not a function" and break the
      // see-online / invite flow. Filtering also drops our own callsign and any empty entry.
      this.onlinePlayers = (m.players || [])
        .map((p) => (typeof p === 'string' ? p : p?.name))
        .filter((name) => name && String(name).toLowerCase() !== this.playerName.toLowerCase());
      this.panel.querySelector('[data-online-count]').textContent = this.onlinePlayers.length > 0 ? `${this.onlinePlayers.length} ONLINE` : 'NO PLAYERS ONLINE';
      this.refreshFriends();
    }
    if (m.type === 'party-invitation') {
      const region = this.panel.querySelector('[data-incoming]');
      const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      region.innerHTML = `<div><b>${esc(m.from)} invited you to a squad</b><small>${esc((m.mode || 'tdm').toUpperCase())} · ${m.mapKey === 'ashfall' ? 'ASHFALL CITY' : m.mapKey === 'airdrop' ? 'AIRDROP WARZONE' : 'DOCKYARD HARBOR'}</small></div><button type="button" data-accept-invite="${esc(m.party)}">ACCEPT</button><button type="button" data-decline-invite="${esc(m.party)}">DECLINE</button>`;
      region.hidden = false; this.open(); this.status(`Squad invite from ${m.from}.`);
    }
    if (m.type === 'party-invite-sent') this.status(`Squad invite sent to ${m.to}. Waiting for them to accept…`);
    if (m.type === 'party-declined') this.status(`${m.name} declined the squad invite.`);
    if (m.type === 'party-member-joined') this.status(`${m.name} joined your squad. Deploying…`);
    if (m.type === 'party-expired') this.status('The party host went offline.');
    if (m.type === 'state') {
      const p = this.remote.get(m.id);
      if (p && m.state) {
        // Keep a short timestamped history instead of only the newest target: remote players are rendered at
        // (clock - INTERP_DELAY), so a late or dropped packet does not teleport them. See _sampleRemote().
        // The server stamps each packet (ts, epoch ms) so every client shares one timeline. If the relay is an
        // older build without `ts`, fall back to the local receive time — interpolation still smooths the motion,
        // it just cannot compensate for network delay.
        p.snapshots.push({ t: Date.now(), ts: m.ts ?? Date.now(), x: m.state.x, y: m.state.y, z: m.state.z, yaw: m.state.yaw });
        if (p.snapshots.length > 24) p.snapshots.shift();
        p.target.set(m.state.x, m.state.y, m.state.z);
        p.yaw = m.state.yaw;
      }
    }
    if (m.type === 'shot') this.receiveShot(m.id, m.team, m.shot);
    if (m.type === 'player-down' && m.killer === this.id) {
      const g = this.g, mode = g.mode;
      g.matchStats.kills++;
      g.player.stats.kills++; // personal kills: scoreboard, end-of-match ranking, and the FFA/gungame win check
      g.hud.score('ENEMY PLAYER KILLED', 100);
      // Mirror Match.onKill: team modes score into mode.score[team]; FFA/gungame are won on individual kills.
      // The old code always bumped mode.score[team] and tested it, which mis-ended FFA matches and never counted
      // the player's own kills.
      if (mode.teams) {
        const team = g.player.team === 0 ? 0 : 1;
        mode.score[team]++;
        if (mode.score[team] >= mode.scoreLimit) g.match.end();
      } else if (g.player.stats.kills >= mode.scoreLimit) {
        g.match.end();
      }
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
    if (m.type === 'party-update') {
      this.currentParty = m.party;
      if (m.party.mode && ['br', 'strike'].includes(m.party.mode)) {
        this.selectedMode = m.party.mode;
      }
      this.g.lobby?.setPartyMembers(m.party.members);
      this.g.menu?.onPartyUpdated?.(m.party);
    }
    if (m.type === 'party-error') {
      this.status(m.message);
      this.g.hud?.banner('SQUAD NOTICE', m.message, 3.5, 'enemy');
      this.g.menu?.setPartyError?.(m.message);
    }
    if (m.type === 'party-kicked') {
      this.status(m.message || 'Removed from squad.');
      this.g.hud?.banner('REMOVED FROM SQUAD', 'You have been removed from the party.', 3.5, 'enemy');
      this.g.menu?.onPartyKicked?.(m.message);
    }
    if (m.type === 'party-match-start') {
      this.status(`DEPLOYING SQUAD MATCH: ${(m.mode || 'br').toUpperCase()}`);
      this.close();
      this.g.menu?.close();
      this.g.paused = false;
      this.g.startMatch(m.mode || 'br', m.mapKey || 'ashfall');
      if (!this.g.input.touchActive) this.g.input.lock();
      this.g.hud?.banner('SQUAD DEPLOYED', 'ALL OPERATORS DROPPING INTO THE WARZONE', 3.5, 'ally');
    }
    if (m.type === 'error') this.status(m.message);
  }

  joinPartyByCode(code) {
    this.ensureSocialConnection();
    this.send({ type: 'party-join-code', code: String(code || '').trim().toUpperCase() });
  }

  setPartyReady(ready) {
    this.send({ type: 'party-ready', ready: Boolean(ready) });
    if (this.currentParty) {
      const me = this.currentParty.members.find((m) => m.id === this.id || m.name.toLowerCase() === this.playerName.toLowerCase());
      if (me) me.ready = Boolean(ready);
      this.g.lobby?.setPartyMembers(this.currentParty.members);
      this.g.menu?.onPartyUpdated?.(this.currentParty);
    }
  }

  setPartyMode(mode, mapKey = 'ashfall') {
    this.selectedMode = mode;
    this.send({ type: 'party-set-mode', mode, mapKey });
    // The offline solo party is created with hostId 'LOCAL_HOST' before the network identity is
    // known, so `hostId === this.id` is false for the local host. That made the dock mode pill
    // switch the map to Dockyard but leave the party mode at 'br', so the active highlight never
    // moved and the STRIKE SQUAD pill looked dead. Treat the local placeholder as us.
    const selfId = this.id || 'LOCAL_HOST';
    const isLocalHost = !!this.currentParty && (
      this.currentParty.hostId === selfId
      || this.currentParty.hostId === 'LOCAL_HOST'
      || this.currentParty.members?.some((m) => m.isHost && (m.id === selfId || m.id === this.id))
    );
    if (isLocalHost) {
      this.currentParty.mode = mode;
      this.currentParty.mapKey = mapKey;
      this.g.menu?.onPartyUpdated?.(this.currentParty);
    }
  }

  setPartyWeapon(weapon) {
    this.send({ type: 'party-set-weapon', weapon });
  }

  kickPartyMember(targetId) {
    this.send({ type: 'party-kick', targetId });
  }

  leaveParty() {
    this.send({ type: 'party-leave' });
    this.currentParty = {
      id: 'SOLO_' + Math.floor(1000 + Math.random() * 9000),
      code: `AF-${Math.floor(1000 + Math.random() * 9000)}`,
      hostId: this.id || 'LOCAL_HOST',
      mode: this.selectedMode || 'br',
      mapKey: 'ashfall',
      members: [
        { id: this.id || 'LOCAL_HOST', name: this.playerName, level: this.playerLevel || 50, avatar: 'recon', weapon: this.g.currentWeapon?.id || 'm4', ready: true, isHost: true }
      ],
      maxSize: 4,
    };
    this.g.lobby?.setPartyMembers(this.currentParty.members);
    this.g.menu?.onPartyUpdated?.(this.currentParty);
  }

  startPartyMatch() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.send({ type: 'party-start' });
    }
    // Instant fallback if running offline
    if (this.ws?.readyState !== WebSocket.OPEN) {
      const mode = this.currentParty?.mode || this.selectedMode || 'br';
      const mapKey = this.currentParty?.mapKey || this.g.selectedMap || 'ashfall';
      this.close();
      this.g.menu?.close();
      this.g.startMatch(mode, mapKey);
      if (!this.g.input.touchActive) this.g.input.lock();
      this.g.hud?.banner('WARZONE DEPLOYED', `${mode.toUpperCase()} · LIVE FIRE ACTIVE`, 3.0, 'ally');
    }
  }

  makeAvatar(id, name, team = 1) {
    if (this.remote.has(id)) return;
    const character = this.g.charTemplate.instance(team);
    const root = character.root;
    const proxy = { position: new THREE.Vector3(), team, alive: true, health: 100, stats: { kills: 0, deaths: 0, assists: 0, score: 0 } };
    this.g.renderer.scene.add(root);
    root.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.g.materials.applyIndoor(m); });
    this.remote.set(id, { root, character, target: new THREE.Vector3(), yaw: 0, name, team, proxy, snapshots: [] });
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
        }
        // An answer completes the negotiation. The old code re-offered here (ensureVoice(id, true)), so the
        // lower-id peer created a fresh offer on every answer it received — an endless offer/answer loop that
        // spam-renegotiated the connection. Both peers add their mic tracks before the first offer/answer, so the
        // initial exchange already negotiates both directions; a peer that enables its mic later is picked up by
        // the 'voice-ready' handler instead.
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
    // Third-person firing presentation: a visible tracer and muzzle flash from the remote shooter.
    const friendly = team === p.team;
    const maxRange = Math.min(300, Number(shot.range) || 120);
    const end = origin.clone().addScaledVector(dir, maxRange);
    const worldHit = this.g.physics.raycast(origin, dir, maxRange, G.WORLD);
    if (worldHit) end.copy(worldHit.point);
    this.g.effects.tracer(origin, end, { friendly, color: REMOTE_FX.color, width: REMOTE_FX.tracerWidth, streak: REMOTE_FX.streak, speed: REMOTE_FX.speed });
    this.g.effects.muzzleFlash(origin, dir, 1, false, REMOTE_FX);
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
    // 30 Hz state updates (was 20 Hz). The payload is four numbers, so the extra rate is cheap and it halves the
    // worst-case age of a remote position — the dominant term in "my teammate feels laggy".
    if (this.last >= 1 / 30) {
      this.last = 0;
      const p = this.g.player.position;
      this.send({ type: 'state', state: { x: p.x, y: p.y, z: p.z, yaw: this.g.player.yaw } });
    }
    for (const r of this.remote.values()) {
      // _sampleRemote() already interpolates between two snapshots, so the position is set directly. The old
      // `lerp(target, dt * 12)` chase was smoothing on top of an unsmoothed target: it lagged the newest packet by
      // ~100 ms, was frame-rate dependent, and doubled the smoothing now that interpolation does the job.
      this._sampleRemote(r, dt);
      r.root.position.copy(r.target);
      r.root.rotation.y = r.yaw;
      r.proxy.position.copy(r.root.position);
      r.character.mixer.update(dt);
    }
  }

  /**
   * Renders a remote player from the snapshot history at (clock - INTERP_DELAY) instead of chasing the newest
   * packet. This is the standard client-side interpolation trick: rendering slightly in the past gives the client
   * two snapshots to interpolate between, so packet jitter and a single dropped packet turn into smooth motion
   * instead of a stutter or a teleport.
   *
   * The timeline is the server's clock (each packet carries `ts`). The offset between the local clock and the
   * server clock is estimated from the smallest one-way delay seen so far, so jitter in when a packet arrives
   * does not move the rendered position. Without a server timestamp we fall back to the local receive time,
   * which still smooths motion but cannot compensate for network delay.
   */
  _sampleRemote(r, dt) {
    const s = r.snapshots;
    if (s.length < 2) return;
    const newest = s[s.length - 1];
    // Estimate the offset between the local clock and the server clock from the packet's one-way delay.
    //
    // The delay mixes two things: the real network latency and the difference between the server's clock and the
    // local one. Only the LATENCY part should be subtracted, and the best estimate of it is the SMALLEST delay
    // seen so far (jitter only ever adds time). A running minimum therefore converges on the true one-way delay
    // and ignores both jitter and clock skew beyond that minimum.
    //
    // Two guards: packets older than MAX_ESTIMATE_DELAY are ignored (the sender went quiet, so the delay is
    // not a network measurement), and the estimate is clamped to MAX_ESTIMATE_DELAY (a wildly different clock
    // must not push the render point minutes into the past).
    if (newest.ts) {
      const age = Date.now() - newest.ts;
      if (age >= 0 && age <= Multiplayer.MAX_ESTIMATE_DELAY) {
        r.clockOffset = r.clockOffset == null ? age : Math.min(r.clockOffset, age);
      }
    }
    const serverNow = Date.now() - (r.clockOffset ?? 0);
    const renderT = serverNow - Multiplayer.INTERP_DELAY;
    // Find the pair of snapshots that straddle renderT (newest first, so we take the last pair that starts at or
    // before renderT). If renderT is older than everything we have, hold the oldest snapshot.
    let a = s[0], b = s[1];
    for (let i = s.length - 1; i > 0; i--) {
      if (s[i - 1].ts <= renderT) { a = s[i - 1]; b = s[i]; break; }
    }
    const span = b.ts - a.ts;
    const k = span > 0 ? Math.min(1, Math.max(0, (renderT - a.ts) / span)) : 1;
    r.target.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    // Shortest-arc yaw interpolation.
    let dy = b.yaw - a.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    r.yaw = a.yaw + dy * k;
  }
}
