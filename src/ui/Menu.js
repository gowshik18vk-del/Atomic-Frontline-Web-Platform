import * as THREE from 'three';
import { WEAPONS, ATTACHMENTS, SLOTS, PRIMARY_LIST, SECONDARY_LIST, computeStats } from '../game/weapons/WeaponDefs.js';
import { DIFFICULTY } from '../game/bots/Bot.js';
import { MEDALS, medalSvg } from './HUD.js';
import { runBenchmark } from '../render/Benchmark.js';
import { auth, AVATARS, checkNicknameAvailable, createPlayerProfile, createPlayerProfileSafe, endSession, firebaseConfigured, firebaseCredentialError, loadPlayerProfile, prepareAuth, saveLoginTime, savePlayerProgress, savePlayerSettings, startProviderSignIn, watchAuth } from '../auth/firebase.js';
import { applyWeaponSkin, EVENT_SKINS, Progression, SPIN_COST } from '../game/Progression.js';
import { EconomyService, FriendsService, PresenceService, RoomService, SquadService } from '../services/firebaseServices.js';
import { LOBBY_CONFIG, isBattleRoyaleMap } from '../config/lobby.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const DEFAULT_SETTINGS = {
  sensitivity: 1.6, adsSensMult: 1.0, invertY: false, fov: 100, viewmodelFov: 52, quality: 2, renderScale: 1,
  volume: 0.8, fpsCounter: true, dynamicRes: true, crosshairColor: '#ffffff', holdCrouch: false, toggleAds: false, reduceMotion: false,
  botDifficulty: 'regular', botCount: 4, botCountAuto: true, godMode: false,
  // In-match cursor: 'hold' keeps the cursor summoned while the key is held, 'toggle' flips it per press.
  // The summon key is swallowed by the browser so Alt never opens the browser menu bar.
  cursorMode: 'hold', cursorKey: 'AltLeft', cursorSensitivity: 1, cursorSize: 1,
  // Visual Effects quality is independent of the render quality: it budgets tracers/particles/decals/casings/lights
  // without changing resolution, shadows or post-processing.
  fxQuality: 2, fxIntensity: 1, fxTracers: true, fxMuzzle: true, fxCasings: true, fxShake: true,
  fxTeamColors: false, fxNearMiss: true,
  qualityAuto: true, // perf: first boot picks Medium on weak GPUs (Renderer.autoQuality); false once the player picks
  // Render: FSR 1 upscaling ('off' | 'quality' | 'balanced' | 'performance' | 'dynamic'), picked by GPU tier until the
  // player chooses (upscalingAuto). sharpness drives RCAS (FSR on) or CAS (Off). Adaptive quality steps features
  // down on slow machines while qualityAuto is still true (src/render/Adaptive.js); adaptiveLevel persists.
  upscaling: 'off', upscalingAuto: true, sharpness: 0.8, adaptiveQuality: true, adaptiveLevel: 0,
  loadout: { primary: 'm4', secondary: 'p226', attachments: {} },
  career: { xp: 0, matches: 0, wins: 0, kills: 0, deaths: 0 },
};

/** Keys that can be bound to the in-match cursor summon. */
export const CURSOR_KEYS = [
  { code: 'AltLeft', label: 'LEFT ALT' }, { code: 'AltRight', label: 'RIGHT ALT' },
  { code: 'ShiftLeft', label: 'LEFT SHIFT' }, { code: 'ShiftRight', label: 'RIGHT SHIFT' },
  { code: 'ControlLeft', label: 'LEFT CTRL' }, { code: 'ControlRight', label: 'RIGHT CTRL' },
  { code: 'KeyC', label: 'C' }, { code: 'KeyV', label: 'V' }, { code: 'KeyX', label: 'X' },
  { code: 'KeyZ', label: 'Z' }, { code: 'KeyQ', label: 'Q' }, { code: 'KeyE', label: 'E' },
  { code: 'Backquote', label: 'TILDE' }, { code: 'CapsLock', label: 'CAPS LOCK' },
  { code: 'F1', label: 'F1' }, { code: 'F2', label: 'F2' },
];

