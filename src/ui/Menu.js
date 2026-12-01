import * as THREE from 'three';
import { WEAPONS, ATTACHMENTS, SLOTS, PRIMARY_LIST, SECONDARY_LIST, computeStats } from '../game/weapons/WeaponDefs.js';
import { GunModels } from '../game/weapons/GunModels.js';
import { DIFFICULTY } from '../game/bots/Bot.js';
import { MEDALS, medalSvg } from './HUD.js';
import { runBenchmark } from '../render/Benchmark.js';
import { auth, AVATARS, checkNicknameAvailable, createPlayerProfile, createPlayerProfileSafe, endSession, firebaseConfigured, firebaseCredentialError, loadPlayerProfile, prepareAuth, saveLoginTime, savePlayerProgress, savePlayerSettings, startProviderSignIn, watchAuth } from '../auth/firebase.js';
import { applyWeaponSkin, EVENT_OUTFITS, EVENT_SKINS, Progression, SPIN_COST } from '../game/Progression.js';
import { EconomyService, FriendsService, PresenceService, RoomService, SquadService } from '../services/firebaseServices.js';
<<<<<<< HEAD
import { HudLayoutService } from '../services/hudLayoutService.js';
import { LOBBY_CONFIG, isBattleRoyaleMap } from '../config/lobby.js';
import { ICONS } from './Icons.js';
=======
import { LOBBY_CONFIG, isBattleRoyaleMap } from '../config/lobby.js';
>>>>>>> 401b1dd (Update Atomic Frontline)

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function formatCurrency(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || isNaN(n)) return '0';
  return Math.floor(Math.max(0, n)).toLocaleString('en-US');
}

export const DEFAULT_SETTINGS = {
  sensitivity: 1.6, adsSensMult: 1.0, invertY: false, fov: 100, viewmodelFov: 52, quality: 2, renderScale: 1,
  volume: 0.8, fpsCounter: true, dynamicRes: true, crosshairColor: '#ffffff', holdCrouch: false, toggleAds: false, reduceMotion: false,
  botDifficulty: 'regular', botCount: 4, botCountAuto: true, godMode: false,
<<<<<<< HEAD
  cursorMode: 'hold', cursorKey: 'AltLeft', cursorSensitivity: 1, cursorSize: 1,
  fxQuality: 2, fxIntensity: 1, fxTracers: true, fxMuzzle: true, fxCasings: true, fxShake: true,
  fxTeamColors: false, fxNearMiss: true,
  qualityAuto: true,
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
  upscaling: 'off', upscalingAuto: true, sharpness: 0.8, adaptiveQuality: true, adaptiveLevel: 0,
  loadout: { primary: 'm4', secondary: 'p226', attachments: {} },
  career: { xp: 0, matches: 0, wins: 0, kills: 0, deaths: 0, score: 0, gold: 25000 },
};

<<<<<<< HEAD
=======
/** Keys that can be bound to the in-match cursor summon. */
>>>>>>> 401b1dd (Update Atomic Frontline)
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
        career: { score: 0, gold: 25000, ...DEFAULT_SETTINGS.career, ...(s.career || {}) },
      };
      delete merged.perspective;
      if (s.botCountAuto === undefined) merged.botCountAuto = true;
      if (!WEAPONS[merged.loadout.primary]) merged.loadout.primary = 'm4';
      if (!WEAPONS[merged.loadout.secondary]) merged.loadout.secondary = 'p226';
<<<<<<< HEAD
=======
      // Cursor settings are validated so a corrupted localStorage entry can never break the input manager.
>>>>>>> 401b1dd (Update Atomic Frontline)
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

export function levelInfo(xp) {
  let lvl = 1, need = 1200, acc = 0;
  while (xp >= acc + need && lvl < 99) { acc += need; lvl++; need = Math.round(need * 1.12); }
  return { lvl, into: xp - acc, need, frac: (xp - acc) / need };
}
const RANKS = ['RECRUIT', 'PRIVATE', 'SPECIALIST', 'CORPORAL', 'SERGEANT', 'STAFF SGT', 'LIEUTENANT', 'CAPTAIN', 'MAJOR', 'COLONEL', 'COMMANDER'];
const rankName = (lvl) => RANKS[Math.min(RANKS.length - 1, Math.floor((lvl - 1) / 3))];