export function loadSettings() {
  try {
    const raw = localStorage.getItem('atomicfrontline.settings');
    if (raw) {
      const s = JSON.parse(raw);
      const merged = {
        ...structuredClone(DEFAULT_SETTINGS), ...s,
        loadout: { ...DEFAULT_SETTINGS.loadout, ...(s.loadout || {}) },
        career: { ...DEFAULT_SETTINGS.career, ...(s.career || {}) },
      };
      // Ignore the camera mode saved by older versions; combat is always first-person.
      delete merged.perspective;
      if (s.botCountAuto === undefined) merged.botCountAuto = true;
      if (!WEAPONS[merged.loadout.primary]) merged.loadout.primary = 'm4';
      if (!WEAPONS[merged.loadout.secondary]) merged.loadout.secondary = 'p226';
      // Cursor settings are validated so a corrupted localStorage entry can never break the input manager.
      if (merged.cursorMode !== 'toggle') merged.cursorMode = 'hold';
      if (!CURSOR_KEYS.some((k) => k.code === merged.cursorKey)) merged.cursorKey = 'AltLeft';
      merged.cursorSensitivity = Math.min(3, Math.max(0.25, Number(merged.cursorSensitivity) || 1));
      merged.cursorSize = Math.min(2, Math.max(0.5, Number(merged.cursorSize) || 1));
      return merged;
    }
  } catch { /* ignore */ }
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(s) {
  try { localStorage.setItem('atomicfrontline.settings', JSON.stringify(s)); } catch { /* ignore */ }
}

// Career levels: each level needs a bit more XP than the last.
export function levelInfo(xp) {
  let lvl = 1, need = 1200, acc = 0;
  while (xp >= acc + need && lvl < 99) { acc += need; lvl++; need = Math.round(need * 1.12); }
  return { lvl, into: xp - acc, need, frac: (xp - acc) / need };
}
const RANKS = ['RECRUIT', 'PRIVATE', 'SPECIALIST', 'CORPORAL', 'SERGEANT', 'STAFF SGT', 'LIEUTENANT', 'CAPTAIN', 'MAJOR', 'COLONEL', 'COMMANDER'];
const rankName = (lvl) => RANKS[Math.min(RANKS.length - 1, Math.floor((lvl - 1) / 3))];

const NAV = [
  { act: 'quickmatch', label: 'Quick Match', sub: 'Instant action · 1-click battle', play: true },
  { act: 'cinematic', label: 'Cinematic Overview 🎬', sub: '3D drone tour & game dossier' },
  { act: 'duel', label: '1 VS 1 Duel', sub: 'Friend showdown · first to 10', play: true },
  { act: 'tdm', label: 'Team Deathmatch', sub: 'Two squads · first to 50', play: true },
  { act: 'gungame', label: 'Gun Game', sub: 'Arms race · weapon per kill', play: true },
  { act: 'ffa', label: 'Free For All', sub: 'Solo combat · first to 25', play: true },
  { act: 'lobby', label: 'Squad Lobby & Mic', sub: 'Stand together in 3D · live voice' },
  { act: 'social', label: 'Friends & Login', sub: 'Operator profile · cloud saves & rankings' },
  { act: 'events', label: 'Operations', sub: 'Ruby Series · rewards & armory' },
  { act: 'multiplayer', label: 'Multiplayer & Comms', sub: 'Squad voice · bot matches' },
  { act: 'gunsmith', label: 'Gunsmith', sub: 'Loadout & attachments' },
  { act: 'hud-editor', label: 'Customize HUD', sub: 'Arrange your interface · crosshair' },
  { act: 'settings', label: 'Settings', sub: 'Video · audio · bots' },
  { act: 'controls', label: 'Controls', sub: 'Keys & field notes' },
  { act: 'credits', label: 'Credits', sub: 'Assets & licences' },
];

/** All non-HUD screens: main menu, settings, controls, gunsmith, pause, end of match. */
export class Menu {
  constructor(game) {
    this.game = game;
    this.s = game.settings;
    this.progression = new Progression(game);
    this.game.progression = this.progression;
    this.game.matchRuby = 0;
    this.operatorProfile = null;
    this.authBusy = false;
    this.authState = firebaseConfigured ? 'initializing' : 'unauthenticated';
    this.authMessage = firebaseConfigured ? 'CHECKING OPERATOR SESSION…' : 'FIREBASE SETUP REQUIRED TO ENABLE PLAYER ACCOUNTS';
    this.authUser = null;
    this.authToken = '';
    this._loadingUid = null;
    this.selectedAvatar = AVATARS[0].id;
    this.eventNotice = '';
    this._authUnsubscribe = null;
    this.cloudFriends = [];
    this.presenceByUid = {};
    this._friendPresenceUnsubs = new Map();
    this.friendRequests = [];
    this.squadInvites = [];
    this.squadState = null;
    this._socialUnsubscribe = null;
    this._presenceUnsubscribe = null;
    this._squadUnsubscribe = null;
    this.socialNotice = '';
    this.el = h(`<div class="menu" id="menu">
      <div class="bgfx"></div>
      <div class="side">
        <div class="logo"><div class="mark"><i></i><i></i><i></i></div><div class="word">ATOMIC FRONTLINE<small>TACTICAL SHOOTER</small></div></div>
        <div class="sub" id="menuSub">ATOMIC FRONTLINE DEPOT · SELECT MODE</div>
        <nav>
          <button class="btn resume primary" data-act="resume" style="display:none"><span class="lbl">Resume</span><span class="desc">Back to the fight</span></button>
          ${NAV.map((n, i) => `<button class="btn ${n.play ? 'play' : ''}" data-act="${n.act}" style="--i:${i}"><span class="idx">0${i + 1}</span><span class="lbl">${n.label}</span><span class="desc">${n.sub}</span></button>`).join('')}
          <button class="btn leave" data-act="leave" style="display:none"><span class="lbl">Leave Match</span><span class="desc">Return to main menu</span></button>
        </nav>
        <div class="profile" id="menuProfile"></div>
        <div class="foot"><span><kbd>ESC</kbd> pause</span><span>Loadout locks when match starts</span></div>
      </div>
      <div class="main" id="menuMain"></div>
    </div>`);
    document.body.appendChild(this.el);
    this.main = this.el.querySelector('#menuMain');
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      game.audio.init(); game.audio.resume();
      game.audio.ui('click');
      this.action(b.dataset.act);
    });
    this.el.addEventListener('pointerover', (e) => {
      const b = e.target.closest('.btn, .wbtn, .att');
      if (b && b !== this._hovered) { this._hovered = b; game.audio.ui('hover'); }
    });
    this.clickToPlay = h('<div id="clicktoplay">CLICK TO PLAY</div>');
    document.body.appendChild(this.clickToPlay);
    this.page = 'login';
    this.renderPage();
    this._initializeAuth();
  }

  async _initializeAuth() {
    if (!firebaseConfigured) {
      this.authState = 'unauthenticated';
      this.renderPage();
      return;
    }
    this.authState = 'initializing';
    this.authMessage = 'CHECKING SAVED SESSION…';
    this.renderPage();
    try {
      const redirectRes = await prepareAuth();
      if (redirectRes?.user) {
        await this.handleAuthenticatedUser(redirectRes.user);
      }
      this._authUnsubscribe = watchAuth((user) => this.handleAuthenticatedUser(user));
    } catch (error) {
      console.warn('Auth initialization check handled:', error);
      this.authState = 'error';
      this.authMessage = firebaseCredentialError(error);
      this.renderPage();
    }
  }

  async handleAuthenticatedUser(user) {
    if (!user) {
      this._startCloudSocial(null);
      this.authUser = null;
      this.authToken = '';
      if (localStorage.getItem('atomicfrontline.guestMode') === 'true') {
        const savedName = localStorage.getItem('atomicfrontline.callsign') || 'GUEST_OPERATOR';
        this.activateGuest(savedName);
        return;
      }
      this.operatorProfile = null;
      this.authState = 'unauthenticated';
      this.authMessage = '';
      this.game.multiplayer?.setIdentity('', null);
      this.game.lobby?.setOperatorName(this.game.multiplayer?.playerName || 'OPERATOR');
      this.page = 'login';
      this.renderPage();
      return;
    }

    localStorage.removeItem('atomicfrontline.guestMode');

    if (this.authUser?.uid === user.uid && this.authState === 'authenticated' && this.operatorProfile) {
      try {
        const token = await user.getIdToken();
        if (token !== this.authToken) {
          this.authToken = token;
          this.game.multiplayer?.setIdentity(token, this.operatorProfile, 'firebase');
        }
      } catch (e) {
        console.warn('Silent token refresh:', e);
      }
      return;
    }

    if (this._loadingUid === user.uid) return;
    this._loadingUid = user.uid;

    this.authUser = user;
    this.authState = 'loading-profile';
    this.authMessage = 'AUTHENTICATED // RESTORING OPERATOR PROFILE…';
    this.page = 'login';
    this.renderPage();

    try {
      this.authToken = await user.getIdToken().catch(() => '');

      // 1. Fetch from Firestore (3s safety timeout)
      let profile = await loadPlayerProfile(user.uid);

      // 2. Fallback to local device cache for this UID
      if (!profile) {
        try {
          const cached = localStorage.getItem('atomicfrontline.profile.' + user.uid);
          if (cached) profile = JSON.parse(cached);
        } catch {}
      }

      // 3. If new player or Firestore empty, synthesize full profile from Google account
      if (!profile) {
        const rawName = user.displayName || user.email?.split('@')[0] || 'OPERATOR';
        const cleanName = rawName.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 16);
        const finalNickname = cleanName.length >= 3 ? cleanName : ('SOLDIER_' + user.uid.slice(0, 4).toUpperCase());

        profile = {
          uid: user.uid,
          id: user.uid,
          playerId: user.uid,
          nickname: finalNickname,
          name: user.displayName || finalNickname,
          email: user.email || '',
          photoURL: user.photoURL || '',
          avatar: 'recon',
          level: 1,
          experience: 0,
          totalMatches: 0,
          wins: 0,
          kills: 0,
          deaths: 0,
          createdAt: new Date().toISOString(),
          settings: { ...this.s },
        };

        // Try background Firestore save (non-blocking)
        createPlayerProfileSafe(user, profile).catch((e) => {
          console.warn('Background profile save skipped:', e?.message || e);
        });
      }

      // 4. Cache profile locally
      try {
        localStorage.setItem('atomicfrontline.profile.' + user.uid, JSON.stringify(profile));
        localStorage.setItem('atomicfrontline.callsign', profile.nickname || profile.name);
      } catch {}

      // 5. Activate profile and navigate immediately to game lobby
      await this._activateProfile(profile, user);
    } catch (error) {
      console.error('Critical profile activation fallback:', error);
      const fallbackName = (user.displayName || 'OPERATOR').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) || 'OPERATOR';
      const fallbackProfile = {
        uid: user.uid,
        id: user.uid,
        playerId: user.uid,
        nickname: fallbackName,
        name: user.displayName || fallbackName,
        email: user.email || '',
        photoURL: user.photoURL || '',
        avatar: 'recon',
        level: 1,
        experience: 0,
        totalMatches: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        settings: { ...this.s },
      };
      await this._activateProfile(fallbackProfile, user);
    } finally {
      this._loadingUid = null;
    }
  }

  activateGuest(callsign = null) {
    this._startCloudSocial(null);
    const inputCallsign = this.main?.querySelector('#guestCallsignInput')?.value?.trim();
    const savedName = localStorage.getItem('atomicfrontline.callsign') || 'GUEST_OPERATOR';
    let chosen = (callsign || inputCallsign || savedName || 'OPERATOR').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16);
    if (chosen.length < 3) chosen = 'OPERATOR_' + Math.floor(100 + Math.random() * 900);

    const guestUid = localStorage.getItem('atomicfrontline.guestUid') || ('guest_' + Math.random().toString(36).slice(2, 10));
    localStorage.setItem('atomicfrontline.guestUid', guestUid);
    localStorage.setItem('atomicfrontline.callsign', chosen);
    localStorage.setItem('atomicfrontline.guestMode', 'true');

    const guestProfile = {
      id: guestUid,
      playerId: guestUid,
      uid: guestUid,
      nickname: chosen,
      name: chosen,
      avatar: 'recon',
      email: '',
      picture: '',
      isGuest: true,
      level: 1,
      experience: Number(this.s.career.xp || 0),
      totalMatches: Number(this.s.career.matches || 0),
      wins: Number(this.s.career.wins || 0),
      kills: Number(this.s.career.kills || 0),
      deaths: Number(this.s.career.deaths || 0),
      settings: { ...this.s },
    };

    this.operatorProfile = guestProfile;
    this.authState = 'authenticated';
    this.authMessage = '';
    this.game.lobby?.setProfile(guestProfile);
    this.game.multiplayer?.setIdentity('guest-token', guestProfile, 'guest');
    this.page = 'home';
    this.renderPage();
    if (!this.paused) {
      this.game.lobby?.show(true);
    }
    this.game.audio?.ui?.('streak');
  }

  async _activateProfile(profile, user = this.authUser) {
    let cloudProfile = null;
    if (user?.uid) {
      try { cloudProfile = await FriendsService.ensureProfile({ displayName: user.displayName || profile?.nickname || profile?.name, avatar: profile?.avatar }); }
      catch (error) { console.warn('Social profile setup is unavailable until Firebase Functions are deployed:', error?.message || error); }
    }
    const rawNick = profile?.nickname || profile?.name || user?.displayName || 'OPERATOR';
    const nickname = String(rawNick).replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) || 'OPERATOR';
    const normalized = {
      ...profile,
      id: user?.uid || profile?.id || 'uid_' + Date.now(),
      playerId: cloudProfile?.playerId || profile?.playerId || user?.uid || 'uid_' + Date.now(),
      name: nickname,
      nickname: nickname,
      email: profile?.email || user?.email || '',
      picture: profile?.photoURL || user?.photoURL || '',
      isGuest: false,
    };
    this.authUser = user;
    if (user?.getIdToken) {
      this.authToken = await user.getIdToken().catch(() => '');
    }
    this.operatorProfile = normalized;
    this.pendingSquadCode = new URLSearchParams(location.search).get('squad')?.trim().toUpperCase() || '';
    const loginReward = this.progression.setAccount(normalized.id);
    if (cloudProfile) {
      this.progression.data.ruby = Number(cloudProfile.ruby) || 0;
      this.progression.data.ownedSkins = Array.isArray(cloudProfile.ownedSkins) ? cloudProfile.ownedSkins : [];
      this.progression.data.pity = Number(cloudProfile.pity) || 0;
      this.progression.data.lastFreeSpin = cloudProfile.lastFreeDraw || '';
      this.progression._save();
    }
    if (loginReward) this.showLoginReward(loginReward);
    this.authState = 'authenticated';
    this.authMessage = '';
    if (profile.level) this.s.career.xp = Number(profile.experience || this.s.career.xp || 0);
    if (profile.totalMatches !== undefined) this.s.career.matches = Number(profile.totalMatches) || 0;
    if (profile.wins !== undefined) this.s.career.wins = Number(profile.wins) || 0;
    if (profile.kills !== undefined) this.s.career.kills = Number(profile.kills) || 0;
    if (profile.deaths !== undefined) this.s.career.deaths = Number(profile.deaths) || 0;
    if (profile.settings) {
      const stored = profile.settings;
      for (const [key, min, max] of [['quality', 0, 3], ['fxQuality', 0, 3], ['fxIntensity', 0, 1.5], ['volume', 0, 1], ['fov', 60, 120], ['viewmodelFov', 35, 80], ['sensitivity', 0.1, 5], ['adsSensMult', 0.1, 3], ['renderScale', 0.5, 1], ['sharpness', 0, 1], ['adaptiveLevel', 0, 4], ['botCount', 1, 12]]) {
        if (Number.isFinite(stored[key]) && stored[key] >= min && stored[key] <= max) this.s[key] = stored[key];
      }
      for (const key of ['invertY', 'fpsCounter', 'dynamicRes', 'holdCrouch', 'toggleAds', 'reduceMotion', 'botCountAuto', 'godMode', 'qualityAuto', 'upscalingAuto', 'adaptiveQuality', 'fxTracers', 'fxMuzzle', 'fxCasings', 'fxShake', 'fxTeamColors', 'fxNearMiss']) {
        if (typeof stored[key] === 'boolean') this.s[key] = stored[key];
      }
      if (['off', 'quality', 'balanced', 'performance', 'dynamic'].includes(stored.upscaling)) this.s.upscaling = stored.upscaling;
      if (['recruit', 'regular', 'hardened', 'veteran'].includes(stored.botDifficulty)) this.s.botDifficulty = stored.botDifficulty;
      if (/^#[0-9a-f]{6}$/i.test(stored.crosshairColor || '')) this.s.crosshairColor = stored.crosshairColor;
      if (stored.loadout && WEAPONS[stored.loadout.primary] && WEAPONS[stored.loadout.secondary]) this.s.loadout = { ...this.s.loadout, ...stored.loadout };
      this.game.audio?.setVolume(this.s.volume);
      this.game.applyLoadoutChange?.();
      saveSettings(this.s);
    }
    this.game.lobby?.setProfile(normalized);
    this.game.multiplayer?.setIdentity(this.authToken, normalized, 'firebase');
    this._startCloudSocial(user);
    if (user?.uid) {
      saveLoginTime(user.uid).catch((error) => console.warn('Could not update player login time:', error));
    }
    this.page = this.pendingSquadCode ? 'social' : 'home';
    this.renderPage();
    if (!this.paused) {
      this.game.lobby?.show(true);
    }
  }

  async _startCloudSocial(user) {
    this._socialUnsubscribe?.(); this._presenceUnsubscribe?.(); this._squadUnsubscribe?.();
    for (const stop of this._friendPresenceUnsubs.values()) stop(); this._friendPresenceUnsubs.clear(); this.presenceByUid = {};
    this._socialUnsubscribe = this._presenceUnsubscribe = this._squadUnsubscribe = null;
    if (!user?.uid) { this.cloudFriends = []; this.friendRequests = []; this.squadInvites = []; this.squadState = null; return; }
    try { const mine = await SquadService.mine(); if (mine.squadId) this._watchSquad(mine.squadId); }
    catch (error) { console.info('Squad restore unavailable:', error?.message || error); }
    try {
      this._socialUnsubscribe = await FriendsService.listen(
        (rows) => {
          this.cloudFriends = rows;
          const ids = new Set(rows.map((f) => f.uid));
          for (const [id, stop] of this._friendPresenceUnsubs) if (!ids.has(id)) { stop(); this._friendPresenceUnsubs.delete(id); delete this.presenceByUid[id]; }
          for (const f of rows) if (!this._friendPresenceUnsubs.has(f.uid)) {
            try { const stop = PresenceService.listenStatus(f.uid, (status) => { this.presenceByUid[f.uid] = status || { state: 'offline' }; if (this.page === 'social') this.renderPage(); }, (e) => console.info('Friend presence unavailable:', e?.message || e)); this._friendPresenceUnsubs.set(f.uid, stop); }
            catch (e) { console.info('Friend presence setup:', e?.message || e); }
          }
          if (this.page === 'social') this.renderPage();
        },
        (rows) => { this.friendRequests = rows; if (this.page === 'social') this.renderPage(); },
        (rows) => { this.squadInvites = rows; this._showSquadInvite(rows[0]); },
        (error) => console.warn('Social listener:', error?.message || error),
      );
    } catch (error) { console.warn('Social listeners unavailable:', error?.message || error); }
    try {
      this._presenceUnsubscribe = await PresenceService.start(null, () => {}, (error) => console.warn('Presence:', error?.message || error));
    } catch (error) { console.info('Realtime presence requires Firebase Realtime Database setup:', error?.message || error); }
  }

  _showSquadInvite(invite) {
    if (!invite || invite.status !== 'pending' || invite.expiresAt <= Date.now() || this._shownInvite === invite.id) return;
    this._shownInvite = invite.id;
    const toast = document.createElement('div'); toast.className = 'progression-toast visible';
    toast.innerHTML = `<span>OPERATOR INVITED YOU TO A SQUAD</span><button type="button" data-invite-response="accept" data-invite-id="${esc(invite.id)}">ACCEPT</button><button type="button" data-invite-response="decline" data-invite-id="${esc(invite.id)}">DECLINE</button>`;
    document.body.append(toast); setTimeout(() => toast.remove(), 60_000);
    toast.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-invite-response]'); if (!button) return;
      button.disabled = true;
      try { const result = await SquadService.respond(button.dataset.inviteId, button.dataset.inviteResponse === 'accept'); this.socialNotice = result.status === 'accepted' ? 'SQUAD INVITE ACCEPTED' : 'SQUAD INVITE DECLINED'; if (result.squadId) this._watchSquad(result.squadId); }
      catch (error) { this.socialNotice = error.message || 'COULD NOT RESPOND TO INVITE'; }
      toast.remove(); if (this.page === 'social') this.renderPage();
    });
  }

  _watchSquad(id) {
    this._squadUnsubscribe?.(); this._squadUnsubscribe = null;
    this._activeSquadId = id;
    try { this._squadUnsubscribe = PresenceService.listenSquad(id, (squad) => {
      this.squadState = squad;
      const mate = Object.entries(squad?.members || {}).find(([uid]) => uid !== this.authUser?.uid)?.[1];
      this.game.lobby?.setSquadmate(mate?.displayName || 'OPEN SQUAD SLOT');
      if (this.page === 'social' || this.page === 'home') this.renderPage();
    }); }
    catch (error) { this.socialNotice = error.message || 'SQUAD CONNECTION UNAVAILABLE'; }
  }

  persistSettingsToCloud() {
    if (!this.authUser?.uid) return;
    clearTimeout(this._cloudSettingsTimer);
    this._cloudSettingsTimer = setTimeout(() => {
      this._cloudSettingsTimer = null;
      savePlayerSettings(this.authUser?.uid, this.s).catch((error) => console.warn('Could not save player settings:', error));
    }, 700);
  }

  open(paused = false, page = null) {
    this.paused = paused;
    this.page = page || (paused ? 'home' : (this.operatorProfile ? 'home' : 'login'));
    this.el.classList.add('on');
    this.el.classList.toggle('paused', paused);
    this.el.classList.toggle('is-home-lobby', this.page === 'home' && !paused);
    this.el.querySelector('[data-act=resume]').style.display = paused ? '' : 'none';
    this.el.querySelector('[data-act=leave]').style.display = paused ? '' : 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = paused ? 'none' : ''));
    this.el.querySelector('[data-act="multiplayer"]').style.display = paused ? 'none' : '';
    this.el.querySelector('[data-act="gunsmith"]').style.display = paused ? 'none' : '';
    this.el.querySelector('#menuSub').textContent = paused ? `PAUSED · ${this.game.mode.name}` : 'ATOMIC FRONTLINE DEPOT · SELECT MODE';
    this.renderPage();
    if (!paused) {
      this.game.lobby?.show(true);
    } else {
      this.game.lobby?.show(false);
    }
    // Replay the entrance animation.
    this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter');
  }

  close() {
    this.el.classList.remove('on');
    this._stopGunPreview();
    this.game.lobby?.show(false);
  }
  get isOpen() { return this.el.classList.contains('on'); }

  action(act) {
    const g = this.game;
    if (act === 'quickmatch' || act === 'start') {
      const mode = isBattleRoyaleMap(g.selectedMap) ? 'ffa' : 'tdm';
      this.close();
      g.startMatch(mode, g.selectedMap);
      if (!g.input.touchActive) g.input.lock();
    } else if (act === 'cinematic') {
      this.close();
      g.startCinematicOverview();
    } else if (act === 'multiplayer') {
      this.close();
      g.multiplayer?.open();
    } else if (act === 'tdm' || act === 'ffa' || act === 'gungame' || act === 'duel') {
      this.close();
      g.startMatch(act, g.selectedMap);
      if (!g.input.touchActive) g.input.lock();
    } else if (act === 'resume') {
      this.close(); g.paused = false;
      if (!g.input.touchActive) g.input.lock();
    } else if (act === 'hud-editor') {
      // The editor always runs with the normal OS cursor, so pointer lock is released while it is open.
      g.input.dismissCursor();
      g.input.unlock();
      this.close();
      g.paused = true;
      this.game.hudEditor?.show();
    } else if (act === 'login') {
      this.page = 'login'; this.renderPage();
    } else if (act === 'leave') {
      g.started = false; g.hud.show(false); g.match.state = 'idle';
      this.open(false);
    } else if (act === 'gunsmith' && g.started) { return;
    } else if (['settings', 'controls', 'gunsmith', 'credits', 'home', 'social', 'lobby', 'events'].includes(act)) {
      this.page = this.page === act && act !== 'home' ? 'home' : act;
      this.renderPage();
    }
  }

  renderPage() {
    const m = this.main;
    this.el.classList.toggle('is-home-lobby', this.page === 'home' && !this.paused);
    if (this.page !== 'gunsmith') this._stopGunPreview();
    const pages = {
      settings: this.settingsHtml,
      gunsmith: this.gunsmithHtml,
      controls: this.controlsHtml,
      credits: this.creditsHtml,
      home: this.homeHtml,
      login: this.loginHtml,
      'create-profile': this.createProfileHtml,
      social: this.socialHtml,
      lobby: this.lobbyHtml,
      events: this.eventsHtml,
    };
    m.innerHTML = (pages[this.page] || this.homeHtml).call(this);
    m.dataset.page = this.page;
    this.el.classList.toggle('lobby-home', this.page === 'home' && !this.paused);
    this.el.classList.toggle('auth-screen', ['login', 'create-profile'].includes(this.page));
    m.classList.remove('swap'); void m.offsetWidth; m.classList.add('swap');
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.toggle('sel', b.dataset.act === this.page));
    this.renderProfile();
    this.bindPage();
  }

  renderProfile() {
    const c = this.s.career;
    const L = levelInfo(c.xp);
    this.el.querySelector('#menuProfile').innerHTML = `
      <div class="lvl"><b>${L.lvl}</b><span>LVL</span></div>
      <div class="pinfo"><div class="rank">${rankName(L.lvl)}</div>
        <div class="xpbar"><i style="transform:scaleX(${L.frac.toFixed(3)})"></i></div>
        <div class="xptxt">${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP · ${c.matches} matches · ${c.kills} kills</div></div>`;
  }

  // ---------------------------------------------------------------- pages
  loginHtml() {
    const ready = firebaseConfigured;
    const isAuthenticating = this.authState === 'authenticating';
    const isLoadingProfile = this.authState === 'loading-profile';
    const isInitializing = this.authState === 'initializing';
    const savedName = localStorage.getItem('atomicfrontline.callsign') || 'OPERATOR_' + Math.floor(100 + Math.random() * 900);
    const isError = this.authState === 'error';

    return `<section class="auth-stage" aria-label="Atomic Frontline account sign in">
      <header class="auth-stage-head">
        <div class="auth-wordmark"><span class="auth-mark"><i></i><i></i><i></i></span><span>ATOMIC <b>FRONTLINE</b><small>TACTICAL OPERATIONS NETWORK</small></span></div>
        <div class="auth-build"><i></i> PLAYER ACCESS <span>·</span> SECURE SESSION</div>
      </header>
      <div class="auth-stage-title"><span>DEPLOYMENT ZONE // 01</span><h1>ENTER THE<br><b>BATTLE</b></h1><p>YOUR SQUAD IS WAITING.</p></div>
      <div class="auth-entry-card">
        <div class="auth-entry-heading"><span>OPERATOR AUTHENTICATION</span><i></i></div>

        ${(isAuthenticating || isLoadingProfile || isInitializing) ? `
          <div class="auth-loading-state">
            <div class="auth-loading-spinner"></div>
            <div class="auth-loading-text">
              <strong>${isInitializing ? 'INITIALIZING COMBAT NETWORK' : isAuthenticating ? 'CONNECTING TO AUTHENTICATION PROVIDER' : 'AUTHENTICATED // RESTORING OPERATOR PROFILE'}</strong>
              <p>${esc(this.authMessage || 'Securing battlefield credentials...')}</p>
            </div>
            ${isAuthenticating ? `<button type="button" class="btn-auth-cancel" data-act-cancel="auth">CANCEL</button>` : ''}
          </div>
        ` : `
          <p>Sign in with Google to sync your career stats across devices, or deploy instantly as Guest.</p>
          <button type="button" class="auth-provider google" data-provider="google" ${ready ? '' : 'disabled'}><span class="auth-provider-icon google-icon">G</span><b>CONTINUE WITH GOOGLE</b><span class="auth-provider-arrow">›</span></button>
          <button type="button" class="auth-provider facebook" data-provider="facebook" ${ready ? '' : 'disabled'}><span class="auth-provider-icon facebook-icon">f</span><b>CONTINUE WITH FACEBOOK</b><span class="auth-provider-arrow">›</span></button>

          <div class="auth-divider"><span>OR PLAY AS GUEST</span></div>

          <div class="guest-entry-row">
            <div class="guest-input-wrap">
              <span class="guest-input-lbl">SOLDIER CALLSIGN</span>
              <input type="text" id="guestCallsignInput" class="guest-callsign-input" placeholder="Callsign" maxlength="16" value="${esc(savedName)}" autocomplete="off" spellcheck="false">
            </div>
            <button type="button" class="btn-guest-deploy" data-act-guest="play">
              <span class="guest-bolt">⚡</span>
              <b>DEPLOY NOW</b>
              <span>›</span>
            </button>
          </div>
        `}

        ${(isError && this.authMessage) ? `
          <div class="auth-status-panel auth-panel-error">
            <div class="auth-panel-head">
              <span>⚠️ AUTHENTICATION NOTICE</span>
            </div>
            <div class="auth-panel-msg" data-auth-message>${esc(this.authMessage)}</div>
            <div class="auth-panel-bypass">
              <button type="button" class="btn-error-guest-instant" data-act-guest="play">⚡ SKIP &amp; PLAY AS GUEST OPERATOR NOW</button>
            </div>
            <div class="auth-firebase-guide">
              <b>FIREBASE CONSOLE CONFIGURATION CHECKLIST:</b>
              <ol>
                <li><b>Google Auth:</b> Firebase Console &gt; Authentication &gt; Sign-in method &gt; Enable Google</li>
                <li><b>Facebook Auth:</b> Firebase Console &gt; Authentication &gt; Sign-in method &gt; Facebook &gt; Add Meta App ID &amp; Secret</li>
                <li><b>Cloud Firestore:</b> Firebase Console &gt; Firestore Database &gt; Create Database (for cloud stats)</li>
              </ol>
            </div>
          </div>
        ` : ''}

        ${ready ? '' : '<div class="auth-config-hint">ACCOUNT SIGN-IN IS NOT CONFIGURED YET. Add the Firebase web settings to <code>.env</code>.</div>'}
        <div class="auth-terms">SIGN-IN SECURED BY FIREBASE AUTHENTICATION · SUPPORTS CLOUD &amp; LOCAL GUEST PROFILES</div>
      </div>
      <footer class="auth-stage-foot"><span>ATOMIC FRONTLINE</span><span>SECURE PLAYER IDENTITY · FIREBASE AUTH</span></footer>
    </section>`;
  }

  createProfileHtml() {
    const avatars = AVATARS.map((avatar) => `<button type="button" class="create-avatar ${this.selectedAvatar === avatar.id ? 'selected' : ''}" data-avatar="${avatar.id}" aria-pressed="${this.selectedAvatar === avatar.id}"><span>${avatar.symbol}</span><small>${avatar.name}</small></button>`).join('');
    const shortId = this.authUser?.uid ? `AF-${this.authUser.uid.slice(0, 8).toUpperCase()}` : 'PLAYER ID ASSIGNED AFTER SIGN-IN';
    return `<section class="auth-stage create-stage" aria-label="Create player profile">
      <header class="auth-stage-head"><div class="auth-wordmark"><span class="auth-mark"><i></i><i></i><i></i></span><span>ATOMIC <b>FRONTLINE</b><small>PLAYER REGISTRATION</small></span></div><div class="auth-build">STEP 02 <span>·</span> OPERATOR PROFILE</div></header>
      <div class="create-profile-card">
        <div class="auth-entry-heading"><span>CREATE YOUR OPERATOR</span><i></i></div>
        <p>Choose a callsign and field insignia. Your player ID stays with this account.</p>
        <div class="profile-preview"><div class="preview-avatar" data-preview-avatar>${AVATARS.find((a) => a.id === this.selectedAvatar)?.symbol || '◈'}</div><div><small>PROFILE PREVIEW</small><strong data-preview-name>YOUR CALLSIGN</strong><span>${esc(shortId)}</span></div></div>
        <form data-player-form novalidate>
          <label class="nickname-label" for="playerNickname">PLAYER NICKNAME <small>3–16 CHARACTERS · LETTERS, NUMBERS, UNDERSCORE</small></label>
          <input id="playerNickname" name="nickname" class="player-nickname" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_]{3,16}" autocomplete="nickname" placeholder="Choose your callsign">
          <div class="nickname-status" data-nick-status role="status">CHECKING NICKNAME AVAILABILITY HAPPENS AS YOU TYPE</div>
          <fieldset class="avatar-picker"><legend>CHOOSE YOUR INSIGNIA</legend><div>${avatars}</div></fieldset>
          <div class="auth-stage-message" data-auth-message role="status" aria-live="polite">${esc(this.authMessage)}</div>
          <button type="submit" class="create-profile-submit" data-create-profile>CONFIRM OPERATOR <span>›</span></button>
        </form>
      </div>
      <footer class="auth-stage-foot"><span>IDENTITY: ${esc(this.authUser?.email || 'VERIFIED ACCOUNT')}</span><button type="button" data-signout>CANCEL AND SIGN OUT</button></footer>
    </section>`;
  }

  homeHtml() {
    const g = this.game;
    const curMap = g.selectedMap || 'ashfall';
    const friends = this.cloudFriends || [];
    const online = new Set(friends.filter((friend) => this.presenceByUid?.[friend.uid]?.state === 'online').map((friend) => friend.uid));
    const career = this.s.career;
    const mapConfig = LOBBY_CONFIG.maps.find((map) => map.id === curMap) || LOBBY_CONFIG.maps[0];
    const mapName = mapConfig.name;
    const modeName = mapConfig.type;
    const squadReady = !this.squadState || (this.squadState.hostUid === this.authUser?.uid && Object.values(this.squadState.members || {}).every((member) => member.ready));
    const canChooseMap = !this.squadState || this.squadState.hostUid === this.authUser?.uid;
    const squadEntries = this.squadState ? Object.entries(this.squadState.members || {}) : [[this.authUser?.uid || 'guest', { displayName: this.operatorProfile?.name || g.lobby?.operatorName || 'OPERATOR', ready: true }]];
    const squadCapacity = this.squadState?.maxSize || 4;
    const playerName = g.lobby?.operatorName || 'GUEST OPERATOR';
    const playerAvatar = AVATARS.find((avatar) => avatar.id === this.operatorProfile?.avatar)?.symbol || 'AF';
    const playerIdShort = this.operatorProfile?.playerId ? `AF-${this.operatorProfile.playerId.slice(0, 8).toUpperCase()}` : 'UID: 89421038';
    const lvl = levelInfo(career.xp).lvl;

    return `<section class="ff-lobby" aria-label="Atomic Frontline Battle Royale Lobby">
      <!-- TOP COMMAND BAR -->
      <header class="ff-topbar">
        <div class="ff-profile-card" data-act="social" role="button" tabindex="0" title="Operator Profile & Stats">
          <div class="ff-avatar-frame">
            <span class="ff-avatar-glyph">${playerAvatar}</span>
            <span class="ff-heroic-badge">HEROIC</span>
          </div>
          <div class="ff-profile-meta">
            <div class="ff-profile-topline">
              <strong class="ff-callsign">${esc(this.operatorProfile?.name || playerName)}</strong>
              <span class="ff-verify-chip">${this.operatorProfile?.isGuest ? 'GUEST' : '★ VERIFIED'}</span>
            </div>
            <div class="ff-profile-subline">
              <span class="ff-lvl-pill">LV.${lvl}</span>
              <span class="ff-uid-pill">${esc(playerIdShort)}</span>
            </div>
          </div>
        </div>

        <div class="ff-event-ribbon">
          <span class="ff-ribbon-flame">🔥</span>
          <span class="ff-ribbon-text">SEASON 01 // BATTLE ROYALE · REDLINE WARZONE</span>
        </div>

        <div class="ff-currencies">
          <div class="ff-curr-item ff-diamond" data-act="events" role="button" tabindex="0" title="Ruby Diamonds · Click for Armory Spin">
            <span class="ff-curr-ico">💎</span>
            <strong class="ff-curr-num">${this.progression.data.ruby.toLocaleString()}</strong>
            <span class="ff-curr-add">＋</span>
          </div>
          <div class="ff-curr-item ff-gold" title="Combat Gold">
            <span class="ff-curr-ico">🪙</span>
            <strong class="ff-curr-num">${(career.score * 10 + 25000).toLocaleString()}</strong>
          </div>
          <button type="button" class="ff-settings-btn" data-act="settings" title="Settings" aria-label="Settings">
            <span>⚙️</span>
          </button>
        </div>
      </header>

      <!-- LEFT SIDEBAR: Events, Battle Pass & Lucky Spin -->
      <aside class="ff-left-deck">
        <div class="ff-widget ff-widget-pass" data-act="events" role="button" tabindex="0">
          <div class="ff-widget-badge">TIER ${Math.min(50, lvl + 5)}</div>
          <div class="ff-widget-content">
            <span class="ff-widget-icon">🎫</span>
            <div>
              <strong>ATOMIC PASS</strong>
              <small>OPERATOR FIELD REWARDS</small>
            </div>
          </div>
          <div class="ff-widget-progress"><i style="width: 72%"></i></div>
        </div>

        <div class="ff-widget ff-widget-spin" data-act="events" role="button" tabindex="0">
          <div class="ff-spin-flare">FREE DRAW</div>
          <div class="ff-widget-content">
            <span class="ff-widget-icon">🎰</span>
            <div>
              <strong>REDLINE SPIN</strong>
              <small>WIN WEAPON SKINS</small>
            </div>
          </div>
        </div>

        <div class="ff-widget ff-widget-ranked" data-act="social" role="button" tabindex="0">
          <div class="ff-widget-content">
            <span class="ff-widget-icon">🏆</span>
            <div>
              <strong>RANKED TIERS</strong>
              <small>${career.wins} WINS · ${career.kills} KILLS</small>
            </div>
          </div>
        </div>
      </aside>

      <!-- RIGHT SIDEBAR: Squad Formation & Friends -->
      <aside class="ff-right-deck">
        <div class="ff-squad-panel">
          <div class="ff-squad-title">
            <span>SQUAD FORMATION</span>
            <small>${this.squadState?.mode || 'SOLO'} · ${squadEntries.length}/${squadCapacity}</small>
          </div>
          <div class="ff-squad-slots">
            ${Array.from({ length: squadCapacity }, (_, index) => {
              const [uid, member] = squadEntries[index] || [];
              if (!member) return `<div class="ff-squad-slot ff-slot-open" data-act="social" role="button" tabindex="0"><span class="ff-slot-plus">＋</span><span>INVITE SQUADMATE</span></div>`;
              const host = uid === (this.squadState?.hostUid || this.authUser?.uid);
              return `<div class="ff-squad-slot ff-slot-filled"><span class="ff-slot-icon">${host ? '👑' : '◈'}</span><div class="ff-slot-data"><strong>${esc(member.displayName || (uid === this.authUser?.uid ? playerName : 'OPERATOR'))}</strong><small>${host ? 'HOST' : 'SQUADMATE'} · ${member.ready ? 'READY' : 'NOT READY'}</small></div></div>`;
            }).join('')}
          </div>
        </div>

        <div class="ff-friends-mini">
          <div class="ff-mini-head">
            <span>FRIENDS · ${friends.filter((friend) => online.has(friend.uid)).length} ONLINE</span>
            <button type="button" class="ff-mini-add" data-act="social">＋</button>
          </div>
          <div class="ff-mini-list">
            ${friends.length ? friends.slice(0, 4).map((friend) => {
              const isOnline = online.has(friend.uid);
              return `<div class="ff-mini-row">
                <span class="ff-mini-dot ${isOnline ? 'online' : ''}"></span>
                <span class="ff-mini-name">${esc(friend.displayName || 'OPERATOR')}</span>
                ${isOnline ? `<button type="button" class="ff-mini-invite" data-cloud-invite="${esc(friend.uid)}">INVITE</button>` : '<small class="ff-mini-off">OFFLINE</small>'}
              </div>`;
            }).join('') : '<p class="ff-mini-empty">No friends yet. Add players by Player ID.</p>'}
          </div>
        </div>
      </aside>

      <!-- BOTTOM BAR: Mode Select, Loadout & START Button -->
      <footer class="ff-bottom-command">
        <div class="ff-mode-selector">
          <div class="ff-mode-banner">
            <span class="ff-mode-icon">${isBattleRoyaleMap(curMap) ? '🪂' : '🎖️'}</span>
            <div class="ff-mode-info">
              <span class="ff-mode-type">${modeName}</span>
              <strong class="ff-mode-title">${mapName}</strong>
            </div>
          </div>
          <div class="ff-map-buttons">
            <button type="button" class="ff-map-btn ${curMap === 'ashfall' ? 'active' : ''}" data-choose-map="ashfall" ${canChooseMap ? '' : 'disabled'}>
              <span>BATTLE ROYALE</span>
              <small>ASHFALL CITY · NEW</small>
            </button>
            <button type="button" class="ff-map-btn ${curMap === 'airdrop' ? 'active' : ''}" data-choose-map="airdrop" ${canChooseMap ? '' : 'disabled'}>
              <span>LEGACY WARZONE</span>
              <small>AIRDROP WARZONE (340m)</small>
            </button>
            <button type="button" class="ff-map-btn ${curMap === 'dockyard' ? 'active' : ''}" data-choose-map="dockyard" ${canChooseMap ? '' : 'disabled'}>
              <span>STRIKE SQUAD</span>
              <small>DOCKYARD HARBOR (TDM)</small>
            </button>
          </div>
        </div>

        <div class="ff-quick-dock">
          <button type="button" class="ff-armory-dock" data-act="gunsmith" title="Equip Weapons in Gunsmith">
            <span class="ff-armory-ico">🔫</span>
            <div class="ff-armory-txt">
              <small>EQUIPPED WEAPON</small>
              <b>${esc(WEAPONS[this.s.loadout.primary]?.name || 'ASSAULT RIFLE')}</b>
            </div>
          </button>
        </div>

        <!-- Start a local match against AI operators. -->
        <button type="button" class="ff-start-btn" data-act="start" ${squadReady ? '' : 'disabled'}>
          <div class="ff-start-pulse"></div>
          <div class="ff-start-body">
            <strong class="ff-start-txt">START</strong>
            <span class="ff-start-desc">READY FOR BATTLE</span>
          </div>
          <span class="ff-start-icon">▶</span>
        </button>
      </footer>

      <!-- BOTTOM DOCK NAVIGATION -->
      <nav class="ff-bottom-nav">
        <button type="button" class="ff-nav-item active" data-act="home">
          <span class="ff-nav-glyph">🏠</span>
          <span class="ff-nav-txt">LOBBY</span>
        </button>
        <button type="button" class="ff-nav-item" data-act="gunsmith">
          <span class="ff-nav-glyph">⚔️</span>
          <span class="ff-nav-txt">ARMORY</span>
        </button>
        <button type="button" class="ff-nav-item" data-act="multiplayer">
          <span class="ff-nav-glyph">🌐</span>
          <span class="ff-nav-txt">MULTIPLAYER</span>
        </button>
        <button type="button" class="ff-nav-item" data-act="events">
          <span class="ff-nav-glyph">💎</span>
          <span class="ff-nav-txt">VAULT & SPIN</span>
        </button>
        <button type="button" class="ff-nav-item" data-act="social">
          <span class="ff-nav-glyph">👥</span>
          <span class="ff-nav-txt">FRIENDS</span>
        </button>
        <button type="button" class="ff-nav-item" data-act="settings">
          <span class="ff-nav-glyph">⚙️</span>
          <span class="ff-nav-txt">SETTINGS</span>
        </button>
      </nav>
    </section>`;
  }

  socialHtml() {
    const lb = this.game.lobby;
    const opName = lb?.operatorName || 'OPERATOR';
    const friends = this.cloudFriends;
    const insignia = AVATARS.find((avatar) => avatar.id === this.operatorProfile?.avatar)?.symbol || '◈';
    return `<div class="card op-profile-card">
      <h3>OPERATOR PROFILE</h3>
      ${!this.operatorProfile?.isGuest && this.operatorProfile?.name ? `<div class="operator-account"><span class="profile-insignia" aria-label="${esc(this.operatorProfile.avatar || 'operator')} insignia">${insignia}</span><div><b>${esc(this.operatorProfile.name)}</b><small>PLAYER ID: ${esc(this.operatorProfile.playerId || this.operatorProfile.id)}</small><small>${esc(this.operatorProfile.email || 'FIREBASE ACCOUNT')}</small></div><button type="button" class="btn-login-save" data-signout>SIGN OUT</button></div>` : `<div class="auth-copy">Currently active as <b>${esc(this.operatorProfile?.name || opName)} (Guest Session)</b>. Sign in with Google to sync stats, loadouts, and rankings to the cloud.</div><button type="button" class="btn-login-save" data-act="login">LINK GOOGLE ACCOUNT</button>`}
      <div class="op-stats-summary">
        <span>STATUS: <b>${!this.operatorProfile?.isGuest && this.operatorProfile?.name ? 'GOOGLE VERIFIED' : 'GUEST OPERATOR'}</b></span>
        <span>DIVISION: <b>SPECOPS RECON</b></span>
        <span>SQUAD COMMS: <b>AVAILABLE IN MULTIPLAYER</b></span>
      </div>
    </div>

    <div class="card friends-list-card">
      <div class="friends-head">
        <h3>SQUAD FRIENDS LIST</h3>
        <small>${friends.length} FRIENDS · LIVE STATUS</small>
      </div>
      <div class="friends-grid">
        ${friends.length > 0 ? friends.map((f) => `
          <div class="friend-row">
            <div class="friend-info">
              <span class="friend-name"><b>${esc(f.displayName || 'OPERATOR')}</b> <small>${esc(f.playerId || '')}</small></span>
              <span class="friend-status">${this.presenceByUid?.[f.uid]?.state === 'online' ? 'ONLINE · READY TO PLAY' : 'OFFLINE'}</span>
            </div>
            <div class="friend-actions">
              <button type="button" class="btn-fr-invite" data-cloud-invite="${esc(f.uid)}" ${this.presenceByUid?.[f.uid]?.state !== 'online' ? 'disabled' : ''}>INVITE TO SQUAD</button>
            </div>
          </div>
        `).join('') : `
          <div class="empty-state-notice">
            <span class="empty-state-icon">👥</span>
            <strong>YOU HAVEN'T ADDED ANY FRIENDS YET</strong>
            <p>No friends yet. Add an operator using their Player ID.</p>
          </div>
        `}
      </div>
    </div>
    <div class="card friends-list-card"><h3>SQUAD CONTROL</h3>
      ${this.pendingSquadCode ? `<p>Squad link detected: ${esc(this.pendingSquadCode)}</p><button type="button" data-join-shared>JOIN LINKED SQUAD</button>` : ''}
      ${this.squadState ? `<p>MODE: ${esc(this.squadState.mode)} · MAP: ${esc(this.squadState.map)} · HOST: ${esc(this.squadState.hostUid === this.authUser?.uid ? 'YOU' : 'SQUAD LEADER')}</p>${this.squadState.hostUid === this.authUser?.uid ? `<div class="search-player-bar"><select id="squadMode"><option value="br-solo">Battle Royale · Solo</option><option value="br-duo">Battle Royale · Duo</option><option value="br-squad">Battle Royale · Squad</option><option value="strike-squad">Strike Squad · 4v4</option></select><select id="squadMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select><button type="button" data-squad-mode>UPDATE MODE</button></div>` : ''}<div class="friends-grid">${Object.entries(this.squadState.members || {}).map(([uid, member]) => `<div class="friend-row"><b>${uid === this.authUser?.uid ? 'YOU' : esc(member.displayName || 'SQUADMATE')}</b><span>${member.ready ? 'READY' : 'NOT READY'} ${uid === this.squadState.hostUid ? ' · HOST' : ''}</span>${this.squadState.hostUid === this.authUser?.uid && uid !== this.authUser?.uid ? `<button data-kick-member="${esc(uid)}">REMOVE</button>` : ''}</div>`).join('')}</div><button type="button" data-squad-share>SHARE SQUAD LINK</button><button type="button" data-squad-ready="${this.squadState.members?.[this.authUser?.uid]?.ready ? 'false' : 'true'}">${this.squadState.members?.[this.authUser?.uid]?.ready ? 'NOT READY' : 'READY UP'}</button><button type="button" data-squad-leave>LEAVE SQUAD</button>` : `<p>No active squad.</p><button type="button" data-squad-create>CREATE SQUAD</button><div class="search-player-bar"><input id="squadCode" placeholder="SQUAD CODE"><button type="button" data-squad-join>JOIN</button></div>`}
      ${this.socialNotice ? `<p role="status">${esc(this.socialNotice)}</p>` : ''}
    </div>
    <div class="card friends-list-card"><h3>PRIVATE MATCH</h3><p>One Room Pass per UTC day. Private room setup and password checks use Firebase Functions; live room roster/combat sync is not available yet.</p><label>Mode <select id="roomMode"><option value="br-squad">Battle Royale</option><option value="strike-squad">Strike Squad</option></select></label><label>Map <select id="roomMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select></label><label>Team size <select id="roomTeamSize"><option>1</option><option>2</option><option selected>4</option></select></label><label>Max players <input id="roomMaxPlayers" type="number" min="2" max="32" value="16"></label><label>Spectator slots <input id="roomSpectators" type="number" min="0" max="8" value="2"></label><label>Movement speed <input id="roomSpeed" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>HP <input id="roomHp" type="number" min="100" max="300" step="25" value="200"></label><label>Jump height <input id="roomJump" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>Password (optional) <input id="roomPassword" maxlength="32"></label><button type="button" data-room-create>CREATE PRIVATE MATCH</button><button type="button" data-buy-room-pass>BUY ROOM PASS · 5,000 GOLD</button>${this.createdRoomCode ? `<p>ROOM CODE: <b>${esc(this.createdRoomCode)}</b> <button type="button" data-share-room>SHARE CODE</button></p>` : ''}<div class="search-player-bar"><input id="roomCode" placeholder="ROOM CODE"><input id="roomJoinPassword" placeholder="PASSWORD"><button type="button" data-room-join>JOIN</button></div>
    </div>`;
  }

  eventsHtml() {
    const p = this.progression, d = p.data;
    const loadoutLocked = this.game.started;
    const rewards = [
      'Redline Protocol · AK-47 skin', '+100 Ruby', '+150 Ruby', '+200 Ruby', '+250 Ruby', '+350 Ruby', 'Longwatch · AWM skin',
    ];
    if (d.ownedSkins.includes('redline_ak')) rewards[0] = '+500 Ruby · duplicate conversion';
    if (d.ownedSkins.includes('longwatch_awm')) rewards[6] = '+500 Ruby · duplicate conversion';
    const today = d.lastLogin === new Date().toISOString().slice(0, 10);
    const trackDay = today ? (d.loginStreak || 1) : (d.loginStreak ? (d.loginStreak % 7) + 1 : 1);
    const skins = Object.values(EVENT_SKINS).map((skin) => {
      const owned = d.ownedSkins.includes(skin.id), equipped = d.equippedSkins[skin.weapon] === skin.id;
      const loginDay = skin.id === 'redline_ak' ? 1 : 7;
      return `<article class="operation-skin" style="--skin-accent:${skin.color}"><div class="skin-mark">◆</div><div class="skin-copy"><small>${skin.rarity} ARMORY ISSUE · ${esc(skin.weaponName)}</small><h3>${esc(skin.name)}</h3><p>${esc(skin.perk)}</p></div><button type="button" data-equip-skin="${skin.id}" ${!owned || equipped || loadoutLocked ? 'disabled' : ''}>${equipped ? 'EQUIPPED' : loadoutLocked ? 'LOADOUT LOCKED' : owned ? 'EQUIP' : `DAY ${loginDay} LOGIN REWARD`}</button></article>`;
    }).join('');
    const freeSpin = p.canFreeSpin();
    return `<section class="operations-page">
      <header class="operations-head"><div><small>ATOMIC FRONTLINE · FIELD PROGRAM</small><h1>OPERATION <b>REDLINE</b></h1><p>Earn 15 Ruby per offline elimination, +5 for a headshot, up to 300 daily. Maintain your login streak and draw from the armory.</p></div><div class="operations-balance"><small>RUBY BALANCE</small><b>◆ ${d.ruby.toLocaleString()}</b></div></header>
      <div class="operations-grid">
        <section class="card operation-track"><div class="operation-title"><div><small>RECURRING FIELD PROGRAM</small><h2>LOGIN REQUISITION</h2></div><span>${d.loginStreak} DAY STREAK</span></div><p class="operation-note">Rewards are issued once per UTC day when you sign in. Keep a seven-day streak to receive both weapon skins.</p><div class="login-reward-track">${rewards.map((reward, i) => {
          const day = i + 1, complete = today && day <= d.loginStreak, active = day === trackDay;
          return `<div class="login-reward ${complete ? 'complete' : ''} ${active ? 'current' : ''}"><small>DAY ${day}</small><b>${day === 1 || day === 7 ? '◇' : '◆'}</b><span>${esc(reward)}</span><i>${complete ? 'ISSUED' : active && today ? 'TODAY · ISSUED' : 'LOCKED'}</i></div>`;
        }).join('')}</div><div class="login-reward-status">${today ? 'TODAY’S REQUISITION HAS BEEN ISSUED.' : 'SIGN IN TO START OR CONTINUE YOUR STREAK.'}</div></section>
        <section class="card operation-spin"><div class="operation-title"><div><small>ARMORY DRAW · EARNED CURRENCY ONLY</small><h2>SUPPLY SPIN</h2></div><span>◆ ${SPIN_COST} / DRAW</span></div><div class="spin-display"><div class="spin-emblem">AF</div><div><b>REDLINE ARMORY</b><small>Two field-tested weapon finishes · tactical sidegrades</small></div></div><div class="spin-odds"><span>50% <b>+50 Ruby</b></span><span>30% <b>+125 Ruby</b></span><span>15% <b>+250 Ruby</b></span><span>2% <b>AK-47 skin</b></span><span>2% <b>AWM skin</b></span><span>1% <b>+1,000 Ruby</b></span></div><div class="spin-guarantee">A weapon skin is guaranteed within 10 draws. Duplicate skins convert to 500 Ruby.</div>${this.eventNotice ? `<div class="spin-result" role="status">${esc(this.eventNotice)}</div>` : ''}<div class="spin-actions"><button type="button" class="operation-button secondary" data-event-spin="free" ${!freeSpin ? 'disabled' : ''}>${freeSpin ? 'DAILY FREE DRAW' : 'FREE DRAW USED'}</button><button type="button" class="operation-button" data-event-spin="ruby" ${d.ruby < SPIN_COST ? 'disabled' : ''}>DRAW · ${SPIN_COST} RUBY</button></div></section>
      </div>
      <section class="card operation-armory"><div class="operation-title"><div><small>OWNED ITEMS · GUNSMITH</small><h2>FIELD SKINS</h2></div><span>${d.ownedSkins.length} / ${Object.keys(EVENT_SKINS).length} UNLOCKED</span></div><div class="operation-skins">${skins}</div><p class="operation-fairplay">Skin bonuses apply in offline matches only. Online Ruby payouts stay disabled until match results can be verified. Signed-in Ruby draws use Cloud Functions; guest progress remains local to this device.</p></section>
    </section>`;
  }

  showLoginReward(reward) {
    if (reward.type === 'ruby') this.showRubyToast(reward.amount, 'DAILY REQUISITION');
    else this.showRubyToast(0, `${EVENT_SKINS[reward.id]?.name || 'ARMORY SKIN'} UNLOCKED`);
  }

  showRubyToast(amount, label = 'ELIMINATION REQUISITION') {
    let toast = document.getElementById('progressionToast');
    if (!toast) { toast = document.createElement('div'); toast.id = 'progressionToast'; toast.className = 'progression-toast'; document.body.appendChild(toast); }
    toast.textContent = amount ? `◆ +${amount} RUBY · ${label}` : `◆ ${label}`;
    toast.classList.add('visible');
    clearTimeout(this._progressionToastTimer);
    this._progressionToastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
  }

  lobbyHtml() {
    const lb = this.game.lobby;
    const op1 = lb?.operatorName || 'OPERATOR';
    const op2 = lb?.squadmateName || 'OPEN SQUAD SLOT';
    const isMic = lb?.micActive ?? false;
    const mapName = this.game.selectedMap === 'ashfall' ? 'MAP 03: ASHFALL CITY (PARACHUTE DROP)' : this.game.selectedMap === 'airdrop' ? 'MAP 02: AIRDROP WARZONE (PARACHUTE DROP)' : 'MAP 01: DOCKYARD HARBOR (GROUND)';
    return `<div class="card lobby-main-card">
      <div class="lobby-card-head">
        <h3>3D SQUAD LOBBY // SQUAD ALPHA</h3>
      <span class="lobby-tag">${this.operatorProfile?.name ? 'OPERATOR VERIFIED · SQUAD SLOT OPEN' : 'GUEST SESSION · SIGN IN TO SAVE PROFILE'}</span>
      </div>
      <p class="lobby-desc">Both operators are standing live in 3D on the squad podium. Talk with your squadmate via live microphone comms before deploying.</p>
      
      <div class="lobby-podium-preview-card">
        <div class="lobby-op-meta">
          <div class="op-slot-box left">
            <span class="badge">SLOT 01 · YOU</span>
            <strong>${esc(op1)}</strong>
            <small>PRIMARY: ${esc(this.s.loadout.primary.toUpperCase())}</small>
          </div>
          <div class="podium-vs">⚔️ SQUAD</div>
          <div class="op-slot-box right">
            <span class="badge">SLOT 02 · SQUADMATE</span>
            <strong>${esc(op2)}</strong>
            <small>STATUS: READY FOR COMBAT</small>
          </div>
        </div>
      </div>

      <div class="lobby-mic-control-bar">
        <button type="button" id="btnToggleLobbyMic" class="btn-lobby-mic ${isMic ? 'active' : ''}">
          <span>🎙️</span> ${isMic ? 'SQUAD MIC: TRANSMITTING' : 'SQUAD MIC: MUTED (CLICK TO UNMUTE)'}
        </button>
        <span class="mic-hint">Live 48kHz audio comms with low-latency WebAudio DSP.</span>
      </div>

      <div class="lobby-deploy-section">
        <div class="cur-map-box">
          <span class="lbl">SELECTED MAP:</span>
          <strong>${mapName}</strong>
        </div>
        <div class="lobby-deploy-btns">
          <button type="button" class="btn-deploy-both primary" data-act="tdm">DEPLOY SQUAD (TDM) ▶</button>
          <button type="button" class="btn-deploy-duel" data-act="duel">1 VS 1 DUEL SHOWDOWN ⚔️</button>
        </div>
      </div>
    </div>`;
  }

  controlsHtml() {
    const k = (key, label) => `<div class="krow"><span class="keys">${key.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${label}</span></div>`;
    const cursorKey = CURSOR_KEYS.find((x) => x.code === this.s.cursorKey)?.label || 'LEFT ALT';
    const cursorMode = this.s.cursorMode === 'toggle' ? 'Toggle (press once to show, again to hide)' : 'Hold (keep the key down)';
    return `<div class="card"><h3>Controls</h3><div class="kgrid">
      <div>${k('W A S D', 'Move')}${k('Mouse', 'Look')}${k('LMB', 'Fire')}${k('RMB', 'Aim down sights')}
      ${k('Shift', 'Sprint · double-tap tactical sprint · hold breath when scoped')}${k('Space', 'Jump · vault · mantle')}
      ${k('C', 'Crouch · while sprinting: slide')}${k('Alt', 'Slow walk (silent)')}${k('Q E', 'Lean left / right')}</div>
      <div>${k('R', 'Reload (tactical keeps one chambered)')}${k('B', 'Fire mode')}${k('1 2', 'Primary / secondary (or wheel)')}
      ${k('V', 'Melee · backstab kills')}${k('G', 'Frag grenade · hold to cook')}${k('I', 'Inspect weapon')}${k('L', 'Toggle laser')}
      ${k('Tab', 'Scoreboard')}${k('Esc', 'Pause')}</div>
    </div>
    <div class="card cursor-controls-card"><h3>In-match cursor</h3>
      <div class="krow"><span class="keys"><kbd>${cursorKey}</kbd></span><span>${cursorMode} — summons the mouse arrow so you can click HUD buttons, the map, inventory and chat. Camera look and firing pause while it is up.</span></div>
      <p class="controls-note">Rebind the key and switch between Hold / Toggle in <b>Settings › In-Match Cursor</b>.</p>
    </div></div>
    <div class="card"><h3>Field notes</h3><div class="notes">
      <p>Bullets are simulated projectiles with travel time and drop. Wood, plaster and thin metal can be shot through; concrete and brick stop rounds.</p>
      <p>Tactical reloads are faster and keep a round chambered. Sprinting lowers your weapon — there is a short sprint-to-fire delay.</p>
      <p>Bots hear unsuppressed gunfire and footsteps; walk or crouch to stay quiet. Four kills without dying calls in a UAV.</p>
    </div></div>`;
  }

  creditsHtml() {
    const c = (what, who) => `<div class="cr"><b>${what}</b><span>${who}</span></div>`;
    return `<div class="card"><h3>Credits</h3><div class="credits">
      ${c('First-person guns', 'Sketchfab CC BY 4.0: Firewarden (M4A1), Hitansh_3DArtist (SCAR-L), Rotuma (MP5), Naudaff3D (M24), erhanmatur (AWM), Alexcanot (P226), egorbelous (M1911); ArmsMuseum (VSS, CC0); tris09 (870)')}
      ${c('Optics', 'valterjherson1, Argentavisss, ense7en — CC BY 4.0')}
      ${c('First-person arms & grip templates', 'DJMaesen, ccransh — CC BY 4.0')}
      ${c('First-person rifle animations', 'Free FPS Template (Fab), used under its licence')}
      ${c('Fallback weapons & FP data', 'Operation Steel Tide (MIT) · meshes CC0 by nisu, taradavies, Quaternius')}
      ${c('Soldiers', '1799danly (tactical suit), BAMEN — CC BY 4.0')}
      ${c('Bot motion capture', '100STYLE (Mason, Starke, Komura) — CC BY 4.0 · Quaternius UAL 1 & 2 — CC0')}
      ${c('Gunshots & foley', 'The Free Firearm Sound Library — CC0')}
      ${c('Impacts, footsteps, UI & explosion sounds', 'Kenney (Impact, Interface, Sci-Fi Sounds) — CC0')}
      ${c('Textures, props, HDRI, decals', 'ambientCG & Poly Haven — CC0')}
      ${c('Ashfall City rubble surface', 'Rubble 1K by Amal Kumar · Poly Haven · CC0')}
      ${c('Upscaling', 'AMD FidelityFX FSR 1 (EASU/RCAS) — MIT')}
      ${c('Fonts', 'Rajdhani, Barlow Condensed — SIL OFL')}
      ${c('Full list', 'See README.md › Credits & licences')}
    </div></div>`;
  }

  settingsHtml() {
    const s = this.s;
    const range = (key, label, min, max, step, fmt = (v) => v) => `<label>${label}</label><div class="rng"><input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}" style="--p:${((s[key] - min) / (max - min)) * 100}%"></div><span class="val" data-val="${key}">${fmt(s[key])}</span>`;
    const check = (key, label) => `<label>${label}</label><label class="tog"><input type="checkbox" data-set="${key}" ${s[key] ? 'checked' : ''}><i></i></label><span></span>`;
    const sel = (key, label, opts) => `<label>${label}</label><div class="seg">${opts.map(([v, t]) => `<button class="${String(s[key]) === String(v) ? 'on' : ''}" data-seg="${key}" data-v="${v}">${t}</button>`).join('')}</div><span></span>`;
    return `<div class="card"><h3>Mouse</h3><div class="opts">
      ${range('sensitivity', 'Sensitivity', 0.2, 6, 0.05)}${range('adsSensMult', 'ADS sens multiplier', 0.3, 2, 0.05)}
      ${check('invertY', 'Invert Y')}${check('toggleAds', 'Toggle ADS')}${check('holdCrouch', 'Hold to crouch')}
    </div></div>
    <div class="card"><h3>In-Match Cursor</h3><div class="opts">
      <label>Cursor mode</label><div class="seg">${[['hold', 'Hold'], ['toggle', 'Toggle']].map(([v, t]) => `<button class="${s.cursorMode === v ? 'on' : ''}" data-seg="cursorMode" data-v="${v}">${t}</button>`).join('')}</div><span></span>
      <label>Summon key</label><div class="seg cursor-key-seg">${CURSOR_KEYS.map((k) => `<button class="${s.cursorKey === k.code ? 'on' : ''}" data-cursor-key="${k.code}" title="Rebind the cursor summon key">${k.label}</button>`).join('')}</div><span></span>
      ${range('cursorSensitivity', 'Cursor sensitivity', 0.25, 3, 0.05)}
      ${range('cursorSize', 'Cursor size', 0.5, 2, 0.05, (v) => Math.round(v * 100) + '%')}
      <label>Custom HUD</label><div class="seg"><button data-act="hud-editor">CUSTOMIZE HUD…</button></div><span></span>
    </div></div>
    <div class="card"><h3>Video</h3><div class="opts">
      ${range('fov', 'Field of view', 70, 120, 1)}${range('viewmodelFov', 'Viewmodel FOV', 40, 70, 1)}
      ${sel('quality', 'Quality', [[0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']])}
      ${sel('fxQuality', 'Visual effects', [[0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']])}
      ${range('fxIntensity', 'Effects intensity', 0, 1.5, 0.05, (v) => Math.round(v * 100) + '%')}
      ${check('fxTracers', 'Bullet tracers')}${check('fxMuzzle', 'Muzzle flash')}${check('fxCasings', 'Shell casings')}
      ${check('fxShake', 'Screen shake')}${check('fxTeamColors', 'Team-coloured tracers')}${check('fxNearMiss', 'Near-miss indicator')}
      ${sel('upscaling', 'Upscaling (FSR 1)', [['off', 'Off'], ['quality', 'Quality'], ['balanced', 'Balanced'], ['performance', 'Performance'], ['dynamic', 'Dynamic']])}
      ${range('sharpness', 'Sharpness', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      <label>Render resolution</label><span class="val resinfo" data-resinfo>${this.resInfo()}</span><span></span>
      ${range('renderScale', 'Render scale (upscaling off)', 0.5, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      ${check('fpsCounter', 'Show FPS')}${check('dynamicRes', 'Dynamic resolution')}${check('adaptiveQuality', 'Adaptive quality')}${check('reduceMotion', 'Reduce camera motion')}
      <label>Graphics benchmark</label><div class="seg"><button data-bench>Run graphics benchmark</button></div><span></span>
      <label>Crosshair colour</label><div class="swatches">${['#ffffff', '#7dff6a', '#3fe0ff', '#ffd23f', '#ff4df0'].map((c) => `<button class="${s.crosshairColor === c ? 'on' : ''}" data-color="${c}" style="--c:${c}"></button>`).join('')}</div><span></span>
    </div></div>
    <div class="card"><h3>Audio</h3><div class="opts">${range('volume', 'Master volume', 0, 1, 0.01, (v) => Math.round(v * 100))}</div></div>
    <div class="card"><h3>Match</h3><div class="opts">
      ${sel('botDifficulty', 'Bot difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]))}
      ${range('botCount', 'Bots per team', 1, 8, 1)}
      ${check('godMode', 'Practice: invulnerable')}
    </div></div>`;
  }

  gunsmithHtml() {
    const lo = this.s.loadout;
    const cur = this.gsWeapon || lo.primary;
    this.gsWeapon = cur;
    const def = WEAPONS[cur];
    const att = { ...(def.defaults || {}), ...(lo.attachments[cur] || {}) };
    const list = (ids, slotName) => ids.map((id) => {
      const w = WEAPONS[id];
      const eq = (slotName === 'primary' ? lo.primary : lo.secondary) === id;
      return `<button class="wbtn ${id === cur ? 'sel' : ''} ${eq ? 'eq' : ''}" data-gs-weapon="${id}" data-gs-slot="${slotName}"><span class="wn">${esc(w.name)}</span><small>${esc(w.cls)}</small>${eq ? '<em>EQUIPPED</em>' : ''}</button>`;
    }).join('');
    const slotsHtml = SLOTS.map((slot) => {
      const opts = def.attachments.filter((a) => ATTACHMENTS[a].slot === slot);
      if (!opts.length) return '';
      return `<div class="slot"><h4>${slot}</h4>
        <button class="att ${!att[slot] ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="">None</button>
        ${opts.map((a) => `<button class="att ${att[slot] === a ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="${a}">${esc(ATTACHMENTS[a].name)}</button>`).join('')}
      </div>`;
    }).join('');
    const base = computeStats(cur, {});
    const st = computeStats(cur, att);
    const bar = (label, v, b, max, invert = false, fmt = (x) => x) => {
      const pct = Math.min(100, (v / max) * 100), bp = Math.min(100, (b / max) * 100);
      const better = invert ? v < b : v > b;
      const cls = Math.abs(v - b) < 1e-6 ? '' : better ? 'delta-up' : 'delta-down';
      return `<span>${label}</span><div class="barbg"><i style="width:${Math.min(pct, bp)}%"></i>${cls ? `<i class="${cls}" style="left:${Math.min(pct, bp)}%;width:${Math.abs(pct - bp)}%"></i>` : ''}</div><span class="sv ${cls}">${fmt(v)}</span>`;
    };
    const ttk = Math.ceil(100 / st.damage[0]) - 1;
    return `<div class="gs">
      <div class="card"><h3>Primary</h3><div class="wlist">${list(PRIMARY_LIST, 'primary')}</div>
        <h3 style="margin-top:14px">Secondary</h3><div class="wlist">${list(SECONDARY_LIST, 'secondary')}</div></div>
      <div class="card"><h3>${esc(def.name)} <span class="dim">· ${esc(def.cls)}</span></h3><div class="gun-preview"><canvas data-gun-preview></canvas><small>HOVER A WEAPON · AUTO ROTATING 3D VIEW</small></div><div class="slots">${slotsHtml}</div></div>
      <div class="card"><h3>Performance</h3><div class="stats">
        ${bar('Damage', st.damage[0], base.damage[0], 130)}
        ${bar('Range', st.range[1], base.range[1], 160, false, (x) => Math.round(x) + 'm')}
        ${bar('Fire rate', st.rpm, base.rpm, 1100, false, (x) => x + ' rpm')}
        ${bar('ADS time', st.ads, base.ads, 0.6, true, (x) => Math.round(x * 1000) + 'ms')}
        ${bar('Recoil control', 2 - st.vRecoilMul, 2 - base.vRecoilMul, 1.4, false, (x) => Math.round(x * 100) + '%')}
        ${bar('Mobility', st.mobility, base.mobility, 1.1, false, (x) => Math.round(x * 100) + '%')}
        ${bar('Magazine', st.mag, base.mag, 100)}
        ${bar('Tac reload', st.tacReload || st.shellReload, base.tacReload || base.shellReload, 6, true, (x) => x.toFixed(2) + 's')}
        ${bar('Hip spread', st.hipSpread, base.hipSpread, 7, true, (x) => x.toFixed(1) + '°')}
      </div><div class="ttk"><span><b>${ttk + 1}</b> shots to kill</span><span>TTK <b>${Math.round((ttk * 60000) / st.rpm)}</b> ms</span><span>${st.modes.join(' / ').toUpperCase()}</span>${st.suppressed ? '<span class="sup">SUPPRESSED</span>' : ''}</div></div>
    </div>`;
  }

  /** "1232×693 → 1600×900 (FSR Quality)" for the settings page (render owner). */
  resInfo() {
    const R = this.game.renderer, i = R?.internalSize, o = R?.outputSize;
    if (!i || !o) return '';
    const up = i.w !== o.w || i.h !== o.h;
    const mode = { off: 'native', quality: 'FSR Quality', balanced: 'FSR Balanced', performance: 'FSR Performance', dynamic: 'FSR Dynamic' }[R.upscaling] || '';
    return up ? `${i.w}×${i.h} → ${o.w}×${o.h} · ${mode}` : `${o.w}×${o.h} · ${R.upscaling === 'off' ? 'native' : mode + ' (100%)'}`;
  }

  bindPage() {
    const m = this.main, s = this.s, g = this.game;
    if (this.page === 'gunsmith') this._mountGunPreview(this.gsWeapon || s.loadout.primary);
    m.querySelectorAll('[data-event-spin]').forEach((button) => button.addEventListener('click', async () => {
      const useFree = button.dataset.eventSpin === 'free';
      button.disabled = true;
      button.classList.add('drawing');
      button.textContent = 'SECURING DRAW…';
      setTimeout(async () => {
        let result;
        if (this.authUser?.uid) {
          try {
            result = await EconomyService.draw(useFree);
            this.progression.data.ruby = Number(result.ruby) || 0;
            this.progression.data.ownedSkins = result.ownedSkins || [];
            this.progression.data.pity = Number(result.pity) || 0;
            this.progression.data.lastFreeSpin = result.lastFreeDraw || '';
            this.progression._save();
          } catch (error) { result = { error: error.message || 'CLOUD DRAW FAILED' }; }
        } else result = this.progression.spin(useFree); // Guest wallet is a local, non-transferable demo.
        if (result.error) this.eventNotice = result.error;
        else {
          const prize = result.prize;
          this.eventNotice = prize.type === 'skin'
            ? `${EVENT_SKINS[prize.id]?.name || 'FIELD SKIN'} UNLOCKED · WALLET ◆ ${this.progression.data.ruby.toLocaleString()}`
            : `DRAW COMPLETE · +${prize.amount} RUBY · WALLET ◆ ${this.progression.data.ruby.toLocaleString()}`;
          g.audio?.ui('streak');
        }
        if (this.page === 'events') this.renderPage();
      }, 520);
    }));
    m.querySelectorAll('[data-equip-skin]').forEach((button) => button.addEventListener('click', () => {
      if (!this.progression.equipSkin(button.dataset.equipSkin)) return;
      g.applyLoadoutChange?.();
      this.eventNotice = `${EVENT_SKINS[button.dataset.equipSkin]?.name || 'FIELD SKIN'} EQUIPPED`;
      g.audio?.ui('click');
      this.renderPage();
    }));
    m.querySelectorAll('[data-gs-weapon]').forEach((el) => el.addEventListener('pointerenter', () => this._showGunPreview(el.dataset.gsWeapon)));
    const refreshRes = () => { const el = m.querySelector('[data-resinfo]'); if (el) el.textContent = this.resInfo(); };

    // --- Map Selection Choice ---
    m.querySelectorAll('[data-choose-map]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mapKey = btn.dataset.chooseMap;
        if (this.squadState && this.squadState.hostUid !== this.authUser?.uid) return;
        g.selectedMap = mapKey;
        m.querySelectorAll('[data-choose-map]').forEach((b) => b.classList.toggle('active', b.dataset.chooseMap === mapKey));
        const title = m.querySelector('.ff-mode-title');
        if (title) title.textContent = LOBBY_CONFIG.maps.find((map) => map.id === mapKey)?.name || 'DOCKYARD HARBOR';
        const type = m.querySelector('.ff-mode-type');
        if (type) type.textContent = LOBBY_CONFIG.maps.find((map) => map.id === mapKey)?.type || 'BATTLE ROYALE';
        const icon = m.querySelector('.ff-mode-icon');
        if (icon) icon.textContent = isBattleRoyaleMap(mapKey) ? '🪂' : '🎖️';
        const pill = m.querySelector('.active-map-pill');
        if (pill) pill.textContent = `CURRENT: ${LOBBY_CONFIG.maps.find((map) => map.id === mapKey)?.name || 'DOCKYARD HARBOR'}`;
        if (this.squadState && this.squadState.hostUid === this.authUser?.uid) {
          const mode = isBattleRoyaleMap(mapKey) ? (this.squadState.mode.startsWith('br-') ? this.squadState.mode : 'br-squad') : 'strike-squad';
          try { await SquadService.setMode(mode, mapKey); }
          catch (error) { this.socialNotice = error.message || 'COULD NOT UPDATE SQUAD MAP'; this.renderPage(); }
        }
        g.audio?.ui('click');
      });
    });

    m.querySelectorAll('[data-provider]').forEach((button) => button.addEventListener('click', async () => {
      const provider = button.dataset.provider;
      if (this.authBusy) return;
      this.authBusy = true;
      this.authState = 'authenticating';
      this.authMessage = `CONNECTING TO ${provider.toUpperCase()}… PLEASE SELECT YOUR ACCOUNT IN THE POPUP`;
      this.renderPage();

      try {
        const result = await startProviderSignIn(provider);
        const user = result?.user || auth?.currentUser;
        if (user) {
          await this.handleAuthenticatedUser(user);
        }
      } catch (error) {
        console.warn('Sign-in error:', error);
        this.authState = 'error';
        const msg = firebaseCredentialError(error);
        if (provider === 'facebook' && (error?.code?.includes('configuration') || error?.code?.includes('operation-not-allowed') || String(error?.message).includes('configuration-not-found'))) {
          this.authMessage = 'Facebook Sign-In is not enabled in Firebase Console. Go to Firebase Console > Authentication > Sign-in method > Facebook to add your Meta App ID & Secret, or continue with Google or Guest.';
        } else if (provider === 'google' && (error?.code?.includes('configuration') || String(error?.message).includes('configuration-not-found'))) {
          this.authMessage = 'Google Sign-In is not enabled in your Firebase Console. Go to Firebase Console > Authentication > Sign-in method > Google to enable it, or click Deploy Now below to play as Guest.';
        } else {
          this.authMessage = msg;
        }
        this.renderPage();
      } finally {
        this.authBusy = false;
      }
    }));
    m.querySelectorAll('[data-act-cancel="auth"]').forEach((button) => button.addEventListener('click', () => {
      this.authBusy = false;
      this.authState = 'unauthenticated';
      this.authMessage = '';
      this.renderPage();
    }));
    m.querySelectorAll('[data-act-guest="play"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activateGuest();
      });
    });
    const guestInput = m.querySelector('#guestCallsignInput');
    if (guestInput) {
      guestInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.activateGuest();
        }
      });
    }
    m.querySelectorAll('[data-signout]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      localStorage.removeItem('atomicfrontline.guestMode');
      this.operatorProfile = null;
      this.authUser = null;
      this.authToken = '';
      try { await endSession(); }
      catch (error) { this.authMessage = firebaseCredentialError(error); }
      finally {
        this.authState = 'unauthenticated';
        this.page = 'login';
        this.renderPage();
      }
    }));
    m.querySelector('[data-open-credits]')?.addEventListener('click', () => { this.page = 'credits'; this.renderPage(); });
    const nicknameInput = m.querySelector('[name="nickname"]');
    if (nicknameInput) {
      const status = m.querySelector('[data-nick-status]');
      let checkTimer;
      nicknameInput.addEventListener('input', () => {
        const value = nicknameInput.value.trim();
        const preview = m.querySelector('[data-preview-name]');
        if (preview) preview.textContent = value || 'YOUR CALLSIGN';
        clearTimeout(checkTimer);
        if (!/^[A-Za-z0-9_]{3,16}$/.test(value)) { if (status) status.textContent = 'USE 3–16 LETTERS, NUMBERS, OR UNDERSCORES'; return; }
        if (status) status.textContent = 'CHECKING AVAILABILITY…';
        checkTimer = setTimeout(async () => {
          try { const available = await checkNicknameAvailable(value); if (status && nicknameInput.value.trim() === value) status.textContent = available ? 'NICKNAME AVAILABLE' : 'NICKNAME ALREADY IN USE'; }
          catch (error) { if (status) status.textContent = firebaseCredentialError(error); }
        }, 350);
      });
    }
    m.querySelectorAll('[data-avatar]').forEach((button) => button.addEventListener('click', () => {
      this.selectedAvatar = button.dataset.avatar;
      m.querySelectorAll('[data-avatar]').forEach((item) => { const selected = item.dataset.avatar === this.selectedAvatar; item.classList.toggle('selected', selected); item.setAttribute('aria-pressed', String(selected)); });
      const preview = m.querySelector('[data-preview-avatar]');
      if (preview) preview.textContent = AVATARS.find((item) => item.id === this.selectedAvatar)?.symbol || '◈';
    }));
    m.onsubmit = async (event) => {
      const profileForm = event.target.closest('[data-player-form]');
      if (!profileForm) return;
      event.preventDefault();
      const input = profileForm.querySelector('[name="nickname"]');
      const status = profileForm.querySelector('[data-auth-message]');
      const submit = profileForm.querySelector('[data-create-profile]');
      const nickname = input.value.trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(nickname)) { if (status) status.textContent = 'USE 3–16 LETTERS, NUMBERS, OR UNDERSCORES.'; input.focus(); return; }
      if (submit) submit.disabled = true;
      try {
        if (status) status.textContent = 'RESERVING NICKNAME AND SAVING PROFILE…';
        const profile = await createPlayerProfile(this.authUser, nickname, this.selectedAvatar, this.s);
        await this._activateProfile(profile, this.authUser);
      } catch (error) { if (status) status.textContent = firebaseCredentialError(error); if (submit) submit.disabled = false; }
    };

    m.querySelectorAll('[data-friend-response]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try { const accepted = button.dataset.friendResponse === 'accept'; await FriendsService.respondRequest(button.dataset.requestId, accepted); this.socialNotice = accepted ? 'FRIEND REQUEST ACCEPTED' : 'FRIEND REQUEST DECLINED'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT UPDATE REQUEST'; }
      this.renderPage();
    }));
    m.querySelectorAll('[data-cloud-invite]').forEach((button) => button.addEventListener('click', async () => {
      button.disabled = true;
      try { await SquadService.invite(button.dataset.cloudInvite); this.socialNotice = 'SQUAD INVITE SENT · EXPIRES IN 60 SECONDS'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT INVITE OPERATOR'; }
      this.renderPage();
    }));
    m.querySelector('[data-squad-create]')?.addEventListener('click', async () => {
      try { const result = await SquadService.create('br-squad', this.game.selectedMap || 'airdrop'); this._watchSquad(result.squadId); this.socialNotice = `SQUAD CREATED · CODE ${result.squadId}`; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT CREATE SQUAD'; }
      this.renderPage();
    });
    m.querySelector('[data-join-shared]')?.addEventListener('click', async () => {
      try { const result = await SquadService.joinByCode(this.pendingSquadCode); this._watchSquad(result.squadId); this.pendingSquadCode = ''; history.replaceState({}, '', `${location.pathname}${location.hash}`); this.socialNotice = 'JOINED LINKED SQUAD'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT JOIN LINKED SQUAD'; }
      this.renderPage();
    });
    m.querySelector('[data-squad-join]')?.addEventListener('click', async () => {
      try { const result = await SquadService.joinByCode(m.querySelector('#squadCode')?.value); this._watchSquad(result.squadId); this.socialNotice = 'JOINED SQUAD'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT JOIN SQUAD'; }
      this.renderPage();
    });
    m.querySelector('[data-squad-leave]')?.addEventListener('click', async () => {
      try { await SquadService.leave(); this._squadUnsubscribe?.(); this.squadState = null; this._activeSquadId = ''; this.socialNotice = 'LEFT SQUAD'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT LEAVE SQUAD'; }
      this.renderPage();
    });
    m.querySelector('[data-squad-ready]')?.addEventListener('click', async (event) => {
      try { await SquadService.setReady(event.currentTarget.dataset.squadReady === 'true'); }
      catch (error) { this.socialNotice = error.message || 'COULD NOT UPDATE READY STATE'; this.renderPage(); }
    });
    m.querySelector('[data-squad-mode]')?.addEventListener('click', async () => {
      const mode = m.querySelector('#squadMode').value;
      const map = mode === 'strike-squad' ? 'dockyard' : m.querySelector('#squadMap').value;
      try { await SquadService.setMode(mode, map); this.socialNotice = 'SQUAD MODE UPDATED'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT CHANGE SQUAD MODE'; }
      this.renderPage();
    });
    m.querySelector('[data-squad-share]')?.addEventListener('click', async () => {
      const url = new URL(location.href); url.searchParams.set('squad', this._activeSquadId || '');
      try { if (navigator.share) await navigator.share({ title: 'Atomic Frontline Squad', url: url.href }); else { await navigator.clipboard.writeText(url.href); this.socialNotice = 'SQUAD LINK COPIED'; } }
      catch (error) { if (error?.name !== 'AbortError') this.socialNotice = 'COULD NOT SHARE SQUAD LINK'; }
      this.renderPage();
    });
    m.querySelectorAll('[data-kick-member]').forEach((button) => button.addEventListener('click', async () => {
      try { await SquadService.kick(button.dataset.kickMember); this.socialNotice = 'SQUAD MEMBER REMOVED'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT REMOVE MEMBER'; }
      this.renderPage();
    }));
    m.querySelector('[data-room-create]')?.addEventListener('click', async () => {
      try {
        const mode = m.querySelector('#roomMode').value, map = m.querySelector('#roomMap').value;
        const result = await RoomService.create({ mode, map, password: m.querySelector('#roomPassword').value, teamSize: Number(m.querySelector('#roomTeamSize').value), maxPlayers: Number(m.querySelector('#roomMaxPlayers').value), spectatorSlots: Number(m.querySelector('#roomSpectators').value), movementSpeed: Number(m.querySelector('#roomSpeed').value), hp: Number(m.querySelector('#roomHp').value), jumpHeight: Number(m.querySelector('#roomJump').value) });
        this.createdRoomCode = result.code; this.socialNotice = `PRIVATE ROOM CREATED · CODE ${result.code}`;
      } catch (error) { this.socialNotice = error.message || 'COULD NOT CREATE PRIVATE ROOM'; }
      this.renderPage();
    });
    m.querySelector('[data-buy-room-pass]')?.addEventListener('click', async () => {
      try { await EconomyService.purchase('room_pass'); this.socialNotice = 'ROOM PASS ADDED TO INVENTORY'; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT PURCHASE ROOM PASS'; }
      this.renderPage();
    });
    m.querySelector('[data-share-room]')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(this.createdRoomCode); this.socialNotice = 'ROOM CODE COPIED'; }
      catch { this.socialNotice = `SHARE ROOM CODE ${this.createdRoomCode}`; }
      this.renderPage();
    });
    m.querySelector('[data-room-join]')?.addEventListener('click', async () => {
      try { const result = await RoomService.join(m.querySelector('#roomCode').value, m.querySelector('#roomJoinPassword').value); this.socialNotice = `JOINED ROOM ${result.code} · LOBBY READY`; }
      catch (error) { this.socialNotice = error.message || 'COULD NOT JOIN PRIVATE ROOM'; }
      this.renderPage();
    });

    m.addEventListener('click', (e) => {
      const addFr = e.target.closest('[data-add-friend]');
      if (addFr) {
        const name = addFr.dataset.addFriend;
        const added = g.lobby?.addFriend(name);
        g.audio?.ui('streak');
        addFr.textContent = added ? 'FRIEND ADDED ✓' : 'ALREADY ADDED';
        addFr.disabled = true;
        g.multiplayer?.refreshFriends();
        setTimeout(() => this.renderPage(), 900);
        return;
      }
      const invLobby = e.target.closest('[data-invite-lobby]');
      if (invLobby) {
        const name = invLobby.dataset.inviteLobby;
        g.lobby?.setSquadmate(name);
        g.multiplayer?.open();
        g.multiplayer?.inviteFriend(name);
        g.audio?.ui('click');
        return;
      }
      const duelFr = e.target.closest('[data-duel-friend]');
      if (duelFr) {
        const name = duelFr.dataset.duelFriend;
        g.lobby?.setSquadmate(name);
        this.action('duel');
        return;
      }
      const micBtn = e.target.closest('#btnToggleLobbyMic');
      if (micBtn) {
        g.lobby?.toggleMic();
        g.audio?.ui('click');
        this.renderPage();
        return;
      }
    });
    m.querySelectorAll('input[data-set]').forEach((el) => {
      const key = el.dataset.set;
      el.addEventListener('input', () => {
        let v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        s[key] = v;
        if (key === 'botCount') s.botCountAuto = false;
        if (el.type === 'range') el.style.setProperty('--p', `${((v - el.min) / (el.max - el.min)) * 100}%`);
        const lbl = m.querySelector(`[data-val="${key}"]`);
        if (lbl) lbl.textContent = key === 'volume' ? Math.round(v * 100) : key === 'renderScale' || key === 'sharpness' ? Math.round(v * 100) + '%' : v;
        if (key === 'volume') g.audio.setVolume(v);
        if (key === 'adaptiveQuality' && !v) s.adaptiveLevel = 0;
        if (['renderScale', 'sharpness', 'dynamicRes', 'adaptiveQuality'].includes(key)) { g.renderer.applySettings(); refreshRes(); }
        if (key.startsWith('fx')) g.effects?.applySettings();
        if (el.type === 'checkbox') g.audio.ui('click');
        saveSettings(s);
        this.persistSettingsToCloud();
      });
    });
    m.querySelectorAll('[data-seg]').forEach((el) => el.addEventListener('click', () => {
      const key = el.dataset.seg;
      s[key] = key === 'quality' ? parseInt(el.dataset.v, 10) : el.dataset.v;
      if (key === 'quality') {
        // A manual pick ends automatic quality (GPU tier + adaptive step-downs). Upscaling follows the preset until
        // the player picks an upscaling mode themselves.
        s.qualityAuto = false; s.adaptiveLevel = 0;
        if (s.upscalingAuto !== false) s.upscaling = ['performance', 'balanced', 'quality', 'off'][s.quality];
      }
      if (key === 'upscaling') s.upscalingAuto = false;
      if (key === 'cursorMode') {
        // Switching modes must not leave a cursor stuck on screen.
        g.input.setCursorMode(s.cursorMode);
        g.input.dismissCursor();
      }
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      if (key === 'quality' || key === 'upscaling') {
        g.renderer.applySettings();
        m.querySelectorAll('[data-seg="upscaling"]').forEach((b) => b.classList.toggle('on', b.dataset.v === s.upscaling));
        refreshRes();
      }
      if (key === 'fxQuality') g.effects?.applySettings();
      g.audio.ui('click');
      saveSettings(s);
      this.persistSettingsToCloud();
    }));
    m.querySelector('[data-bench]')?.addEventListener('click', () => { g.audio.ui('click'); runBenchmark(g); });

    // Cursor summon key rebinding.
    m.querySelectorAll('[data-cursor-key]').forEach((el) => el.addEventListener('click', () => {
      s.cursorKey = el.dataset.cursorKey;
      g.input.setCursorKey(s.cursorKey);
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click');
      saveSettings(s);
      this.persistSettingsToCloud();
    }));

    // "Customize HUD" shortcut inside the Settings page.
    m.querySelector('[data-act="hud-editor"]')?.addEventListener('click', () => {
      g.input.dismissCursor();
      g.input.unlock();
      this.close();
      g.paused = true;
      this.game.hudEditor?.show();
    });

    m.querySelectorAll('[data-color]').forEach((el) => el.addEventListener('click', () => {
      s.crosshairColor = el.dataset.color;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click'); saveSettings(s); this.persistSettingsToCloud();
    }));
    m.querySelectorAll('[data-gs-weapon]').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.gsWeapon;
      if (el.dataset.gsSlot === 'primary') s.loadout.primary = id; else s.loadout.secondary = id;
      this.gsWeapon = id;
      saveSettings(s); this.persistSettingsToCloud(); g.audio.ui('click'); g.applyLoadoutChange(); this._rerender();
    }));
    m.querySelectorAll('[data-gs-att]').forEach((el) => el.addEventListener('click', () => {
      const cur = this.gsWeapon;
      const att = { ...(WEAPONS[cur].defaults || {}), ...(s.loadout.attachments[cur] || {}) };
      const slot = el.dataset.gsAtt, val = el.dataset.gsVal;
      if (val) att[slot] = val; else delete att[slot];
      // Store explicit nulls so removing a default attachment sticks.
      const store = { ...att };
      for (const sl of SLOTS) if (!(sl in store)) store[sl] = null;
      s.loadout.attachments[cur] = store;
      saveSettings(s); this.persistSettingsToCloud(); g.audio.ui('click'); g.applyLoadoutChange(); this._rerender();
    }));
  }

  _stopGunPreview() { cancelAnimationFrame(this._gunPreviewFrame); this._gunPreview?.dispose(); this._gunPreview = null; this._gunPreviewScene = null; }
  _mountGunPreview(id) {
    this._stopGunPreview();
    const canvas=this.main.querySelector('[data-gun-preview]'); if(!canvas)return;
    const R=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'}); R.setPixelRatio(Math.min(devicePixelRatio||1,1)); R.setSize(canvas.clientWidth,canvas.clientHeight,false); R.outputColorSpace=THREE.SRGBColorSpace; this._gunPreview=R;
    const scene=new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xc5d9e8,0x29241b,2)); const key=new THREE.DirectionalLight(0xffdfac,3.2);key.position.set(2,4,3);scene.add(key);const fill=new THREE.DirectionalLight(0x7da9c5,1.2);fill.position.set(-3,1,-2);scene.add(fill);this._gunPreviewScene=scene;
    const camera=new THREE.PerspectiveCamera(32,canvas.clientWidth/canvas.clientHeight,.01,100);camera.position.set(0,.15,3.4);this._gunPreviewCamera=camera;this._showGunPreview(id);
    let lastRender=0; const frame=(now)=>{if(!this._gunPreview)return;this._gunPreviewFrame=requestAnimationFrame(frame);if(now-lastRender<1000/30)return;lastRender=now;if(this._gunPreviewModel)this._gunPreviewModel.rotation.y+=.012;R.render(scene,camera);};frame(0);
  }
  _showGunPreview(id) {
    if(!this._gunPreviewScene)return;this._previewRequested=id;const def=WEAPONS[id],src=this.game.gunModels.src[def?.model];if(!src){this.game.gunModels.ensure([def?.model].filter(Boolean)).then(()=>{if(this._previewRequested===id&&this.game.gunModels.src[def?.model])this._showGunPreview(id);});return;}
    if(this._gunPreviewModel)this._gunPreviewScene.remove(this._gunPreviewModel);
    const model=src.clone(true);const skin=this.progression.equippedSkinFor(id);if(skin)applyWeaponSkin(model,skin);const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());model.position.sub(center);model.scale.multiplyScalar(1.8/Math.max(size.x,size.y,size.z));model.rotation.x=.18;model.rotation.z=-.12;this._gunPreviewScene.add(model);this._gunPreviewModel=model;
  }

  // Re-render the current page in place without replaying the entrance animation (keeps scroll).
  _rerender() {
    const st = this.main.scrollTop;
    this.main.innerHTML = (this.page === 'gunsmith' ? this.gunsmithHtml : this.homeHtml).call(this);
    this.main.scrollTop = st;
    this.bindPage();
  }

  // ---------------------------------------------------------------- end of match
  showEnd(result) {
    const g = this.game, p = g.player, ms = g.matchStats, c = this.s.career;
    g.hud.scoreboard(false);
    g.hud.show(false);
    const before = levelInfo(c.xp);
    const winBonus = result === 'VICTORY' ? 500 : result === 'DRAW' ? 250 : 100;
    const xpGain = Math.round(p.stats.score + winBonus);
    c.xp += xpGain; c.matches++; if (result === 'VICTORY') c.wins++;
    c.kills += p.stats.kills; c.deaths += p.stats.deaths;
    saveSettings(this.s);
    if (this.authUser?.uid) {
      savePlayerProgress(this.authUser.uid, { ...c, level: levelInfo(c.xp).lvl }).catch((error) => console.warn('Could not save player progress:', error));
      this.persistSettingsToCloud();
    }
    const after = levelInfo(c.xp);
    const sorted = [...g.actors].sort((a, b) => b.stats.score - a.stats.score);
    const place = sorted.indexOf(p) + 1;
    const acc = ms.shots ? Math.round((ms.hits / ms.shots) * 100) : 0;
    const kd = (p.stats.kills / Math.max(1, p.stats.deaths)).toFixed(2);
    const medals = Object.entries(ms.medals).sort((a, b) => (MEDALS[b[0]]?.tier ?? 0) - (MEDALS[a[0]]?.tier ?? 0));
    const resCls = result === 'VICTORY' ? 'win' : result === 'DRAW' ? 'draw' : 'loss';
    const stat = (lbl, val, i) => `<div class="st" style="--i:${i}"><b>${val}</b><span>${lbl}</span></div>`;
    const teamRows = (list) => list.map((a, i) => `<tr class="${a === p ? 'me' : ''}"><td class="rk">${i + 1}</td><td>${esc(a.name)}</td><td class="n">${a.stats.score}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.assists}</td></tr>`).join('');
    const thead = '<tr><th></th><th>OPERATOR</th><th class="n">SCORE</th><th class="n">K</th><th class="n">D</th><th class="n">A</th></tr>';
    const boards = g.mode.teams
      ? `<div class="eboards"><div class="ta"><h4><span>FRIENDLY</span><b>${g.mode.score[p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team === p.team))}</table></div><div class="tb"><h4><span>ENEMY</span><b>${g.mode.score[1 - p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team !== p.team))}</table></div></div>`
      : `<div class="eboards one"><div><table>${thead}${teamRows(sorted)}</table></div></div>`;
    this.main.innerHTML = `<div class="endscreen ${resCls}">
      <div class="result"><div class="rtxt">${result}</div><div class="rsub">${esc(g.mode.name)} · ${g.mode.teams ? `${g.mode.score[p.team]} — ${g.mode.score[1 - p.team]}` : `PLACED #${place} OF ${sorted.length}`}</div></div>
      <div class="card"><h3>Your match</h3><div class="estats">
        ${stat('SCORE', p.stats.score, 0)}${stat('KILLS', p.stats.kills, 1)}${stat('DEATHS', p.stats.deaths, 2)}${stat('K/D', kd, 3)}
        ${stat('ACCURACY', acc + '%', 4)}${stat('HEADSHOTS', ms.headshots, 5)}${stat('BEST STREAK', ms.bestStreak, 6)}${stat('ASSISTS', p.stats.assists, 7)}
      </div><div class="match-ruby-earned">◆ +${(g.matchRuby || 0).toLocaleString()} RUBY · OFFLINE ELIMINATIONS</div>
      ${medals.length ? `<div class="emedals">${medals.map(([k, n], i) => `<div class="em" style="--i:${i}">${medalSvg(k, 52)}<span>${MEDALS[k].title}</span>${n > 1 ? `<b>×${n}</b>` : ''}</div>`).join('')}</div>` : '<div class="emedals none">No medals this time — chain kills, land headshots and break streaks to earn them.</div>'}
      <div class="exp"><div class="xl"><b class="lv">${before.lvl}</b><span>LVL</span></div><div class="xb"><div class="xpbar big"><i class="prev" style="transform:scaleX(${before.frac.toFixed(3)})"></i><i class="gain"></i></div>
        <div class="xptxt"><span>+${xpGain.toLocaleString()} XP</span><span class="dim">MATCH ${p.stats.score} · ${result === 'VICTORY' ? 'WIN' : result === 'DRAW' ? 'DRAW' : 'COMPLETION'} +${winBonus}</span></div></div></div>
      </div>
      <div class="card"><h3>Scoreboard</h3>${boards}</div>
    </div>`;
    this.page = 'end';
    this.main.dataset.page = 'end';
    this.el.classList.add('on');
    this.el.classList.remove('paused');
    this.el.querySelector('[data-act=resume]').style.display = 'none';
    this.el.querySelector('[data-act=leave]').style.display = 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = ''));
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.remove('sel'));
    this.el.querySelector('#menuSub').textContent = 'MATCH COMPLETE · PLAY AGAIN';
    this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter');
    this.main.classList.remove('swap'); void this.main.offsetWidth; this.main.classList.add('swap');
    this.renderProfile();
    // Animate XP bar: fill from previous to new (wrapping on level up).
    const gain = this.main.querySelector('.xpbar .gain'), lvEl = this.main.querySelector('.exp .lv');
    const startF = before.frac, levels = after.lvl - before.lvl;
    gain.style.left = `${startF * 100}%`;
    setTimeout(() => {
      if (levels === 0) { gain.style.width = `${(after.frac - startF) * 100}%`; return; }
      gain.style.width = `${(1 - startF) * 100}%`;
      setTimeout(() => {
        lvEl.textContent = after.lvl; lvEl.parentElement.classList.add('up');
        this.game.audio.ui('streak');
        gain.style.transition = 'none'; gain.style.left = '0'; gain.style.width = '0';
        this.main.querySelector('.xpbar .prev').style.transform = 'scaleX(0)';
        void gain.offsetWidth; gain.style.transition = '';
        gain.style.width = `${after.frac * 100}%`;
      }, 1000);
    }, 900);
  }
}