<<<<<<< HEAD
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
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
    this.activeDrawer = null; // 'squad' | 'friends' | 'mode' | null
    this.eventsTab = 'draw';
    this.armoryTab = 'primary'; // 'primary' | 'secondary'

    this.el = h(`<div class="menu" id="menu">
      <div class="bgfx"></div>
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
      const b = e.target.closest('.btn, .wbtn, .att, .armory-weapon-card, .ff-widget, .ff-nav-tab, .armory-back-btn, .ff-start-btn');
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
      let profile = await loadPlayerProfile(user.uid);
      if (!profile) {
        try {
          const cached = localStorage.getItem('atomicfrontline.profile.' + user.uid);
          if (cached) profile = JSON.parse(cached);
        } catch {}
      }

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

        createPlayerProfileSafe(user, profile).catch((e) => {
          console.warn('Background profile save skipped:', e?.message || e);
        });
      }

      try {
        localStorage.setItem('atomicfrontline.profile.' + user.uid, JSON.stringify(profile));
        localStorage.setItem('atomicfrontline.callsign', profile.nickname || profile.name);
      } catch {}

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
        createdAt: new Date().toISOString(),
        settings: { ...this.s },
      };
      await this._activateProfile(fallbackProfile, user);
    } finally {
      this._loadingUid = null;
    }
  }

  activateGuest(callsign = null) {
    const chosen = (callsign || localStorage.getItem('atomicfrontline.callsign') || 'GUEST_' + Math.floor(1000 + Math.random() * 9000)).trim().slice(0, 16);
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
    this.game.lobby?.setOutfit(this.progression.data.equippedOutfit);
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
      this.progression.data.ownedOutfits = Array.isArray(cloudProfile.ownedOutfits) ? cloudProfile.ownedOutfits : [];
      this.progression.data.equippedOutfit = this.progression.data.ownedOutfits.includes(cloudProfile.equippedOutfit) ? cloudProfile.equippedOutfit : null;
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
    this.game.lobby?.setOutfit(this.progression.data.equippedOutfit);
    this.game.multiplayer?.setIdentity(this.authToken, normalized, 'firebase');
    this._startCloudSocial(user);
    if (user?.uid) {
      this.game.hudLayout?.attachCloud?.(HudLayoutService, user.uid);
      this.game.hudLayout?.loadCloud?.(user.uid).then((loaded) => {
        if (loaded) this.game.hudLayoutApplier?.apply(this.game.hudLayout.layout);
      });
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
            try { const stop = PresenceService.listenStatus(f.uid, (status) => { this.presenceByUid[f.uid] = status || { state: 'offline' }; if (this.page === 'social' || this.page === 'home') this.renderPage(); }, (e) => console.info('Friend presence unavailable:', e?.message || e)); this._friendPresenceUnsubs.set(f.uid, stop); }
            catch (e) { console.info('Friend presence setup:', e?.message || e); }
          }
          if (this.page === 'social' || this.page === 'home') this.renderPage();
        },
        (requests) => { this.friendRequests = requests; if (this.page === 'social') this.renderPage(); },
        (invites) => { this.squadInvites = invites; if (invites[0]) this._showSquadInvite(invites[0]); if (this.page === 'social') this.renderPage(); },
        (error) => console.info('Social listeners unavailable:', error?.message || error)
      );
    } catch (error) { console.info('Social listen init:', error?.message || error); }
  }

  _showSquadInvite(invite) {
    if (this._activeInviteId === invite.id) return;
    this._activeInviteId = invite.id;
    const accept = confirm(`Squad invite received from ${invite.fromName || 'OPERATOR'}. Join squad now?`);
    if (!accept) return;
    SquadService.respondInvite(invite.id, 'accept')
      .then(() => { this._watchSquad(invite.squadId); this.page = 'home'; this.renderPage(); })
      .catch((error) => { this.socialNotice = error.message || 'COULD NOT RESPOND TO INVITE'; });
  }

  _watchSquad(id) {
    this._squadUnsubscribe?.();
    this._squadUnsubscribe = SquadService.listenSquad(
      id,
      (squad) => {
        this.squadState = squad;
        this.game.lobby?.setSquadState?.(squad);
        if (squad?.maxSize) this.game.lobby?.setSquadSize?.(squad.maxSize);
        this.renderPage();
      },
      (error) => { this.socialNotice = error.message || 'SQUAD CONNECTION UNAVAILABLE'; }
    );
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
    this.renderPage();
    this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter');
  }

  close() {
    this.el.classList.remove('on');
    this._stopGunPreview();
    this.game.lobby?.show(false);
    if (this.game.level?.group) {
      this.game.level.group.visible = true;
    }
  }
  get isOpen() { return this.el.classList.contains('on'); }

  action(act) {
    const g = this.game;
    if (act === 'quickmatch' || act === 'start') {
<<<<<<< HEAD
      const mode = isBattleRoyaleMap(g.selectedMap)
        ? `br-${g.lobby?.squadSize === 2 ? 'duo' : g.lobby?.squadSize === 4 ? 'squad' : 'solo'}`
        : g.selectedMap === 'dockyard' ? 'strike-squad' : 'tdm';
=======
      const mode = isBattleRoyaleMap(g.selectedMap) ? 'ffa' : 'tdm';
>>>>>>> 401b1dd (Update Atomic Frontline)
      this.close();
      g.startMatch(mode, g.selectedMap);
      if (!g.input.touchActive) g.input.lock();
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
<<<<<<< HEAD
=======
      // The editor always runs with the normal OS cursor, so pointer lock is released while it is open.
>>>>>>> 401b1dd (Update Atomic Frontline)
      g.input.dismissCursor();
      g.input.unlock();
      this.close();
      g.paused = true;
      this.game.hudEditor?.show();
    } else if (act === 'login') {
      this.page = 'login'; this.renderPage();
    } else if (act === 'events-draw') {
      this.page = 'events'; this.eventsFocus = 'draw'; this.renderPage();
    } else if (act === 'leave') {
      g.started = false; g.hud.show(false); g.match.state = 'idle';
      this.open(false, 'home');
    } else if (act === 'gunsmith' && g.started) { return;
    } else if (['settings', 'controls', 'gunsmith', 'credits', 'home', 'social', 'events'].includes(act)) {
      this.page = this.page === act && act !== 'home' ? 'home' : act;
      this.renderPage();
    }
  }

  renderPage() {
    const m = this.main;
    const isHomeLobby = this.page === 'home' && !this.paused;
    this.el.classList.toggle('is-home-lobby', isHomeLobby);
    this.el.classList.toggle('is-armory-screen', this.page === 'gunsmith');
    this.el.classList.toggle('is-auth-screen', this.page === 'login' || this.page === 'create-profile');

    // CRITICAL: Ensure 3D lobby depot scene is ONLY visible during the home lobby, hiding map props
    this.game.lobby?.show(isHomeLobby);
    if (this.game.level?.group) {
      this.game.level.group.visible = !isHomeLobby;
    }

    if (this.page !== 'gunsmith') this._stopGunPreview();

    if (this.paused) {
      m.innerHTML = this.pauseHtml();
    } else {
      const pages = {
        home: this.homeHtml,
        gunsmith: this.gunsmithHtml,
        settings: this.settingsHtml,
        controls: this.controlsHtml,
        credits: this.creditsHtml,
        social: this.socialHtml,
        events: this.eventsHtml,
        login: this.loginHtml,
        'create-profile': this.createProfileHtml,
      };
      const fn = pages[this.page] || this.homeHtml;
      m.innerHTML = fn.call(this);
    }
    this.bindPage();
    if (this.page === 'events' && this.eventsFocus === 'draw') {
      this.eventsFocus = null;
      requestAnimationFrame(() => this.main.querySelector('#event-draw')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
  }

  pauseHtml() {
    const mapName = LOBBY_CONFIG.maps.find((m) => m.id === this.game.selectedMap)?.name || 'WARZONE';
    return `<div class="pause-screen">
      <div class="pause-card">
        <div class="pause-header">
          <span class="pause-badge">TACTICAL SIMULATION</span>
          <h2>MISSION PAUSED</h2>
          <p>${esc(this.game.mode?.name || 'COMBAT OPERATION')} · ${esc(mapName)}</p>
        </div>
        <div class="pause-actions">
          <button type="button" class="pause-btn primary" data-act="resume">
            ${ICONS.play} <span>RESUME COMBAT</span>
          </button>
          <button type="button" class="pause-btn" data-act="settings">
            ${ICONS.settings} <span>SETTINGS</span>
          </button>
          <button type="button" class="pause-btn" data-act="controls">
            ${ICONS.crosshair} <span>CONTROLS & KEYS</span>
          </button>
          <button type="button" class="pause-btn" data-act="hud-editor">
            ${ICONS.layout || ICONS.crosshair} <span>CUSTOMIZE HUD</span>
          </button>
          <button type="button" class="pause-btn danger" data-act="leave">
            ${ICONS.close} <span>ABORT & RETURN TO LOBBY</span>
          </button>
        </div>
      </div>
    </div>`;
  }

  loginHtml() {
    const avatars = AVATARS.map((a) => `<label class="avatar-opt"><input type="radio" name="avatar" value="${a.id}" ${this.selectedAvatar === a.id ? 'checked' : ''}><span>${a.symbol}</span><small>${a.name}</small></label>`).join('');
    const err = this.authMessage ? `<div class="auth-stage-message" data-auth-message role="status" aria-live="polite">${esc(this.authMessage)}</div>` : '';
    return `<section class="auth-stage" aria-label="Operator Authentication">
      <div class="auth-stage-brand">
        <div class="brand-insignia">AF</div>
        <div><strong>ATOMIC FRONTLINE</strong><small>TACTICAL COMBAT NETWORK</small></div>
      </div>
      <div class="auth-entry-card">
        <div class="auth-entry-heading"><span>OPERATOR LOGIN</span><i></i></div>
        <p>Sign in to sync your rank, weapon skins, and friend squad. Guest play is available immediately.</p>
        ${err}
        <div class="auth-providers">
          <button type="button" class="auth-btn google" data-provider="google">
            <svg class="ui-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12.24 10.285V13.4h6.887C18.2 16.14 15.645 18 12.24 18c-3.315 0-6-2.685-6-6s2.685-6 6-6c1.47 0 2.805.525 3.84 1.385l2.385-2.385C16.995 3.55 14.775 2.8 12.24 2.8 7.17 2.8 3.04 6.93 3.04 12s4.13 9.2 9.2 9.2c5.3 0 8.81-3.725 8.81-8.97 0-.6-.055-1.18-.16-1.745H12.24z"/></svg>
            <span>CONTINUE WITH GOOGLE</span>
          </button>
          <button type="button" class="auth-btn facebook" data-provider="facebook">
            <svg class="ui-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
            <span>CONTINUE WITH FACEBOOK</span>
          </button>
        </div>
        <div class="auth-divider"><span>OR DEPLOY AS GUEST</span></div>
        <div class="guest-entry-box">
          <input type="text" id="guestCallsignInput" class="guest-callsign-input" placeholder="ENTER YOUR CALLSIGN" maxlength="16" value="${esc(localStorage.getItem('atomicfrontline.callsign') || 'GUEST_OPERATOR')}">
          <button type="button" class="auth-btn guest" data-guest-login>
            ${ICONS.play} <span>DEPLOY AS GUEST</span>
          </button>
        </div>
      </div>
    </section>`;
  }

  createProfileHtml() {
    const avatars = AVATARS.map((a) => `<label class="avatar-opt"><input type="radio" name="avatar" value="${a.id}" ${this.selectedAvatar === a.id ? 'checked' : ''}><span>${a.symbol}</span><small>${a.name}</small></label>`).join('');
    const shortId = this.authUser?.uid ? ('AF-' + this.authUser.uid.slice(0, 8).toUpperCase()) : 'AF-NEW';
    return `<section class="auth-stage" aria-label="Create Operator Profile">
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

  onPartyUpdated(party) {
    this.currentParty = party;
    if (this.page === 'home') {
      this.renderPage();
    }
  }

  setPartyError(msg) {
    this.showRubyToast(0, `SQUAD: ${msg}`);
    if (this.page === 'home') {
      this.renderPage();
    }
  }

  onPartyKicked(msg) {
    this.showRubyToast(0, msg || 'Removed from squad.');
    if (this.page === 'home') {
      this.renderPage();
    }
  }

  toast(text) {
    this.showRubyToast(0, text);
  }

  homeHtml() {
    const g = this.game;
    const curMap = g.selectedMap || 'ashfall';
    const friends = this.cloudFriends || [];
    const online = new Set(friends.filter((friend) => this.presenceByUid?.[friend.uid]?.state === 'online').map((friend) => friend.uid));
    const career = this.s.career;
    const playerName = g.lobby?.operatorName || 'GUEST OPERATOR';
    const playerAvatar = AVATARS.find((avatar) => avatar.id === this.operatorProfile?.avatar)?.symbol || 'AF';
    const lvlInfo = levelInfo(career.xp);
    const lvl = lvlInfo.lvl;
    const rubyAmount = formatCurrency(this.progression?.data?.ruby ?? 0);
    const goldAmount = formatCurrency(this.progression?.data?.gold ?? (career.score * 10 + 25000));

    // Multiplayer Party State
    const party = g.multiplayer?.currentParty || {
      id: 'SOLO',
      code: 'AF-7492',
      hostId: 'LOCAL_HOST',
      mode: curMap === 'dockyard' ? 'tdm' : 'br',
      mapKey: curMap,
      members: [{
        id: this.authUser?.uid || 'guest',
        name: this.operatorProfile?.name || playerName,
        level: lvl,
        ready: true,
        isHost: true,
        weapon: this.s.loadout?.primary || 'm4'
      }],
      maxSize: 4
    };

    const isHost = party.hostId === g.multiplayer?.id || party.hostId === 'LOCAL_HOST' || !g.multiplayer?.id;
    const myMember = (party.members || []).find((m) => m.id === g.multiplayer?.id || m.name?.toLowerCase() === playerName.toLowerCase());
    const isReady = myMember ? myMember.ready : true;
    const allReady = (party.members || []).every((m) => m.ready);
    const partyMembers = party.members || [];
    const partyCapacity = party.maxSize || 4;
    const squadCapacity = partyCapacity;
    const partyMode = party.mode || (curMap === 'dockyard' ? 'tdm' : 'br');

    // Equipped weapon details
    const equippedGunId = this.s.loadout?.primary || 'm4';
    const equippedGunDef = WEAPONS[equippedGunId] || { name: 'M4A1', cls: 'Assault Rifle' };
    const equippedGunName = equippedGunId === 'm4' ? 'M4A1' : equippedGunDef.name;
    const equippedGunCls = (equippedGunDef.cls || 'TACTICAL').toUpperCase();

    return `<section class="ff-lobby" aria-label="Atomic Frontline Battle Royale Lobby">
      <!-- TOP COMMAND BAR -->
      <header class="ff-topbar">
        <div class="ff-profile-card" data-act="social" role="button" tabindex="0" title="Operator Profile & Stats">
          <div class="ff-avatar-frame">
            <span class="ff-avatar-glyph">${playerAvatar}</span>
          </div>
          <div class="ff-profile-meta">
            <div class="ff-profile-topline">
              <strong class="ff-callsign">${esc(this.operatorProfile?.name || playerName)}</strong>
              <div class="ff-rank-emblem" title="Heroic Rank">${ICONS.rankWings}</div>
            </div>
            <div class="ff-profile-subline">
              <span class="ff-lvl-tag">LEVEL ${lvl}</span>
              <div class="ff-lvl-bar-track"><i style="width: ${Math.round(lvlInfo.frac * 100)}%"></i></div>
            </div>
          </div>
        </div>

        <div class="ff-currencies">
          <div class="ff-curr-item ff-gold" title="Combat Gold">
            <span class="ff-curr-badge">AF</span>
            <strong class="ff-curr-num">${goldAmount}</strong>
          </div>
          <div class="ff-curr-item ff-diamond" data-act="events" role="button" tabindex="0" title="Ruby Diamonds · Click for Armory Spin">
            <span class="ff-curr-ico">${ICONS.diamond}</span>
            <strong class="ff-curr-num">${rubyAmount}</strong>
            <span class="ff-curr-add">${ICONS.plus}</span>
          </div>
        </div>

        <div class="ff-top-actions">
          <button type="button" class="ff-icon-btn" data-act="settings" title="Settings" aria-label="Settings">
            ${ICONS.settings}
          </button>
          <button type="button" class="ff-icon-btn" data-toggle-drawer="squad" title="Squad Party" aria-label="Squad">
            ${ICONS.friends}
            ${partyMembers.length > 0 ? `<span class="ff-badge-dot">${partyMembers.length}</span>` : ''}
          </button>
          <button type="button" class="ff-icon-btn" data-act="social" title="Notices & Mail" aria-label="Mail">
            ${ICONS.mail}
          </button>
        </div>
      </header>

      <!-- 3D CENTER VIEWPORT DRAG-TO-ROTATE TRIGGER -->
      <div class="ff-center-viewport" data-lobby-drag title="Click and drag to rotate character 360°">
        <div class="ff-viewport-hint">${ICONS.rotate} <span>DRAG TO ROTATE OPERATOR</span></div>
      </div>

      ${this._nightglassArrivalHtml()}

      <!-- LEFT NAVIGATION TILES (5-Button Stack Matching Reference) -->
      <nav class="ff-left-nav-stack" aria-label="Lobby Navigation">
        <button type="button" class="ff-nav-tile" data-act="events" title="Requisition Shop">
          <span class="ff-tile-ico">${ICONS.cart}</span>
          <span class="ff-tile-label">SHOP</span>
        </button>
        <button type="button" class="ff-nav-tile" data-act="gunsmith" title="Weapon Customization & Armory">
          <span class="ff-tile-ico">${ICONS.armory}</span>
          <span class="ff-tile-label">ARMORY</span>
        </button>
        <button type="button" class="ff-nav-tile" data-act="events" title="Active Operations & Events">
          <span class="ff-tile-ico">${ICONS.calendar}</span>
          <span class="ff-tile-label">EVENTS</span>
        </button>
        <button type="button" class="ff-nav-tile" data-act="social" title="Ranked Tiers & Leaderboards">
          <span class="ff-tile-ico">${ICONS.trophy}</span>
          <span class="ff-tile-label">RANKED</span>
        </button>
        <button type="button" class="ff-nav-tile" data-act="events-draw" title="Open the Nightglass field draw">
          <span class="ff-tile-ico">${ICONS.gift}</span>
          <span class="ff-tile-label">FIELD DRAW</span>
        </button>
      </nav>

      <!-- RIGHT SIDEBAR: SQUAD SLOTS (4 Slots) & EQUIPPED WEAPON CARD -->
      <aside class="ff-right-squad-panel" aria-label="Squad Slots and Loadout">
        <div class="ff-squad-header">
          <span>SQUAD</span>
        </div>
        <div class="ff-squad-slots-stack">
          ${Array.from({ length: partyCapacity }, (_, i) => {
            const member = partyMembers[i];
            if (member) {
              return `<div class="ff-squad-slot-card filled">
                <div class="ff-slot-avatar">${playerAvatar}</div>
                <div class="ff-slot-info">
                  <div class="ff-slot-name-row">
                    <strong class="ff-slot-name">${esc(member.name || 'OPERATOR')}</strong>
                    ${isHost && !member.isHost ? `<button type="button" class="ff-slot-kick-btn" data-party-kick="${member.id}" title="Kick Member">${ICONS.close}</button>` : ''}
                  </div>
                  <div class="ff-slot-badge-row">
                    <span class="ff-slot-lvl">LV.${member.level || 50}</span>
                    <span class="ff-slot-ready-chip ${member.ready ? 'ready' : ''}">${member.isHost ? '★ HOST' : (member.ready ? 'READY' : 'PREP')}</span>
                  </div>
                </div>
              </div>`;
            }
            return `<div class="ff-squad-slot-card empty" data-toggle-drawer="squad" role="button" tabindex="0" title="Click to Invite Squadmate">
              <span class="ff-slot-add-ico">${ICONS.plus}</span>
            </div>`;
          }).join('')}
        </div>

        <!-- Equipped Weapon Card -->
        <div class="ff-equipped-weapon-card" data-act="gunsmith" role="button" tabindex="0" title="Equipped Primary Weapon · Click for Armory">
          <div class="ff-weap-card-info">
            <strong class="ff-weap-card-name">${esc(equippedGunName)}</strong>
            <span class="ff-weap-card-tag">${esc(equippedGunCls)}</span>
          </div>
          <div class="ff-weap-card-preview">
            ${ICONS.weapon}
          </div>
        </div>
      </aside>

<<<<<<< HEAD
      <!-- BOTTOM ACTION DOCK -->
      <footer class="ff-bottom-action-dock">
        <div class="ff-dock-comms">
          <button type="button" class="ff-dock-round-btn" data-toggle-drawer="squad" title="Squad Comms & Chat">
            ${ICONS.chat}
          </button>
          <button type="button" class="ff-dock-round-btn" data-toggle-drawer="squad" title="Squad Party & Invitation Code">
            ${ICONS.flag}
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
          </button>
        </div>

        <div class="ff-dock-right-action">
          <button type="button" class="ff-map-open-btn" data-toggle-modal="mode">${ICONS.map} <span>MODE &amp; MAP</span></button>
          <div class="ff-dock-mode-pills">
            <button type="button" class="ff-dock-mode-pill ${partyMode === 'br' ? 'active' : ''}" data-party-mode="br">BATTLE ROYALE</button>
            <button type="button" class="ff-dock-mode-pill ${partyMode === 'tdm' ? 'active' : ''}" data-party-mode="tdm">STRIKE SQUAD</button>
          </div>
          <button type="button" class="ff-start-btn-radiant ${allReady ? 'ready' : ''}" data-party-start-btn>
            <span class="ff-start-sheen"></span>
            <span class="ff-start-diamond-accent"></span>
            <strong class="ff-start-label">${isHost ? 'START' : (isReady ? 'READY' : 'NOT READY')}</strong>
          </button>
        </div>
      </footer>

      <!-- SIDE DRAWER: SQUAD MULTIPLAYER PARTY -->
      <div class="ff-drawer-backdrop ${this.activeDrawer === 'squad' ? 'open' : ''}" data-close-drawer></div>
      <aside class="ff-drawer ${this.activeDrawer === 'squad' ? 'open' : ''}" id="drawerSquad">
        <div class="ff-drawer-header">
          <h3>${ICONS.friends} MULTIPLAYER SQUAD</h3>
          <button type="button" class="ff-drawer-close" data-close-drawer>${ICONS.close}</button>
        </div>
        <div class="ff-drawer-body">
          <!-- INVITATION CODE CARD -->
          <div class="ff-party-code-card">
            <span class="ff-party-code-title">SQUAD INVITATION CODE</span>
            <div class="ff-party-code-display">${esc(party.code || 'AF-7492')}</div>
            <button type="button" class="ff-party-copy-btn" id="btnCopyPartyCode">
              ${ICONS.invite} <span>COPY CODE TO SHARE</span>
            </button>
          </div>

          <!-- JOIN VIA CODE -->
          <div class="ff-party-join-card">
            <label for="inputPartyCode">JOIN SQUAD BY CODE</label>
            <div class="ff-party-join-row">
              <input type="text" id="inputPartyCode" placeholder="ENTER CODE (e.g. AF-7492)" maxlength="12" autocomplete="off" spellcheck="false">
              <button type="button" id="btnJoinPartyCode" class="ff-party-join-btn">JOIN</button>
            </div>
          </div>

          <!-- ROSTER STATUS -->
          <div class="ff-party-roster-section">
            <div class="ff-party-roster-head">
              <span>SQUAD OPERATORS</span>
              <small>${partyMembers.length}/${partyCapacity} CONNECTED</small>
            </div>
            <div class="ff-party-roster-list">
              ${partyMembers.map((member, index) => {
                return `<div class="ff-party-member-row ${member.ready ? 'ready' : ''}">
                  <span class="ff-member-num">0${index + 1}</span>
                  <div class="ff-member-info">
                    <strong>${esc(member.name || 'OPERATOR')}</strong>
                    <small>LV.${member.level || 50} · ${member.isHost ? '★ SQUAD LEADER' : (member.ready ? 'READY FOR COMBAT' : 'PREPARING LOADOUT')}</small>
                  </div>
                  <div class="ff-member-actions">
                    ${isHost && !member.isHost ? `<button type="button" class="ff-kick-chip" data-party-kick="${member.id}" title="Kick from Squad">${ICONS.close}</button>` : ''}
                    <span class="ff-ready-pill ${member.ready ? 'ready' : ''}">${member.isHost ? 'HOST' : (member.ready ? 'READY' : 'PREP')}</span>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>

          <!-- ONLINE FRIENDS LIST -->
          <div class="ff-party-friends-section">
            <div class="ff-party-friends-head">
              <span>ONLINE FRIENDS</span>
              <small>${online.size} ONLINE</small>
            </div>
            <div class="ff-party-friends-list">
              ${friends.length ? friends.map((friend) => {
                const isOnline = online.has(friend.uid);
                return `<div class="ff-party-friend-row">
                  <div class="ff-friend-info">
                    <strong>${esc(friend.displayName || 'OPERATOR')}</strong>
                    <small class="${isOnline ? 'online' : 'offline'}">${isOnline ? '● ONLINE' : '○ OFFLINE'}</small>
                  </div>
                  <button type="button" class="ff-invite-friend-btn" data-invite-friend="${esc(friend.displayName || friend.uid)}">INVITE</button>
                </div>`;
              }).join('') : '<p class="ff-empty-notes">No friends in list yet. Share your Squad Code above to play together!</p>'}
            </div>
          </div>

          <!-- FOOTER ACTIONS -->
          <div class="ff-drawer-foot">
            ${!isHost ? `<button type="button" class="ff-drawer-btn" id="btnTogglePartyReady">${isReady ? 'CANCEL READY' : 'SET READY'}</button>` : ''}
            <button type="button" class="ff-drawer-btn danger" id="btnLeaveParty">LEAVE SQUAD</button>
          </div>
        </div>
      </aside>

      <!-- SIDE DRAWER: FRIENDS LIST -->
      <div class="ff-drawer-backdrop ${this.activeDrawer === 'friends' ? 'open' : ''}" data-close-drawer></div>
      <aside class="ff-drawer ${this.activeDrawer === 'friends' ? 'open' : ''}" id="drawerFriends">
        <div class="ff-drawer-header">
          <h3>${ICONS.friends} SQUAD FRIENDS</h3>
          <button type="button" class="ff-drawer-close" data-close-drawer>${ICONS.close}</button>
        </div>
        <div class="ff-drawer-body">
          <div class="ff-drawer-online-bar">
            <span>ONLINE OPERATORS: <b>${online.size}</b></span>
            <button type="button" class="ff-mini-add-btn" data-act="social">MANAGE</button>
          </div>
          <div class="ff-friends-scroll">
            ${friends.length ? friends.map((friend) => {
              const isOnline = online.has(friend.uid);
              return `<div class="ff-friend-entry">
                <span class="ff-friend-dot ${isOnline ? 'online' : ''}"></span>
                <div class="ff-friend-meta">
                  <strong>${esc(friend.displayName || 'OPERATOR')}</strong>
                  <small>${isOnline ? 'ONLINE · READY' : 'OFFLINE'}</small>
                </div>
                ${isOnline ? `<button type="button" class="ff-friend-invite-btn" data-cloud-invite="${esc(friend.uid)}">INVITE</button>` : ''}
              </div>`;
            }).join('') : '<p class="ff-empty-hint">No friends added yet. Open social menu to search players.</p>'}
          </div>
        </div>
      </aside>

      <!-- MODAL: MODE & MAP SELECTOR -->
      <div class="ff-modal-backdrop ${this.activeDrawer === 'mode' ? 'open' : ''}" data-close-modal>
        <div class="ff-mode-modal" onclick="event.stopPropagation()">
          <div class="ff-modal-header">
            <h3>SELECT GAME MODE</h3>
            <button type="button" class="ff-modal-close" data-close-modal>${ICONS.close}</button>
          </div>
          <div class="ff-modal-grid">
            <!-- Mode 1: Battle Royale -->
            <div class="ff-mode-card ${isBattleRoyaleMap(curMap) ? 'active' : ''}">
              <div class="ff-mode-card-header">
                <strong>BATTLE ROYALE</strong>
                <span class="ff-chip">PARACHUTE DROP</span>
              </div>
              <p>Deploy from the transport carrier, parachute into combat, scavenge tactical loot, and survive the collapsing zone.</p>
              <div class="ff-mode-size-pills">
                <button type="button" class="ff-size-pill ${squadCapacity === 1 ? 'sel' : ''}" data-set-capacity="1">SOLO (1)</button>
                <button type="button" class="ff-size-pill ${squadCapacity === 2 ? 'sel' : ''}" data-set-capacity="2">DUO (2)</button>
                <button type="button" class="ff-size-pill ${squadCapacity === 4 ? 'sel' : ''}" data-set-capacity="4">SQUAD (4)</button>
              </div>
              <div class="ff-map-pick-row">
                <button type="button" class="ff-map-select-btn ${curMap === 'ashfall' ? 'active' : ''}" data-choose-map="ashfall">
                  <span>ASHFALL CITY</span>
                  <small>URBAN RUINS · HIGH DENSITY</small>
                </button>
                <button type="button" class="ff-map-select-btn ${curMap === 'airdrop' ? 'active' : ''}" data-choose-map="airdrop">
                  <span>AIRDROP WARZONE</span>
                  <small>340M WARZONE · AIRFIELD</small>
                </button>
              </div>
            </div>

            <!-- Mode 2: Strike Squad -->
            <div class="ff-mode-card ${curMap === 'dockyard' ? 'active' : ''}">
              <div class="ff-mode-card-header">
                <strong>STRIKE SQUAD</strong>
                <span class="ff-chip">4 VS 4 ROUND COMBAT</span>
              </div>
              <p>Fast-paced 4v4 tactical elimination with buy phases, combat economy, and objective rounds in Dockyard Harbor.</p>
              <div class="ff-map-pick-row">
                <button type="button" class="ff-map-select-btn ${curMap === 'dockyard' ? 'active' : ''}" data-choose-map="dockyard">
                  <span>DOCKYARD HARBOR</span>
                  <small>CONTAINER TERMINAL (TDM)</small>
                </button>
              </div>
            </div>
          </div>
          <div class="ff-modal-foot">
            <button type="button" class="ff-private-match-btn" data-act="social">PRIVATE MATCH (CUSTOM ROOM)</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  _nightglassArrivalHtml() {
    let shouldShow = false;
    try {
      shouldShow = !sessionStorage.getItem('af.nightglass.arrival.seen');
      if (shouldShow) sessionStorage.setItem('af.nightglass.arrival.seen', '1');
    } catch { shouldShow = false; }
    if (!shouldShow) return '';
    return `<aside class="nightglass-arrival" role="status" aria-label="New Operation Nightglass event">
      <div class="arrival-mark">${ICONS.gift}</div>
      <div class="arrival-copy"><small>NEW FIELD EVENT · LIMITED REQUISITION</small><strong>OPERATION NIGHTGLASS</strong><span>Ironveil KR-47 · Nightglass Recon kit · daily free draw</span></div>
      <button type="button" class="arrival-open" data-act="events-draw">VIEW EVENT</button>
      <button type="button" class="arrival-dismiss" data-dismiss-nightglass aria-label="Dismiss event banner">${ICONS.close}</button>
    </aside>`;
  }

  gunsmithHtml() {
    const lo = this.s.loadout;
    const cur = this.gsWeapon || lo.primary;
    this.gsWeapon = cur;
    const def = WEAPONS[cur];
    const att = { ...(def.defaults || {}), ...(lo.attachments[cur] || {}) };
    const slotName = this.armoryTab;
    const listIds = slotName === 'primary' ? PRIMARY_LIST : SECONDARY_LIST;

    const listHtml = listIds.map((id) => {
      const w = WEAPONS[id];
      const eq = (slotName === 'primary' ? lo.primary : lo.secondary) === id;
      const isSel = id === cur;
      return `<div class="armory-weapon-card ${isSel ? 'sel' : ''}" data-gs-weapon="${id}" data-gs-slot="${slotName}">
        <div class="armory-weapon-meta">
          <strong>${esc(w.name)}</strong>
          <small>${esc(w.cls).toUpperCase()}</small>
        </div>
        ${eq ? '<span class="armory-eq-tag">EQUIPPED</span>' : ''}
      </div>`;
    }).join('');

    const slotsHtml = SLOTS.map((slot) => {
      const opts = def.attachments.filter((a) => ATTACHMENTS[a].slot === slot);
      if (!opts.length) return '';
      return `<div class="armory-slot-row">
        <span class="armory-slot-label">${slot}</span>
        <div class="armory-slot-options">
          <button type="button" class="armory-att-btn ${!att[slot] ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="">NONE</button>
          ${opts.map((a) => `<button type="button" class="armory-att-btn ${att[slot] === a ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="${a}">${esc(ATTACHMENTS[a].name)}</button>`).join('')}
        </div>
      </div>`;
    }).join('');

    const base = computeStats(cur, {});
    const st = computeStats(cur, att);
    const bar = (label, v, b, max, invert = false, fmt = (x) => x) => {
      const pct = Math.min(100, (v / max) * 100), bp = Math.min(100, (b / max) * 100);
      const better = invert ? v < b : v > b;
      const deltaClass = Math.abs(v - b) < 1e-6 ? '' : better ? 'up' : 'down';
      return `<div class="armory-stat-row">
        <span class="armory-stat-label">${label}</span>
        <div class="armory-stat-bar-track">
          <div class="armory-stat-bar-fill" style="width: ${Math.min(pct, bp)}%"></div>
          ${deltaClass ? `<div class="armory-stat-bar-delta ${deltaClass}" style="left: ${Math.min(pct, bp)}%; width: ${Math.abs(pct - bp)}%"></div>` : ''}
        </div>
        <span class="armory-stat-val ${deltaClass}">${fmt(v)}</span>
      </div>`;
    };

    const ttk = Math.ceil(100 / st.damage[0]) - 1;
    const isEquipped = (slotName === 'primary' ? lo.primary : lo.secondary) === cur;

    return `<section class="armory-screen" aria-label="Weapon Armory">
      <!-- HEADER -->
      <header class="armory-header">
        <button type="button" class="armory-back-btn" data-act="home">
          ${ICONS.back}
          <span>LOBBY</span>
        </button>
        <div class="armory-title">
          ARMORY & LOADOUT <small>// FIELD GUNSMITH</small>
        </div>
        <span class="armory-eq-tag">LOADOUT: ${esc(WEAPONS[lo.primary]?.name)} / ${esc(WEAPONS[lo.secondary]?.name)}</span>
      </header>

      <!-- 3-COLUMN BODY -->
      <div class="armory-body">
        <!-- COLUMN 1: WEAPON CATALOG -->
        <div class="armory-catalog">
          <div class="armory-cat-tabs">
            <button type="button" class="armory-cat-tab ${slotName === 'primary' ? 'active' : ''}" data-armory-tab="primary">PRIMARY</button>
            <button type="button" class="armory-cat-tab ${slotName === 'secondary' ? 'active' : ''}" data-armory-tab="secondary">SECONDARY</button>
          </div>
          <div class="armory-weapons-list">
            ${listHtml}
          </div>
          <button type="button" class="armory-equip-btn" data-armory-equip="${cur}" ${isEquipped ? 'disabled' : ''}>
            ${isEquipped ? 'EQUIPPED IN LOADOUT' : `EQUIP AS ${slotName.toUpperCase()}`}
          </button>
        </div>

        <!-- COLUMN 2: 3D PREVIEW & ATTACHMENT SLOTS -->
        <div class="armory-stage">
          <div class="armory-canvas-frame">
            <canvas data-gun-preview></canvas>
            <div class="armory-canvas-overlay">
              <h2>${esc(def.name)}</h2>
              <span>${esc(def.cls).toUpperCase()}</span>
            </div>
            <div class="armory-drag-tip">${ICONS.rotate} DRAG TO ROTATE 360°</div>
          </div>
          <div class="armory-slots-panel">
            ${slotsHtml}
          </div>
        </div>

        <!-- COLUMN 3: PERFORMANCE TELEMETRY -->
        <div class="armory-telemetry">
          <div class="armory-telemetry-head">PERFORMANCE TELEMETRY</div>
          <div class="armory-stats-scroll">
            ${bar('Damage', st.damage[0], base.damage[0], 130)}
            ${bar('Range', st.range[1], base.range[1], 160, false, (x) => Math.round(x) + 'm')}
            ${bar('Fire rate', st.rpm, base.rpm, 1100, false, (x) => x + ' rpm')}
            ${bar('ADS time', st.ads, base.ads, 0.6, true, (x) => Math.round(x * 1000) + 'ms')}
            ${bar('Recoil control', 2 - st.vRecoilMul, 2 - base.vRecoilMul, 1.4, false, (x) => Math.round(x * 100) + '%')}
            ${bar('Mobility', st.mobility, base.mobility, 1.1, false, (x) => Math.round(x * 100) + '%')}
            ${bar('Magazine', st.mag, base.mag, 100)}
            ${bar('Tac reload', st.tacReload || st.shellReload, base.tacReload || base.shellReload, 6, true, (x) => x.toFixed(2) + 's')}
            ${bar('Hip spread', st.hipSpread, base.hipSpread, 7, true, (x) => x.toFixed(1) + '°')}
          </div>
          <div class="armory-ttk-cards">
            <div class="armory-ttk-card">
              <span>SHOTS TO KILL</span>
              <strong>${ttk + 1} HITS</strong>
            </div>
            <div class="armory-ttk-card">
              <span>TIME TO KILL (TTK)</span>
              <strong>${Math.round((ttk * 60000) / st.rpm)} MS</strong>
            </div>
          </div>
        </div>
      </div>
    </section>`;
  }

  socialHtml() {
    const lb = this.game.lobby;
    const opName = lb?.operatorName || 'OPERATOR';
    const friends = this.cloudFriends;
    const insignia = AVATARS.find((avatar) => avatar.id === this.operatorProfile?.avatar)?.symbol || '◈';
    return `<div class="screen-subpage">
      <div class="screen-back-bar">
        <button type="button" class="armory-back-btn" data-act="home">${ICONS.back} <span>LOBBY</span></button>
        <h2>OPERATOR NETWORK & SOCIAL</h2>
      </div>
      <div class="card op-profile-card">
        <h3>OPERATOR PROFILE</h3>
        ${!this.operatorProfile?.isGuest && this.operatorProfile?.name ? `<div class="operator-account"><span class="profile-insignia" aria-label="${esc(this.operatorProfile.avatar || 'operator')} insignia">${insignia}</span><div><b>${esc(this.operatorProfile.name)}</b><small>PLAYER ID: ${esc(this.operatorProfile.playerId || this.operatorProfile.id)}</small><small>${esc(this.operatorProfile.email || 'FIREBASE ACCOUNT')}</small></div><button type="button" class="btn-login-save" data-signout>SIGN OUT</button></div>` : `<div class="auth-copy">Currently active as <b>${esc(this.operatorProfile?.name || opName)} (Guest Session)</b>. Sign in with Google to sync stats, loadouts, and rankings to the cloud.</div><button type="button" class="btn-login-save" data-act="login">LINK GOOGLE ACCOUNT</button>`}
        <div class="op-stats-summary">
          <span>STATUS: <b>${!this.operatorProfile?.isGuest && this.operatorProfile?.name ? 'GOOGLE VERIFIED' : 'GUEST OPERATOR'}</b></span>
          <span>DIVISION: <b>SPECOPS RECON</b></span>
          <span>SQUAD COMMS: <b>AVAILABLE IN LOBBY & MATCH</b></span>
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
              <span class="empty-state-icon">${ICONS.friends}</span>
              <strong>YOU HAVEN'T ADDED ANY FRIENDS YET</strong>
              <p>Add an operator using their Player ID.</p>
            </div>
          `}
        </div>
      </div>
      <div class="card friends-list-card"><h3>SQUAD CONTROL</h3>
        ${this.pendingSquadCode ? `<p>Squad link detected: ${esc(this.pendingSquadCode)}</p><button type="button" data-join-shared>JOIN LINKED SQUAD</button>` : ''}
        ${this.squadState ? `<p>MODE: ${esc(this.squadState.mode)} · MAP: ${esc(this.squadState.map)} · HOST: ${esc(this.squadState.hostUid === this.authUser?.uid ? 'YOU' : 'SQUAD LEADER')}</p>${this.squadState.hostUid === this.authUser?.uid ? `<div class="search-player-bar"><select id="squadMode"><option value="br-solo">Battle Royale · Solo</option><option value="br-duo">Battle Royale · Duo</option><option value="br-squad">Battle Royale · Squad</option><option value="strike-squad">Strike Squad · 4v4</option></select><select id="squadMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select><button type="button" data-squad-mode>UPDATE MODE</button></div>` : ''}<div class="friends-grid">${Object.entries(this.squadState.members || {}).map(([uid, member]) => `<div class="friend-row"><b>${uid === this.authUser?.uid ? 'YOU' : esc(member.displayName || 'SQUADMATE')}</b><span>${member.ready ? 'READY' : 'NOT READY'} ${uid === this.squadState.hostUid ? ' · HOST' : ''}</span>${this.squadState.hostUid === this.authUser?.uid && uid !== this.authUser?.uid ? `<button data-kick-member="${esc(uid)}">REMOVE</button>` : ''}</div>`).join('')}</div><button type="button" data-squad-share>SHARE SQUAD LINK</button><button type="button" data-squad-ready="${this.squadState.members?.[this.authUser?.uid]?.ready ? 'false' : 'true'}">${this.squadState.members?.[this.authUser?.uid]?.ready ? 'NOT READY' : 'READY UP'}</button><button type="button" data-squad-leave>LEAVE SQUAD</button>` : `<p>No active squad.</p><button type="button" data-squad-create>CREATE SQUAD</button><div class="search-player-bar"><input id="squadCode" placeholder="SQUAD CODE"><button type="button" data-squad-join>JOIN</button></div>`}
        ${this.socialNotice ? `<p role="status">${esc(this.socialNotice)}</p>` : ''}
      </div>
      <div class="card friends-list-card"><h3>PRIVATE MATCH (CUSTOM ROOM)</h3><p>One Room Pass per UTC day. Create a dedicated match with custom health, movement speed, and spectator slots.</p><label>Mode <select id="roomMode"><option value="br-squad">Battle Royale</option><option value="strike-squad">Strike Squad</option></select></label><label>Map <select id="roomMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select></label><label>Team size <select id="roomTeamSize"><option>1</option><option>2</option><option selected>4</option></select></label><label>Max players <input id="roomMaxPlayers" type="number" min="2" max="32" value="16"></label><label>Spectator slots <input id="roomSpectators" type="number" min="0" max="8" value="2"></label><label>Movement speed <input id="roomSpeed" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>HP <input id="roomHp" type="number" min="100" max="300" step="25" value="200"></label><label>Jump height <input id="roomJump" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>Password (optional) <input id="roomPassword" maxlength="32"></label><button type="button" data-room-create>CREATE PRIVATE MATCH</button><button type="button" data-buy-room-pass>BUY ROOM PASS · 5,000 GOLD</button>${this.createdRoomCode ? `<p>ROOM CODE: <b>${esc(this.createdRoomCode)}</b> <button type="button" data-share-room>SHARE CODE</button></p>` : ''}<div class="search-player-bar"><input id="roomCode" placeholder="ROOM CODE"><input id="roomJoinPassword" placeholder="PASSWORD"><button type="button" data-room-join>JOIN</button></div>
      </div>
<<<<<<< HEAD
=======
    </div>
    <div class="card friends-list-card"><h3>SQUAD CONTROL</h3>
      ${this.pendingSquadCode ? `<p>Squad link detected: ${esc(this.pendingSquadCode)}</p><button type="button" data-join-shared>JOIN LINKED SQUAD</button>` : ''}
      ${this.squadState ? `<p>MODE: ${esc(this.squadState.mode)} · MAP: ${esc(this.squadState.map)} · HOST: ${esc(this.squadState.hostUid === this.authUser?.uid ? 'YOU' : 'SQUAD LEADER')}</p>${this.squadState.hostUid === this.authUser?.uid ? `<div class="search-player-bar"><select id="squadMode"><option value="br-solo">Battle Royale · Solo</option><option value="br-duo">Battle Royale · Duo</option><option value="br-squad">Battle Royale · Squad</option><option value="strike-squad">Strike Squad · 4v4</option></select><select id="squadMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select><button type="button" data-squad-mode>UPDATE MODE</button></div>` : ''}<div class="friends-grid">${Object.entries(this.squadState.members || {}).map(([uid, member]) => `<div class="friend-row"><b>${uid === this.authUser?.uid ? 'YOU' : esc(member.displayName || 'SQUADMATE')}</b><span>${member.ready ? 'READY' : 'NOT READY'} ${uid === this.squadState.hostUid ? ' · HOST' : ''}</span>${this.squadState.hostUid === this.authUser?.uid && uid !== this.authUser?.uid ? `<button data-kick-member="${esc(uid)}">REMOVE</button>` : ''}</div>`).join('')}</div><button type="button" data-squad-share>SHARE SQUAD LINK</button><button type="button" data-squad-ready="${this.squadState.members?.[this.authUser?.uid]?.ready ? 'false' : 'true'}">${this.squadState.members?.[this.authUser?.uid]?.ready ? 'NOT READY' : 'READY UP'}</button><button type="button" data-squad-leave>LEAVE SQUAD</button>` : `<p>No active squad.</p><button type="button" data-squad-create>CREATE SQUAD</button><div class="search-player-bar"><input id="squadCode" placeholder="SQUAD CODE"><button type="button" data-squad-join>JOIN</button></div>`}
      ${this.socialNotice ? `<p role="status">${esc(this.socialNotice)}</p>` : ''}
    </div>
    <div class="card friends-list-card"><h3>PRIVATE MATCH</h3><p>One Room Pass per UTC day. Private room setup and password checks use Firebase Functions; live room roster/combat sync is not available yet.</p><label>Mode <select id="roomMode"><option value="br-squad">Battle Royale</option><option value="strike-squad">Strike Squad</option></select></label><label>Map <select id="roomMap"><option value="ashfall">Ashfall City</option><option value="airdrop">Airdrop Warzone</option><option value="dockyard">Dockyard Harbor</option></select></label><label>Team size <select id="roomTeamSize"><option>1</option><option>2</option><option selected>4</option></select></label><label>Max players <input id="roomMaxPlayers" type="number" min="2" max="32" value="16"></label><label>Spectator slots <input id="roomSpectators" type="number" min="0" max="8" value="2"></label><label>Movement speed <input id="roomSpeed" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>HP <input id="roomHp" type="number" min="100" max="300" step="25" value="200"></label><label>Jump height <input id="roomJump" type="number" min="0.75" max="1.25" step="0.05" value="1"></label><label>Password (optional) <input id="roomPassword" maxlength="32"></label><button type="button" data-room-create>CREATE PRIVATE MATCH</button><button type="button" data-buy-room-pass>BUY ROOM PASS · 5,000 GOLD</button>${this.createdRoomCode ? `<p>ROOM CODE: <b>${esc(this.createdRoomCode)}</b> <button type="button" data-share-room>SHARE CODE</button></p>` : ''}<div class="search-player-bar"><input id="roomCode" placeholder="ROOM CODE"><input id="roomJoinPassword" placeholder="PASSWORD"><button type="button" data-room-join>JOIN</button></div>
>>>>>>> 401b1dd (Update Atomic Frontline)
    </div>`;
  }

  eventsHtml() {
    const p = this.progression, d = p.data;
    const loadoutLocked = this.game.started;
    const rewards = [
      'Redline Protocol · KR-47 Redline skin', '+100 Ruby', '+150 Ruby', '+200 Ruby', '+250 Ruby', '+350 Ruby', 'Longwatch · WM-338 Apex skin',
    ];
    if (d.ownedSkins.includes('redline_ak')) rewards[0] = '+500 Ruby · duplicate conversion';
    if (d.ownedSkins.includes('longwatch_awm')) rewards[6] = '+500 Ruby · duplicate conversion';
    const today = d.lastLogin === new Date().toISOString().slice(0, 10);
    const trackDay = today ? (d.loginStreak || 1) : (d.loginStreak ? (d.loginStreak % 7) + 1 : 1);
    const skins = Object.values(EVENT_SKINS).map((skin) => {
      const owned = d.ownedSkins.includes(skin.id), equipped = d.equippedSkins[skin.weapon] === skin.id;
      const source = skin.id === 'redline_ak' ? 'DAY 1 LOGIN REWARD' : skin.id === 'longwatch_awm' ? 'DAY 7 LOGIN REWARD' : 'FIELD DRAW REWARD';
      return `<article class="operation-skin" style="--skin-accent:${skin.color}"><div class="skin-mark">◆</div><div class="skin-copy"><small>${skin.rarity} ARMORY ISSUE · ${esc(skin.weaponName)}</small><h3>${esc(skin.name)}</h3><p>${esc(skin.perk)}</p></div><button type="button" data-equip-skin="${skin.id}" ${!owned || equipped || loadoutLocked ? 'disabled' : ''}>${equipped ? 'EQUIPPED' : loadoutLocked ? 'LOADOUT LOCKED' : owned ? 'EQUIP' : source}</button></article>`;
    }).join('');
    const outfits = Object.values(EVENT_OUTFITS).map((outfit) => {
      const owned = d.ownedOutfits.includes(outfit.id), equipped = d.equippedOutfit === outfit.id;
      return `<article class="operation-skin outfit-reward" style="--skin-accent:${outfit.color}"><div class="skin-mark">⬡</div><div class="skin-copy"><small>${outfit.rarity} OPERATOR KIT · COSTUME</small><h3>${esc(outfit.name)}</h3><p>${esc(outfit.perk)}</p></div><button type="button" data-equip-outfit="${outfit.id}" ${!owned || equipped ? 'disabled' : ''}>${equipped ? 'EQUIPPED' : owned ? 'EQUIP' : 'FIELD DRAW REWARD'}</button></article>`;
    }).join('');
    const freeSpin = p.canFreeSpin();
    return `<section class="operations-page">
      <div class="screen-back-bar">
        <button type="button" class="armory-back-btn" data-act="home">${ICONS.back} <span>LOBBY</span></button>
        <h2>FIELD OPERATIONS</h2>
      </div>
      <header class="operations-head"><div><small>ATOMIC FRONTLINE · CURRENT FIELD EVENT</small><h1>OPERATION <b>NIGHTGLASS</b></h1><p>Earn Ruby in offline combat, keep your requisition streak, and draw for the Nightglass Recon kit or Ironveil KR-47.</p></div><div class="operations-balance"><small>RUBY BALANCE</small><b>◆ ${formatCurrency(d.ruby)}</b></div></header>
      <nav class="event-section-tabs" aria-label="Field operations sections">
        <button type="button" class="${this.eventsTab === 'draw' ? 'active' : ''}" data-event-tab="draw">FIELD DRAW</button><button type="button" class="${this.eventsTab === 'trials' ? 'active' : ''}" data-event-tab="trials">WEAPON TRIALS</button><button type="button" class="${this.eventsTab === 'operations' ? 'active' : ''}" data-event-tab="operations">OPERATIONS</button><button type="button" class="${this.eventsTab === 'store' ? 'active' : ''}" data-event-tab="store">RUBY STORE <small>PREVIEW</small></button>
      </nav>
      <section class="nightglass-feature" aria-label="Operation Nightglass event">
        <div class="nightglass-copy"><span class="nightglass-label"><i></i> ACTIVE FIELD EVENT</span><h2>NIGHTGLASS <b>DEPLOYMENT</b></h2><p>Recover the new Ironveil weapon finish and Nightglass Recon uniform from the earned-currency draw. No paid spins or premium currency.</p><button type="button" class="nightglass-cta" data-act="events-draw">OPEN FIELD DRAW ${ICONS.play}</button></div>
        <div class="nightglass-reward-preview"><div><small>POWER FINISH</small><b>IRONVEIL · KR-47</b><span>4% faster reload cycle</span></div><div><small>OPERATOR KIT</small><b>NIGHTGLASS RECON</b><span>Slate uniform · cosmetic</span></div></div>
      </section>
      <div class="operations-grid">
        <section class="card operation-track" id="event-requisition"><div class="operation-title"><div><small>RECURRING FIELD PROGRAM</small><h2>LOGIN REQUISITION</h2></div><span>${d.loginStreak} DAY STREAK</span></div><p class="operation-note">Rewards are issued once per UTC day when you sign in. Keep a seven-day streak to receive both weapon skins.</p><div class="login-reward-track">${rewards.map((reward, i) => {
          const day = i + 1, complete = today && day <= d.loginStreak, active = day === trackDay;
          return `<div class="login-reward ${complete ? 'complete' : ''} ${active ? 'current' : ''}"><small>DAY ${day}</small><b>${day === 1 || day === 7 ? '◇' : '◆'}</b><span>${esc(reward)}</span><i>${complete ? 'ISSUED' : active && today ? 'TODAY · ISSUED' : 'LOCKED'}</i></div>`;
        }).join('')}</div><div class="login-reward-status">${today ? 'TODAY’S REQUISITION HAS BEEN ISSUED.' : 'SIGN IN TO START OR CONTINUE YOUR STREAK.'}</div></section>
        <section class="card operation-spin" id="event-draw"><div class="operation-title"><div><small>NIGHTGLASS EVENT · EARNED CURRENCY ONLY</small><h2>FIELD DRAW</h2></div><span>◆ ${SPIN_COST} / DRAW</span></div><div class="spin-display"><div class="event-wheel" aria-hidden="true"><span>AF</span></div><div><b>NIGHTGLASS ARMORY</b><small>Weapon finishes and a complete operator uniform</small></div></div><div class="spin-odds"><span>50% <b>+50 Ruby</b></span><span>30% <b>+125 Ruby</b></span><span>15% <b>+250 Ruby</b></span><span>1.5% <b>Redline · KR-47</b></span><span>1.5% <b>Longwatch · WM-338</b></span><span>1.5% <b>Ironveil · KR-47</b></span><span>0.3% <b>Nightglass Recon kit</b></span><span>0.2% <b>+1,000 Ruby</b></span></div><div class="spin-guarantee">A new event item is guaranteed within 10 draws. Duplicate items convert to 500 Ruby.</div>${this.eventNotice ? `<div class="spin-result" role="status">${esc(this.eventNotice)}</div>` : ''}<div class="spin-actions"><button type="button" class="operation-button secondary" data-event-spin="free" ${!freeSpin ? 'disabled' : ''}>${freeSpin ? 'DAILY FREE DRAW' : 'FREE DRAW USED'}</button><button type="button" class="operation-button" data-event-spin="ruby" ${d.ruby < SPIN_COST ? 'disabled' : ''}>DRAW · ${SPIN_COST} RUBY</button></div></section>
      </div>
      <section class="card operation-armory" id="event-armory"><div class="operation-title"><div><small>REWARDS · GUNSMITH</small><h2>WEAPON TRIALS & FIELD ITEMS</h2></div><span>${d.ownedSkins.length + d.ownedOutfits.length} / ${Object.keys(EVENT_SKINS).length + Object.keys(EVENT_OUTFITS).length} UNLOCKED</span></div><p class="operation-note">Complete the login requisition and test new weapon finishes. Item powers remain small offline sidegrades.</p><div class="operation-skins">${skins}${outfits}</div><p class="operation-fairplay">The Nightglass uniform is cosmetic; online weapon bonuses remain disabled.</p></section>
      <section class="card ruby-store-preview" id="ruby-store"><div class="operation-title"><div><small>PROPOSED PRICING · PREVIEW ONLY</small><h2>RUBY RESERVE</h2></div><span>PAYMENTS NOT CONNECTED</span></div><p class="operation-note">Example INR prices for review. No purchase will be made from this screen.</p><div class="ruby-packs"><article><small>FIELD PACK</small><b>100 RUBY</b><span>₹19 · proposed</span><button type="button" disabled>PREVIEW</button></article><article><small>OPERATIVE PACK</small><b>500 RUBY</b><span>₹79 · proposed</span><button type="button" disabled>PREVIEW</button></article><article><small>MISSION PACK</small><b>1,200 RUBY</b><span>₹149 · proposed</span><button type="button" disabled>PREVIEW</button></article><article><small>COMMAND PACK</small><b>3,000 RUBY</b><span>₹299 · proposed</span><button type="button" disabled>PREVIEW</button></article></div><div class="membership-proposals"><article><small>7-DAY REQUISITION · PROPOSAL</small><b>WEEKLY MEMBERSHIP</b><span>₹49 · 25 Ruby claimed each day · 175 total</span><button type="button" disabled>PREVIEW ONLY</button></article><article><small>30-DAY REQUISITION · PROPOSAL</small><b>MONTHLY MEMBERSHIP</b><span>₹149 · 30 Ruby claimed each day · 900 total</span><button type="button" disabled>PREVIEW ONLY</button></article></div><p class="operation-fairplay">Proposed Ruby values and prices are for approval only. Membership claims do not roll over; no auto-renewal is proposed.</p></section>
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

<<<<<<< HEAD
  controlsHtml() {
    const k = (keys, desc) => `<div class="krow"><span class="keys">${keys.split(' ').map((key) => `<kbd>${key}</kbd>`).join('')}</span><span>${desc}</span></div>`;
    const cursorKey = CURSOR_KEYS.find((c) => c.code === this.s.cursorKey)?.label || 'LEFT ALT';
    const cursorMode = this.s.cursorMode === 'toggle' ? 'Toggle' : 'Hold';
    return `<div class="screen-subpage">
      <div class="screen-back-bar">
        <button type="button" class="armory-back-btn" data-act="home">${ICONS.back} <span>LOBBY</span></button>
        <h2>CONTROLS & TACTICAL FIELD NOTES</h2>
      </div>
      <div class="card"><h3>Movement & Combat</h3><div class="kgrid">
        <div>${k('W A S D', 'Move')}${k('Mouse', 'Look')}${k('LMB', 'Fire')}${k('RMB', 'Aim down sights')}
        ${k('Shift', 'Sprint · double-tap tactical sprint · hold breath when scoped')}${k('Space', 'Jump · vault · mantle')}
        ${k('C', 'Crouch · while sprinting: slide')}${k('Alt', 'Slow walk (silent)')}${k('Q E', 'Lean left / right')}</div>
        <div>${k('R', 'Reload (tactical keeps one chambered)')}${k('B', 'Fire mode')}${k('1 2', 'Primary / secondary (or wheel)')}
        ${k('V', 'Melee · backstab kills')}${k('G', 'Frag grenade · hold to cook')}${k('I', 'Inspect weapon')}${k('L', 'Toggle laser')}
        ${k('Tab', 'Scoreboard')}${k('Esc', 'Pause')}</div>
      </div>
      <div class="card cursor-controls-card"><h3>In-match cursor</h3>
        <div class="krow"><span class="keys"><kbd>${cursorKey}</kbd></span><span>${cursorMode} — summons the mouse arrow so you can click HUD buttons, the map, inventory and chat.</span></div>
      </div></div>
      <div class="card"><h3>Field notes</h3><div class="notes">
        <p>Bullets are simulated projectiles with travel time and drop. Wood, plaster and thin metal can be shot through; concrete and brick stop rounds.</p>
        <p>Tactical reloads are faster and keep a round chambered. Sprinting lowers your weapon — there is a short sprint-to-fire delay.</p>
        <p>Bots hear unsuppressed gunfire and footsteps; walk or crouch to stay quiet. Four kills without dying calls in a UAV.</p>
      </div></div>
    </div>`;
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
  }

  creditsHtml() {
    const c = (what, who) => `<div class="cr"><b>${what}</b><span>${who}</span></div>`;
<<<<<<< HEAD
    return `<div class="screen-subpage">
      <div class="screen-back-bar">
        <button type="button" class="armory-back-btn" data-act="home">${ICONS.back} <span>LOBBY</span></button>
        <h2>ASSETS & CREDITS</h2>
      </div>
      <div class="card"><h3>Credits</h3><div class="credits">
        ${c('Weapons & Attachments', 'Sketchfab CC BY 4.0 & Fab FPS Template licenced assets')}
        ${c('Soldiers & Bots', 'BAMEN, 1799danly, 100STYLE & Quaternius — CC BY 4.0')}
        ${c('Audio & Foley', 'The Free Firearm Sound Library & Kenney — CC0')}
        ${c('Upscaling & Graphics', 'AMD FidelityFX FSR 1 (EASU/RCAS) — MIT')}
        ${c('Fonts', 'Rajdhani, Barlow Condensed — SIL OFL')}
      </div></div>
    </div>`;
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
  }

  settingsHtml() {
    const s = this.s;
    const range = (key, label, min, max, step, fmt = (v) => v) => `<label>${label}</label><div class="rng"><input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}" style="--p:${((s[key] - min) / (max - min)) * 100}%"></div><span class="val" data-val="${key}">${fmt(s[key])}</span>`;
    const check = (key, label) => `<label>${label}</label><label class="tog"><input type="checkbox" data-set="${key}" ${s[key] ? 'checked' : ''}><i></i></label><span></span>`;
    const sel = (key, label, opts) => `<label>${label}</label><div class="seg">${opts.map(([v, t]) => `<button class="${String(s[key]) === String(v) ? 'on' : ''}" data-seg="${key}" data-v="${v}">${t}</button>`).join('')}</div><span></span>`;
<<<<<<< HEAD
    return `<div class="screen-subpage">
      <div class="screen-back-bar">
        <button type="button" class="armory-back-btn" data-act="home">${ICONS.back} <span>LOBBY</span></button>
        <h2>SETTINGS</h2>
      </div>
      <div class="card"><h3>Mouse</h3><div class="opts">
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
      </div></div>
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)
    </div>`;
  }

  resInfo() {
    const R = this.game.renderer, i = R?.internalSize, o = R?.outputSize;
    if (!i || !o) return '';
    const up = i.w !== o.w || i.h !== o.h;
    const mode = { off: 'native', quality: 'FSR Quality', balanced: 'FSR Balanced', performance: 'FSR Performance', dynamic: 'FSR Dynamic' }[R.upscaling] || '';
    return up ? `${i.w}×${i.h} → ${o.w}×${o.h} · ${mode}` : `${o.w}×${o.h} · ${R.upscaling === 'off' ? 'native' : mode + ' (100%)'}`;
  }

  bindPage() {
    const m = this.main, s = this.s, g = this.game;

    m.querySelectorAll('[data-dismiss-nightglass]').forEach((button) => button.addEventListener('click', () => button.closest('.nightglass-arrival')?.remove()));
    m.querySelectorAll('[data-event-tab]').forEach((button) => button.addEventListener('click', () => {
      const section = { draw: '#event-draw', trials: '#event-armory', operations: '#event-requisition', store: '#ruby-store' }[button.dataset.eventTab];
      this.eventsTab = button.dataset.eventTab;
      m.querySelectorAll('[data-event-tab]').forEach((tab) => tab.classList.toggle('active', tab === button));
      m.querySelector(section)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));

    if (this.page === 'gunsmith') {
      this._mountGunPreview(this.gsWeapon || s.loadout.primary);
    }

    // Lobby Center 360 Drag Listener
    const lobbyDrag = m.querySelector('[data-lobby-drag]');
    if (lobbyDrag) {
      let isLobbyDragging = false;
      let prevLX = 0;
      lobbyDrag.addEventListener('pointerdown', (e) => {
        isLobbyDragging = true;
        prevLX = e.clientX;
        lobbyDrag.setPointerCapture?.(e.pointerId);
      });
      lobbyDrag.addEventListener('pointermove', (e) => {
        if (!isLobbyDragging) return;
        const dx = e.clientX - prevLX;
        prevLX = e.clientX;
        g.lobby?.rotate(dx * 0.012);
      });
      const stopLobbyDrag = (e) => {
        if (!isLobbyDragging) return;
        isLobbyDragging = false;
        try { lobbyDrag.releasePointerCapture?.(e.pointerId); } catch {}
      };
      lobbyDrag.addEventListener('pointerup', stopLobbyDrag);
      lobbyDrag.addEventListener('pointercancel', stopLobbyDrag);
    }

    // Drawer Toggles
    m.querySelectorAll('[data-toggle-drawer]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = btn.dataset.toggleDrawer;
        this.activeDrawer = this.activeDrawer === target ? null : target;
        this.renderPage();
      });
    });

    m.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeDrawer = null;
        this.renderPage();
      });
    });

    // Modal Toggles (Mode Selector)
    m.querySelectorAll('[data-toggle-modal="mode"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.activeDrawer = this.activeDrawer === 'mode' ? null : 'mode';
        this.renderPage();
      });
    });

    m.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeDrawer = null;
        this.renderPage();
      });
    });

    // Party Invitation Code Copy
    const copyPartyBtn = m.querySelector('#btnCopyPartyCode');
    if (copyPartyBtn) {
      copyPartyBtn.addEventListener('click', () => {
        const code = g.multiplayer?.currentParty?.code || 'AF-7492';
        try {
          navigator.clipboard.writeText(code);
          this.showRubyToast(0, `CODE ${code} COPIED TO CLIPBOARD!`);
        } catch {
          this.showRubyToast(0, `SQUAD CODE: ${code}`);
        }
        g.audio?.ui('click');
      });
    }

    // Party Join via Code Input
    const joinPartyBtn = m.querySelector('#btnJoinPartyCode');
    const joinPartyInput = m.querySelector('#inputPartyCode');
    if (joinPartyBtn && joinPartyInput) {
      const doJoin = () => {
        const code = joinPartyInput.value.trim();
        if (!code) return;
        g.multiplayer?.joinPartyByCode(code);
        g.audio?.ui('click');
      };
      joinPartyBtn.addEventListener('click', doJoin);
      joinPartyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doJoin();
      });
    }

    // Party Kick
    m.querySelectorAll('[data-party-kick]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = btn.dataset.partyKick;
        g.multiplayer?.kickPartyMember(targetId);
        g.audio?.ui('click');
      });
    });

    // Party Mode Switcher
    m.querySelectorAll('[data-party-mode]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.dataset.partyMode;
        const mapKey = mode === 'tdm' ? 'dockyard' : 'ashfall';
        g.selectedMap = mapKey;
        g.multiplayer?.setPartyMode(mode, mapKey);
        this.renderPage();
        g.audio?.ui('click');
      });
    });

    // Party Start or Ready Action
    m.querySelectorAll('[data-party-start-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const party = g.multiplayer?.currentParty;
        const isHost = party?.hostId === g.multiplayer?.id || party?.hostId === 'LOCAL_HOST' || !g.multiplayer?.id;
        if (party && g.multiplayer?.ws?.readyState === WebSocket.OPEN) {
          if (isHost) {
            g.multiplayer.startPartyMatch();
          } else {
            const me = (party.members || []).find((mem) => mem.id === g.multiplayer?.id);
            g.multiplayer.setPartyReady(!me?.ready);
          }
        } else {
          this.action('start');
        }
        g.audio?.ui('click');
      });
    });

    // Party Ready Toggle in Drawer
    const readyToggleBtn = m.querySelector('#btnTogglePartyReady');
    if (readyToggleBtn) {
      readyToggleBtn.addEventListener('click', () => {
        const party = g.multiplayer?.currentParty;
        const me = (party?.members || []).find((mem) => mem.id === g.multiplayer?.id);
        g.multiplayer?.setPartyReady(!me?.ready);
        g.audio?.ui('click');
      });
    }

    // Party Leave Button in Drawer
    const leavePartyBtn = m.querySelector('#btnLeaveParty');
    if (leavePartyBtn) {
      leavePartyBtn.addEventListener('click', () => {
        g.multiplayer?.leaveParty();
        this.activeDrawer = null;
        this.renderPage();
        g.audio?.ui('click');
      });
    }

    // Party Invite Friend in Drawer
    m.querySelectorAll('[data-invite-friend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const friendName = btn.dataset.inviteFriend;
        g.multiplayer?.inviteFriend(friendName);
        this.showRubyToast(0, `INVITE SENT TO ${friendName}`);
        g.audio?.ui('click');
      });
    });

    // Mode Capacity Selection
    m.querySelectorAll('[data-set-capacity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cap = parseInt(btn.dataset.setCapacity, 10) || 4;
        if (this.squadState) {
          this.squadState.maxSize = cap;
        }
        g.lobby?.setSquadSize(cap);
        this.renderPage();
      });
    });

    // Map Selection
    m.querySelectorAll('[data-choose-map]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mapKey = btn.dataset.chooseMap;
        if (this.squadState && this.squadState.hostUid !== this.authUser?.uid) return;
        g.selectedMap = mapKey;
        const isBR = isBattleRoyaleMap(mapKey);
        const capacity = isBR ? (this.squadState?.maxSize || 4) : 4;
        g.lobby?.setSquadSize(capacity);
        this.activeDrawer = null;
        this.renderPage();
        g.audio?.ui('click');
      });
    });

    // Armory Catalog Tabs
    m.querySelectorAll('[data-armory-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.armoryTab = tab.dataset.armoryTab;
        this.gsWeapon = this.armoryTab === 'primary' ? s.loadout.primary : s.loadout.secondary;
        this.renderPage();
      });
    });

    // Armory Weapon Selection & Hover
    m.querySelectorAll('[data-gs-weapon]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.gsWeapon;
        this.gsWeapon = id;
        this._showGunPreview(id);
        this.renderPage();
      });
      card.addEventListener('pointerenter', () => {
        const id = card.dataset.gsWeapon;
        this._showGunPreview(id);
      });
    });

    // Armory Equip Button
    m.querySelectorAll('[data-armory-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.armoryEquip;
        if (this.armoryTab === 'primary') s.loadout.primary = id;
        else s.loadout.secondary = id;
        saveSettings(s);
        this.persistSettingsToCloud();
        g.audio?.ui('streak');
        g.applyLoadoutChange?.();
        this.renderPage();
      });
    });

    // Armory Attachment Selection
    m.querySelectorAll('[data-gs-att]').forEach((el) => {
      el.addEventListener('click', () => {
        const cur = this.gsWeapon;
        const att = { ...(WEAPONS[cur].defaults || {}), ...(s.loadout.attachments[cur] || {}) };
        const slot = el.dataset.gsAtt, val = el.dataset.gsVal;
        if (val) att[slot] = val; else delete att[slot];
        const store = { ...att };
        for (const sl of SLOTS) if (!(sl in store)) store[sl] = null;
        s.loadout.attachments[cur] = store;
        saveSettings(s);
        this.persistSettingsToCloud();
        g.audio?.ui('click');
        g.applyLoadoutChange?.();
        this._showGunPreview(cur);
        this.renderPage();
      });
    });

    // Mic Toggle Buttons
    m.querySelectorAll('#btnToggleLobbyMic, #btnToggleLobbyMic2').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.lobby?.toggleMic();
        g.audio?.ui('click');
        this.renderPage();
      });
    });

    // Events Lucky Draw
    m.querySelectorAll('[data-event-spin]').forEach((button) => button.addEventListener('click', async () => {
      const useFree = button.dataset.eventSpin === 'free';
      button.disabled = true;
      button.textContent = 'SECURING DRAW…';
      setTimeout(async () => {
        let result;
        if (this.authUser?.uid) {
          try {
            result = await EconomyService.draw(useFree);
            this.progression.data.ruby = Number(result.ruby) || 0;
            this.progression.data.ownedSkins = result.ownedSkins || [];
            this.progression.data.ownedOutfits = result.ownedOutfits || [];
            this.progression.data.equippedOutfit = result.equippedOutfit || null;
            this.progression.data.pity = Number(result.pity) || 0;
            this.progression.data.lastFreeSpin = result.lastFreeDraw || '';
            this.progression._save();
          } catch (error) { result = { error: error.message || 'CLOUD DRAW FAILED' }; }
        } else result = this.progression.spin(useFree);
        if (result.error) this.eventNotice = result.error;
        else {
          const prize = result.prize;
          this.eventNotice = prize.type === 'skin'
            ? `${EVENT_SKINS[prize.id]?.name || 'FIELD SKIN'} UNLOCKED · WALLET ◆ ${formatCurrency(this.progression.data.ruby)}`
            : prize.type === 'outfit'
              ? `${EVENT_OUTFITS[prize.id]?.name || 'OPERATOR KIT'} UNLOCKED · WALLET ◆ ${formatCurrency(this.progression.data.ruby)}`
              : `DRAW COMPLETE · +${prize.amount} RUBY · WALLET ◆ ${formatCurrency(this.progression.data.ruby)}`;
          if (prize.type === 'outfit') this.game.lobby?.setOutfit(this.progression.data.equippedOutfit);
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

<<<<<<< HEAD
    m.querySelectorAll('[data-equip-outfit]').forEach((button) => button.addEventListener('click', () => {
      if (!this.progression.equipOutfit(button.dataset.equipOutfit)) return;
      g.lobby?.setOutfit(this.progression.data.equippedOutfit);
      this.eventNotice = `${EVENT_OUTFITS[button.dataset.equipOutfit]?.name || 'OPERATOR KIT'} EQUIPPED`;
      g.audio?.ui('click');
      this.renderPage();
    }));
=======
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
>>>>>>> 401b1dd (Update Atomic Frontline)

    // Settings Inputs
    m.querySelectorAll('input[data-set]').forEach((el) => {
      const key = el.dataset.set;
      el.addEventListener('input', () => {
        let v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        s[key] = v;
        if (key === 'botCount') s.botCountAuto = false;
        if (el.type === 'range') el.style.setProperty('--p', `${((v - el.min) / (max - min)) * 100}%`);
        const lbl = m.querySelector(`[data-val="${key}"]`);
        if (lbl) lbl.textContent = key === 'volume' ? Math.round(v * 100) : key === 'renderScale' || key === 'sharpness' ? Math.round(v * 100) + '%' : v;
        if (key === 'volume') g.audio.setVolume(v);
        if (key === 'adaptiveQuality' && !v) s.adaptiveLevel = 0;
<<<<<<< HEAD
        if (key === 'cursorSize') g.virtualCursor?._applySize();
        if (['renderScale', 'sharpness', 'dynamicRes', 'adaptiveQuality'].includes(key)) { g.renderer.applySettings(); const elRes = m.querySelector('[data-resinfo]'); if (elRes) elRes.textContent = this.resInfo(); }
=======
        if (['renderScale', 'sharpness', 'dynamicRes', 'adaptiveQuality'].includes(key)) { g.renderer.applySettings(); refreshRes(); }
>>>>>>> 401b1dd (Update Atomic Frontline)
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
        s.qualityAuto = false; s.adaptiveLevel = 0;
        if (s.upscalingAuto !== false) s.upscaling = ['performance', 'balanced', 'quality', 'off'][s.quality];
      }
      if (key === 'upscaling') s.upscalingAuto = false;
      if (key === 'cursorMode') {
<<<<<<< HEAD
=======
        // Switching modes must not leave a cursor stuck on screen.
>>>>>>> 401b1dd (Update Atomic Frontline)
        g.input.setCursorMode(s.cursorMode);
        g.input.dismissCursor();
      }
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      if (key === 'quality' || key === 'upscaling') {
        g.renderer.applySettings();
        m.querySelectorAll('[data-seg="upscaling"]').forEach((b) => b.classList.toggle('on', b.dataset.v === s.upscaling));
        const elRes = m.querySelector('[data-resinfo]'); if (elRes) elRes.textContent = this.resInfo();
      }
      if (key === 'fxQuality') g.effects?.applySettings();
      g.audio.ui('click');
      saveSettings(s);
      this.persistSettingsToCloud();
    }));

    m.querySelector('[data-bench]')?.addEventListener('click', () => { g.audio.ui('click'); runBenchmark(g); });

<<<<<<< HEAD
=======
    // Cursor summon key rebinding.
>>>>>>> 401b1dd (Update Atomic Frontline)
    m.querySelectorAll('[data-cursor-key]').forEach((el) => el.addEventListener('click', () => {
      s.cursorKey = el.dataset.cursorKey;
      g.input.setCursorKey(s.cursorKey);
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click');
      saveSettings(s);
      this.persistSettingsToCloud();
    }));

<<<<<<< HEAD
    // The "Customize HUD" shortcut in the Settings page is handled by the delegated [data-act] listener.
=======
    // "Customize HUD" shortcut inside the Settings page.
    m.querySelector('[data-act="hud-editor"]')?.addEventListener('click', () => {
      g.input.dismissCursor();
      g.input.unlock();
      this.close();
      g.paused = true;
      this.game.hudEditor?.show();
    });
>>>>>>> 401b1dd (Update Atomic Frontline)

    m.querySelectorAll('[data-color]').forEach((el) => el.addEventListener('click', () => {
      s.crosshairColor = el.dataset.color;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click'); saveSettings(s); this.persistSettingsToCloud();
    }));

    // Auth Provider Sign-in
    m.querySelectorAll('[data-provider]').forEach((button) => button.addEventListener('click', async () => {
      const provider = button.dataset.provider;
      if (this.authBusy) return;
      this.authBusy = true;
      this.authMessage = 'AUTHENTICATING // CONTACTING SECURE GATEWAY…';
      this.renderPage();
      try {
        const user = await startProviderSignIn(provider);
        if (user) {
          await this.handleAuthenticatedUser(user);
        }
      } catch (error) {
        console.warn('Provider sign-in error:', error);
        this.authState = 'error';
        this.authMessage = firebaseCredentialError(error);
        this.renderPage();
      } finally {
        this.authBusy = false;
      }
    }));

    // Guest Login
    m.querySelector('[data-guest-login]')?.addEventListener('click', () => {
      const input = m.querySelector('#guestCallsignInput');
      const val = input?.value?.trim() || 'GUEST_OPERATOR';
      this.activateGuest(val);
    });

    m.querySelectorAll('[data-signout]').forEach((b) => b.addEventListener('click', async () => {
      await endSession();
      localStorage.removeItem('atomicfrontline.guestMode');
      this.authUser = null;
      this.operatorProfile = null;
      this.page = 'login';
      this.renderPage();
    }));
  }

  // ---------------------------------------------------------------- 3D Armory Weapon Preview
  _stopGunPreview() {
    cancelAnimationFrame(this._gunPreviewFrame);
    this._gunPreview?.dispose();
    this._gunPreview = null;
    this._gunPreviewScene = null;
    this._gunPreviewModel = null;
  }

  _mountGunPreview(id) {
    this._stopGunPreview();
    const canvas = this.main.querySelector('[data-gun-preview]');
    if (!canvas) return;
    const parent = canvas.parentElement;
    const w = parent?.clientWidth || 400;
    const h = parent?.clientHeight || 260;

    const R = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.setSize(w, h, false);
    R.outputColorSpace = THREE.SRGBColorSpace;
    this._gunPreview = R;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x22262c, 2.2));
    const key = new THREE.DirectionalLight(0xffdfac, 3.8); key.position.set(2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0x7da9c5, 1.8); rim.position.set(-3, 2, -3); scene.add(rim);
    this._gunPreviewScene = scene;

    const camera = new THREE.PerspectiveCamera(32, w / h, 0.01, 100);
    camera.position.set(0, 0.15, 3.2);
    this._gunPreviewCamera = camera;

    this._showGunPreview(id);

    // Interactive Drag to Rotate (360 degrees)
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    const canvasFrame = parent || canvas;
    canvasFrame.addEventListener('pointerdown', (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      canvasFrame.setPointerCapture?.(e.pointerId);
    });
    canvasFrame.addEventListener('pointermove', (e) => {
      if (!isDragging || !this._gunPreviewModel) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      this._gunPreviewModel.rotation.y += dx * 0.015;
      this._gunPreviewModel.rotation.x = Math.max(-0.6, Math.min(0.6, this._gunPreviewModel.rotation.x + dy * 0.01));
    });
    const stopDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      try { canvasFrame.releasePointerCapture?.(e.pointerId); } catch {}
    };
    canvasFrame.addEventListener('pointerup', stopDrag);
    canvasFrame.addEventListener('pointercancel', stopDrag);

    let lastRender = 0;
    const frame = (now) => {
      if (!this._gunPreview) return;
      this._gunPreviewFrame = requestAnimationFrame(frame);
      if (now - lastRender < 1000 / 30) return;
      lastRender = now;
      if (!isDragging && this._gunPreviewModel) {
        this._gunPreviewModel.rotation.y += 0.008;
      }
      R.render(scene, camera);
    };
    frame(0);
  }

  _showGunPreview(id) {
    if (!this._gunPreviewScene) return;
    this._previewRequested = id;
    const def = WEAPONS[id];
    const src = this.game.gunModels?.src?.[def?.model];
    if (!src) {
      this.game.gunModels?.ensure?.([def?.model].filter(Boolean)).then(() => {
        if (this._previewRequested === id && this.game.gunModels?.src?.[def?.model]) {
          this._showGunPreview(id);
        }
      });
      return;
    }
    if (this._gunPreviewModel) this._gunPreviewScene.remove(this._gunPreviewModel);

    const model = src.clone(true);
    const skin = this.progression.equippedSkinFor(id);
    if (skin) applyWeaponSkin(model, skin);

    // Apply attachments
    const att = { ...(def.defaults || {}), ...(this.s.loadout.attachments[id] || {}) };
    const bb = new THREE.Box3().setFromObject(model);
    const size = bb.getSize(new THREE.Vector3());
    const center = bb.getCenter(new THREE.Vector3());

    let muzzle = model.getObjectByName('MuzzleDeviceTip') || model.getObjectByName('MuzzleSocket');
    if (!muzzle) {
      muzzle = new THREE.Object3D();
      muzzle.position.set(0, center.y, bb.min.z);
      model.add(muzzle);
    }

    const sidearm = def.cls === 'Handgun';
    if (att.muzzle === 'suppressor') {
      const sup = GunModels.suppressor(sidearm ? 0.18 : 0.28, sidearm ? 0.024 : 0.032);
      sup.position.copy(muzzle.position);
      model.add(sup);
    } else if (att.muzzle && att.muzzle !== 'none') {
      const md = GunModels.muzzleDevice(att.muzzle, sidearm ? 0.016 : 0.02);
      md.position.copy(muzzle.position);
      model.add(md);
    }

    if (att.underbarrel === 'vgrip') {
      const vg = GunModels.vgrip();
      vg.position.set(0, bb.min.y + 0.02, center.z);
      model.add(vg);
    } else if (att.underbarrel === 'agrip') {
      const ag = GunModels.agrip();
      ag.position.set(0, bb.min.y + 0.02, center.z);
      model.add(ag);
    } else if (att.underbarrel === 'bipod') {
      const bp = GunModels.bipod();
      bp.position.set(0, bb.min.y + 0.01, center.z - 0.1);
      model.add(bp);
    }

    if (att.laser) {
      const lz = GunModels.laser();
      lz.position.set(bb.max.x + 0.01, center.y, center.z);
      model.add(lz);
    }

    const finalBox = new THREE.Box3().setFromObject(model);
    const finalSize = finalBox.getSize(new THREE.Vector3());
    const finalCenter = finalBox.getCenter(new THREE.Vector3());
    model.position.sub(finalCenter);
    model.scale.multiplyScalar(2.2 / Math.max(finalSize.x, finalSize.y, finalSize.z));
    model.rotation.x = 0.12;
    model.rotation.y = Math.PI * 0.15;
    model.rotation.z = -0.05;

    this._gunPreviewScene.add(model);
    this._gunPreviewModel = model;
  }

  showEnd(result) {
    // Match.end passes a structured result. Accept old string callers during hot reloads too.
    const payload = typeof result === 'string' ? { won: result } : (result || {});
    const victory = payload.won === 'VICTORY' || payload.won === true || payload.placement === 1;
    const kills = payload.kills || 0;
    const score = payload.score || kills * 100;
    const gained = this.progression.recordMatch({ kills, score, won: victory });

    const endCard = h(`<div class="match-end-overlay ${victory ? 'victory' : 'defeat'}">
      <div class="match-end-card">
        <div class="match-end-head">
          <span class="match-end-tag">${victory ? 'TACTICAL VICTORY' : 'ELIMINATED'}</span>
          <h1>${victory ? 'CHAMPIONS // SQUAD SURVIVED' : 'MATCH CONCLUDED'}</h1>
        </div>
        <div class="match-end-stats">
          <div class="stat-box"><small>KILLS</small><strong>${kills}</strong></div>
          <div class="stat-box"><small>SCORE</small><strong>${formatCurrency(score)}</strong></div>
          <div class="stat-box"><small>RUBY EARNED</small><strong>+${gained.ruby}</strong></div>
        </div>
        <div class="match-end-actions">
          <button type="button" class="match-end-btn primary" data-act="home">RETURN TO LOBBY</button>
        </div>
      </div>
    </div>`);

    document.body.appendChild(endCard);
    endCard.querySelector('[data-act="home"]')?.addEventListener('click', () => {
      endCard.remove();
      this.open(false, 'home');
    });
  }
}
