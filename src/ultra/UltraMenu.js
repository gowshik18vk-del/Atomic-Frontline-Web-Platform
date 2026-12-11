import { AVATARS } from '../auth/firebase.js';
import { LOBBY_CONFIG } from '../config/lobby.js';
import { ULTRA_PRESETS, ULTRA_PRICE } from '../config/edition.js';
import { WEAPONS } from '../game/weapons/WeaponDefs.js';
import { ICONS } from '../ui/Icons.js';
import { ULTRA_TIER_LABELS, getUltraAutoProfile, ultraHardwareSummary } from './UltraHardware.js';

const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (char) => ({
  '&': String.fromCharCode(38, 97, 109, 112, 59),
  '<': String.fromCharCode(60, 108, 116, 59),
  '>': String.fromCharCode(62, 103, 116, 59),
  '"': String.fromCharCode(34, 113, 117, 111, 116, 59),
}[char]));

const formatCurrency = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || Number.isNaN(number)) return '0';
  return Math.floor(Math.max(0, number)).toLocaleString('en-US');
};

const getLevelInfo = (xp) => {
  let level = 1;
  let needed = 1200;
  let accumulated = 0;
  const totalXp = Math.max(0, Number(xp) || 0);
  while (totalXp >= accumulated + needed && level < 99) {
    accumulated += needed;
    level += 1;
    needed = Math.round(needed * 1.12);
  }
  return {
    level,
    fraction: Math.min(1, Math.max(0, (totalXp - accumulated) / needed)),
  };
};

const RANKS = ['RECRUIT', 'PRIVATE', 'SPECIALIST', 'CORPORAL', 'SERGEANT', 'STAFF SGT', 'LIEUTENANT', 'CAPTAIN', 'MAJOR', 'COLONEL', 'COMMANDER'];
const getRankName = (level) => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 3))];

const MODE_DEFINITIONS = [
  {
    key: 'strike-squad',
    name: 'CLASH SQUAD',
    glyph: 'CS',
    description: 'Tactical round assaults with Ultra revival protocols.',
    matchup: '4V4',
    players: '8 PLAYERS',
    map: 'dockyard',
    featured: true,
  },
  {
    key: 'tdm',
    name: 'TEAM DEATHMATCH',
    glyph: 'TD',
    description: 'Control the sector and dominate the team score.',
    matchup: '6V6',
    players: '12 PLAYERS',
    map: 'dockyard',
  },
  {
    key: 'gungame',
    name: 'GUN GAME',
    glyph: 'GG',
    description: 'Survive the arms race and earn the next firearm.',
    matchup: 'FFA',
    players: '8 PLAYERS',
    map: 'dockyard',
  },
  {
    key: 'duel',
    name: 'DUEL',
    glyph: '1V1',
    description: 'No reinforcements. One operator. One decisive round.',
    matchup: '1V1',
    players: '2 PLAYERS',
    map: 'dockyard',
  },
  {
    key: 'br-squad',
    name: 'BATTLE ROYALE',
    glyph: 'BR',
    description: 'Deploy to the warzone and be the last squad standing.',
    matchup: 'SQUAD',
    players: '51 PLAYERS',
    map: 'ashfall',
    battleRoyale: true,
  },
];

const MAP_TAGS = {
  ashfall: 'URBAN TERRAIN · ASH STORM',
  airdrop: 'OPEN TERRAIN · CLEAR SKIES',
  dockyard: 'INDUSTRIAL · OVERCAST',
};

const QUALITY_LABELS = ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'];
const UPSCALING_LABELS = {
  off: 'NATIVE',
  quality: 'FSR QUALITY',
  balanced: 'FSR BALANCED',
  performance: 'FSR PERFORMANCE',
  dynamic: 'FSR DYNAMIC',
};
const TEXTURE_LABELS = ['STANDARD', '4K HD', '8K CINEMATIC'];

const WEAPON_SILHOUETTE = `
  <svg viewBox="0 0 180 54" aria-hidden="true" focusable="false">
    <path d="M8 25h30l9-7h50l8 5h39l8 5h13l4 5h-17l-8 5h-20l-8-7H85l-14 10H61l5-14H43l-8 7H8l-6-4z"/>
    <path d="M77 35l-8 17h13l10-15zM122 20h18v5h-18z"/>
  </svg>`;

export class UltraMenu {
  constructor(menu) {
    this.menu = menu;
    this.game = menu.game;
    this.selectedMode = 'strike-squad';
    this.selectedMap = 'dockyard';
    this._localReady = true;
    this._boundRoot = null;
    this._boundAbort = null;
    this._clockTimer = null;
    this._deploying = false;

    document.documentElement.classList.add('ultra-lobby-active');

    const party = this.game.multiplayer?.currentParty;
    const localMember = party?.members?.find((member) => this._isLocalMember(member));
    this._localReady = localMember?.ready !== false;
  }

  render() {
    const menu = this.menu;
    const game = this.game;
    const settings = menu.s;
    const career = settings.career || {};
    const levelInfo = getLevelInfo(career.xp);
    const level = levelInfo.level;
    const rank = getRankName(level);
    const playerName = game.lobby?.operatorName || 'GUEST OPERATOR';
    const callsign = menu.operatorProfile?.name || playerName;
    const avatar = AVATARS.find((item) => item.id === menu.operatorProfile?.avatar)?.symbol || '◈';
    const rawUid = game.multiplayer?.playerUid || menu.authUser?.uid || 'LOCAL';
    const uid = rawUid === 'LOCAL' ? 'AF-LOCAL' : `AF-${String(rawUid).slice(0, 8).toUpperCase()}`;
    const gold = formatCurrency(menu.progression?.data?.gold ?? ((Number(career.score) || 0) * 10 + 25000));
    const ruby = formatCurrency(menu.progression?.data?.ruby ?? 0);
    const party = this._getParty();
    const members = party.members || [];
    const hardware = ultraHardwareSummary();
    const tierLabel = ULTRA_TIER_LABELS[hardware.tier] || hardware.label;
    const autoProfile = getUltraAutoProfile();
    const presetId = settings.ultraPreset || 'auto';
    const presetLabel = presetId === 'auto'
      ? (autoProfile.label || 'AUTO')
      : (ULTRA_PRESETS[presetId]?.label || presetId.toUpperCase());
    const equippedId = settings.loadout?.primary || 'm4';
    const equipped = WEAPONS[equippedId] || { name: 'AR-7 RANGER', cls: 'ASSAULT RIFLE' };
    const selectedMode = this._getModeDefinition(this.selectedMode);
    const selectedMap = LOBBY_CONFIG.maps.find((map) => map.id === this.selectedMap) || LOBBY_CONFIG.maps[0];
    const quality = QUALITY_LABELS[Number(settings.quality)] || QUALITY_LABELS[2];
    const upscaling = UPSCALING_LABELS[settings.upscaling] || 'NATIVE';
    const textureTier = TEXTURE_LABELS[Number(settings.ultraHdTier)] || TEXTURE_LABELS[0];
    const difficulty = String(settings.botDifficulty || 'regular').toUpperCase();
    const brModeKey = this._getBattleRoyaleModeKey();

    const modeCards = MODE_DEFINITIONS.map((mode, index) => {
      const key = mode.battleRoyale ? brModeKey : mode.key;
      const selected = this._isModeSelected(key);
      const tooltip = `${mode.name}: ${mode.description} ${mode.players}.`;
      return `
        <button type="button" class="ultra-mode-card${selected ? ' is-selected' : ''}${mode.featured ? ' is-featured' : ''}" data-ultra-mode="${esc(key)}" aria-pressed="${selected}" data-ultra-tooltip="${esc(tooltip)}">
          <span class="ultra-mode-index">${String(index + 1).padStart(2, '0')}</span>
          <span class="ultra-mode-glyph" aria-hidden="true">${esc(mode.glyph)}</span>
          <span class="ultra-mode-copy">
            <strong>${esc(mode.name)}</strong>
            <small>${esc(mode.description)}</small>
          </span>
          <span class="ultra-mode-meta">
            <b>${esc(mode.matchup)}</b>
            <small>${esc(mode.players)}</small>
          </span>
          <span class="ultra-selected-flag">SELECTED</span>
        </button>`;
    }).join('');

    const mapCards = LOBBY_CONFIG.maps.map((map, index) => {
      const selected = map.id === this.selectedMap;
      const tag = MAP_TAGS[map.id] || map.type;
      return `
        <button type="button" class="ultra-map-card${selected ? ' is-selected' : ''}" data-ultra-map="${esc(map.id)}" aria-pressed="${selected}" data-ultra-tooltip="${esc(`${map.name} · ${tag}`)}">
          <span class="ultra-map-visual ultra-map-${esc(map.id)}" aria-hidden="true"><i></i><b></b></span>
          <span class="ultra-map-copy">
            <small>SECTOR ${String(index + 1).padStart(2, '0')}</small>
            <strong>${esc(map.name)}</strong>
            <span>${esc(tag)}</span>
          </span>
          <span class="ultra-map-state">${selected ? 'ACTIVE' : 'SELECT'}</span>
        </button>`;
    }).join('');

    const squadSlots = Array.from({ length: 4 }, (_, index) => {
      const member = members[index];
      if (!member) {
        return `
          <div class="ultra-squad-slot is-empty">
            <span class="ultra-slot-avatar" aria-hidden="true">+</span>
            <span class="ultra-slot-copy"><strong>OPEN SLOT</strong><small>AWAITING OPERATOR</small></span>
            <span class="ultra-ready-chip">STANDBY</span>
          </div>`;
      }
      const memberAvatar = AVATARS.find((item) => item.id === member.avatar)?.symbol || '◈';
      const ready = member.ready !== false;
      const isLocal = this._isLocalMember(member);
      const role = member.isHost ? ' · HOST' : '';
      const readyControl = isLocal
        ? `<button type="button" class="ultra-ready-chip is-interactive${ready ? ' is-ready' : ''}" data-ultra-ready="${index}" aria-pressed="${ready}" aria-label="Toggle ready status">${ready ? 'READY' : 'PREP'}</button>`
        : `<span class="ultra-ready-chip${ready ? ' is-ready' : ''}">${ready ? 'READY' : 'PREP'}</span>`;
      return `
        <div class="ultra-squad-slot is-filled">
          <span class="ultra-slot-avatar" aria-hidden="true">${esc(memberAvatar)}</span>
          <span class="ultra-slot-copy"><strong>${esc(member.name || 'OPERATOR')}</strong><small>LV.${Number(member.level) || 50}${esc(role)}</small></span>
          ${readyControl}
        </div>`;
    }).join('');

    return `
      <section class="ultra-lobby" aria-label="Atomic Frontline Ultra tactical command lobby">
        <header class="ultra-command-bar">
          <button type="button" class="ultra-operator-card" data-act="social" aria-label="Open operator profile">
            <span class="ultra-operator-avatar" aria-hidden="true"><i>${esc(avatar)}</i></span>
            <span class="ultra-operator-copy">
              <span class="ultra-operator-name"><strong>${esc(callsign)}</strong><em>${esc(rank)}</em></span>
              <span class="ultra-operator-meta"><b>LV.${level}</b><i>UID ${esc(uid)}</i></span>
              <span class="ultra-level-track" aria-hidden="true"><i style="width:${Math.round(levelInfo.fraction * 100)}%"></i></span>
            </span>
          </button>

          <div class="ultra-brand-lockup" aria-label="Atomic Frontline Ultra">
            <span class="ultra-brand-eyebrow">TACTICAL COMMAND NETWORK</span>
            <strong class="ultra-brand-title">ATOMIC FRONTLINE <b>// ULTRA</b></strong>
            <span class="ultra-brand-rule" aria-hidden="true"><i></i></span>
            <span class="ultra-live-clock"><small>LOCAL</small><strong data-ultra-clock>--:--:--</strong></span>
          </div>

          <div class="ultra-command-right">
            <button type="button" class="ultra-edition-chip" data-act="ultra-store" aria-label="Open Ultra store">
              <b>ULTRA</b><span>₹${ULTRA_PRICE.inr} / $${ULTRA_PRICE.usd}</span>
            </button>
            <div class="ultra-currency-chip is-gold" title="Atomic Frontline Gold">
              <span>AF</span><strong>${esc(gold)}</strong><small>GOLD</small>
            </div>
            <div class="ultra-currency-chip is-ruby" title="Ruby currency">
              <span aria-hidden="true">◆</span><strong>${esc(ruby)}</strong><small>RUBY</small>
            </div>
          </div>
        </header>

        <nav class="ultra-nav-rail" aria-label="Ultra lobby navigation">
          <button type="button" class="ultra-nav-item is-active" aria-current="page">
            <span class="ultra-nav-icon">${ICONS.play}</span><span>PLAY</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="gunsmith">
            <span class="ultra-nav-icon">${ICONS.armory}</span><span>ARMORY</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="social">
            <span class="ultra-nav-icon">${ICONS.friends}</span><span>OPERATORS</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="pass">
            <span class="ultra-nav-icon">${ICONS.pass}</span><span>SEASON</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="events">
            <span class="ultra-nav-icon">${ICONS.trophy}</span><span>EVENTS</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="settings">
            <span class="ultra-nav-icon">${ICONS.settings}</span><span>SETTINGS</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="controls">
            <span class="ultra-nav-icon">${ICONS.crosshair}</span><span>CONTROLS</span>
          </button>
          <button type="button" class="ultra-nav-item" data-act="credits">
            <span class="ultra-nav-icon">${ICONS.rankWings}</span><span>CREDITS</span>
          </button>
        </nav>

        <section class="ultra-stage" aria-label="Match deployment controls">
          <header class="ultra-stage-heading">
            <span class="ultra-heading-index">COMMAND // 01</span>
            <div><h1>PLAY</h1><p>Select an operation, confirm the sector, and deploy your squad.</p></div>
            <span class="ultra-stage-status"><i></i> LOBBY ONLINE</span>
          </header>

          <section class="ultra-mode-section" aria-labelledby="ultraModeHeading">
            <div class="ultra-subheading"><h2 id="ultraModeHeading">OPERATION MODE</h2><span>SELECT ONE</span></div>
            <div class="ultra-mode-carousel" role="list">${modeCards}</div>
          </section>

          <section class="ultra-map-section" aria-labelledby="ultraMapHeading">
            <div class="ultra-subheading"><h2 id="ultraMapHeading">COMBAT SECTOR</h2><span>${LOBBY_CONFIG.maps.length} AVAILABLE</span></div>
            <div class="ultra-map-strip">${mapCards}</div>
          </section>

          <section class="ultra-deployment-panel" aria-labelledby="ultraDeploymentHeading">
            <div class="ultra-deployment-copy">
              <span class="ultra-heading-index" id="ultraDeploymentHeading">DEPLOYMENT</span>
              <div class="ultra-deployment-route">
                <small data-ultra-selected-mode>${esc(selectedMode.name)}</small>
                <i>ON</i>
                <strong data-ultra-selected-map>${esc(selectedMap.name)}</strong>
              </div>
            </div>
            <div class="ultra-weapon-readout">
              <span class="ultra-weapon-silhouette" aria-hidden="true">${WEAPON_SILHOUETTE}</span>
              <span><small>EQUIPPED PRIMARY</small><strong data-ultra-weapon-name>${esc(equipped.name)}</strong><em>${esc(equipped.cls || 'TACTICAL').toUpperCase()}</em></span>
            </div>
            <button type="button" class="ultra-deploy-button" data-act="quickmatch" data-ultra-deploy>
              <span>DEPLOY</span>
              <small data-ultra-deploy-label>${esc(selectedMode.name)} · ${esc(selectedMap.name)}</small>
              <i aria-hidden="true">›</i>
            </button>
          </section>
        </section>

        <aside class="ultra-right-rail" aria-label="Squad, performance, and system status">
          <section class="ultra-side-panel ultra-squad-panel">
            <header class="ultra-side-heading"><div><span>SQUAD</span><small>${members.length} / 4 OPERATORS</small></div><b>${esc(String(game.lobby?.squadSize || members.length || 1).padStart(2, '0'))}</b></header>
            <div class="ultra-squad-slots">${squadSlots}</div>
            <button type="button" class="ultra-secondary-button" data-act="multiplayer">MANAGE SQUAD <span>›</span></button>
          </section>

          <section class="ultra-side-panel ultra-performance-panel">
            <header class="ultra-side-heading"><div><span>PERFORMANCE</span><small>ULTRA RENDER PROFILE</small></div><em>AUTO DETECTED</em></header>
            <div class="ultra-tier-readout"><span>${esc(tierLabel)}</span><small>${esc(hardware.reason || 'Hardware profile verified')}</small></div>
            <dl class="ultra-spec-list">
              <div><dt>GPU</dt><dd title="${esc(hardware.gpu)}">${esc(hardware.gpu)}</dd></div>
              <div><dt>CORE COUNT</dt><dd>${Number(hardware.cores) || 0} THREADS</dd></div>
              <div><dt>SYSTEM RAM</dt><dd>${Number(hardware.memoryGb) || 0} GB</dd></div>
              <div><dt>ACTIVE PRESET</dt><dd>${esc(presetLabel)}</dd></div>
              <div><dt>PHYSICS</dt><dd>${Number(settings.physicsHz) || 60} HZ · ${Number(settings.physicsIterations) || 4} ITER</dd></div>
            </dl>
          </section>

          <section class="ultra-side-panel ultra-system-panel">
            <header class="ultra-side-heading"><div><span>SYSTEM</span><small>ACTIVE COMBAT CONFIG</small></div><i></i></header>
            <dl class="ultra-system-grid">
              <div><dt>QUALITY</dt><dd>${esc(quality)}${settings.qualityAuto ? ' · AUTO' : ''}</dd></div>
              <div><dt>UPSCALING</dt><dd>${esc(upscaling)}</dd></div>
              <div><dt>HD TEXTURES</dt><dd>${esc(textureTier)}</dd></div>
              <div><dt>BOT COUNT</dt><dd>${Number(settings.botCount) || 0}</dd></div>
              <div><dt>DIFFICULTY</dt><dd>${esc(difficulty)}</dd></div>
              <div><dt>FIELD OF VIEW</dt><dd>${Number(settings.fov) || 100}°</dd></div>
            </dl>
            <button type="button" class="ultra-secondary-button" data-act="settings">TUNE SETTINGS <span>›</span></button>
          </section>
        </aside>

        <div class="ultra-tooltip" role="tooltip" aria-hidden="true"></div>
      </section>`;
  }

  bind(root) {
    if (!root) return;
    if (this._boundRoot !== root) {
      this._boundAbort?.abort();
      this._boundAbort = new AbortController();
      this._boundRoot = root;
      const options = { signal: this._boundAbort.signal };

      root.addEventListener('click', (event) => {
        const deploy = event.target.closest('[data-ultra-deploy]');
        if (deploy) {
          event.preventDefault();
          event.stopPropagation();
          this._deploy();
          return;
        }

        const mode = event.target.closest('[data-ultra-mode]');
        if (mode) {
          event.preventDefault();
          event.stopPropagation();
          this._selectMode(mode.dataset.ultraMode);
          this._syncUi(root);
          this.game.audio?.ui?.('click');
          return;
        }

        const map = event.target.closest('[data-ultra-map]');
        if (map) {
          event.preventDefault();
          event.stopPropagation();
          this._selectMap(map.dataset.ultraMap);
          this._syncUi(root);
          this.game.audio?.ui?.('click');
          return;
        }

        const ready = event.target.closest('[data-ultra-ready]');
        if (ready) {
          event.preventDefault();
          event.stopPropagation();
          this._toggleReady(ready.dataset.ultraReady);
          this._syncUi(root);
          this.game.audio?.ui?.('click');
        }
      }, options);

      root.addEventListener('pointerover', (event) => {
        const target = event.target.closest('[data-ultra-tooltip]');
        if (target) this._showTooltip(root, target);
      }, options);

      root.addEventListener('pointermove', (event) => {
        const target = event.target.closest('[data-ultra-tooltip]');
        if (target) this._positionTooltip(root, target);
      }, options);

      root.addEventListener('pointerout', (event) => {
        const target = event.target.closest('[data-ultra-tooltip]');
        const related = event.relatedTarget instanceof Element ? event.relatedTarget.closest('[data-ultra-tooltip]') : null;
        if (target && target !== related) this._hideTooltip(root);
      }, options);

      root.addEventListener('focusin', (event) => {
        const target = event.target.closest('[data-ultra-tooltip]');
        if (target) this._showTooltip(root, target);
      }, options);

      root.addEventListener('focusout', () => this._hideTooltip(root), options);
    }

    this._startClock(root);
    this._syncUi(root);
  }

  _getParty() {
    const realParty = this.game.multiplayer?.currentParty;
    if (realParty?.members?.length) return realParty;

    const callsign = this.menu.operatorProfile?.name || this.game.lobby?.operatorName || 'GUEST OPERATOR';
    return {
      id: 'SOLO',
      hostId: 'LOCAL_HOST',
      maxSize: 4,
      members: [{
        id: this.menu.authUser?.uid || 'guest',
        name: callsign,
        level: getLevelInfo(this.menu.s.career?.xp).level,
        avatar: this.menu.operatorProfile?.avatar,
        weapon: this.menu.s.loadout?.primary || 'm4',
        ready: this._localReady,
        isHost: true,
      }],
    };
  }

  _isLocalMember(member) {
    if (!member) return false;
    const multiplayerId = this.game.multiplayer?.id;
    const authUid = this.menu.authUser?.uid;
    const playerName = this.game.lobby?.operatorName || this.menu.operatorProfile?.name;
    return !!(
      (multiplayerId && member.id === multiplayerId)
      || (authUid && member.id === authUid)
      || (playerName && member.name?.toLowerCase() === playerName.toLowerCase())
    );
  }

  _getBattleRoyaleModeKey() {
    const lobbySize = Number(this.game.lobby?.squadSize) || 4;
    const partySize = Number(this.game.multiplayer?.currentParty?.maxSize) || 4;
    const size = Math.max(1, Math.min(4, Math.max(lobbySize, partySize)));
    if (size === 2) return 'br-duo';
    if (size === 1) return 'br-solo';
    return 'br-squad';
  }

  _getModeDefinition(key) {
    if (String(key).startsWith('br-')) {
      return MODE_DEFINITIONS.find((mode) => mode.battleRoyale) || MODE_DEFINITIONS[0];
    }
    return MODE_DEFINITIONS.find((mode) => mode.key === key) || MODE_DEFINITIONS[0];
  }

  _isModeSelected(key) {
    if (String(key).startsWith('br-')) return String(this.selectedMode).startsWith('br-');
    return this.selectedMode === key;
  }

  _selectMode(key) {
    if (!key) return;
    this.selectedMode = key;
    const mode = this._getModeDefinition(key);
    this.selectedMap = mode.battleRoyale ? 'ashfall' : 'dockyard';
    this.game.selectedMap = this.selectedMap;
  }

  _selectMap(key) {
    if (!LOBBY_CONFIG.maps.some((map) => map.id === key)) return;
    this.selectedMap = key;
    this.game.selectedMap = key;
    if ((key === 'ashfall' || key === 'airdrop') && !String(this.selectedMode).startsWith('br-')) {
      this.selectedMode = this._getBattleRoyaleModeKey();
    } else if (key === 'dockyard' && String(this.selectedMode).startsWith('br-')) {
      this.selectedMode = 'strike-squad';
    }
  }

  _toggleReady(index) {
    const party = this.game.multiplayer?.currentParty;
    const member = party?.members?.[Number(index)];
    this._localReady = !this._localReady;
    if (member && this._isLocalMember(member)) member.ready = this._localReady;
  }

  _syncUi(root) {
    if (!root) return;
    root.querySelectorAll('[data-ultra-mode]').forEach((button) => {
      const selected = this._isModeSelected(button.dataset.ultraMode);
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    root.querySelectorAll('[data-ultra-map]').forEach((button) => {
      const selected = button.dataset.ultraMap === this.selectedMap;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      const state = button.querySelector('.ultra-map-state');
      if (state) state.textContent = selected ? 'ACTIVE' : 'SELECT';
    });

    const mode = this._getModeDefinition(this.selectedMode);
    const map = LOBBY_CONFIG.maps.find((item) => item.id === this.selectedMap) || LOBBY_CONFIG.maps[0];
    const modeText = root.querySelector('[data-ultra-selected-mode]');
    const mapText = root.querySelector('[data-ultra-selected-map]');
    const deployText = root.querySelector('[data-ultra-deploy-label]');
    if (modeText) modeText.textContent = mode.name;
    if (mapText) mapText.textContent = map.name;
    if (deployText) deployText.textContent = `${mode.name} · ${map.name}`;

    const party = this.game.multiplayer?.currentParty;
    root.querySelectorAll('[data-ultra-ready]').forEach((button) => {
      const member = party?.members?.[Number(button.dataset.ultraReady)];
      const ready = member ? member.ready !== false : this._localReady;
      button.classList.toggle('is-ready', ready);
      button.setAttribute('aria-pressed', String(ready));
      button.textContent = ready ? 'READY' : 'PREP';
    });

    const weapon = WEAPONS[this.menu.s.loadout?.primary] || { name: 'AR-7 RANGER', cls: 'ASSAULT RIFLE' };
    const weaponText = root.querySelector('[data-ultra-weapon-name]');
    if (weaponText) weaponText.textContent = weapon.name;
  }

  _startClock(root) {
    if (this._clockTimer) clearInterval(this._clockTimer);
    const update = () => {
      const clock = root.querySelector('[data-ultra-clock]');
      if (!clock) {
        clearInterval(this._clockTimer);
        this._clockTimer = null;
        return;
      }
      const now = new Date();
      clock.textContent = now.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
    };
    update();
    this._clockTimer = setInterval(update, 1000);
  }

  _showTooltip(root, target) {
    const tooltip = root.querySelector('.ultra-tooltip');
    if (!tooltip) return;
    tooltip.textContent = target.dataset.ultraTooltip || '';
    tooltip.setAttribute('aria-hidden', 'false');
    tooltip.classList.add('is-visible');
    this._positionTooltip(root, target);
  }

  _positionTooltip(root, target) {
    const tooltip = root.querySelector('.ultra-tooltip');
    if (!tooltip) return;
    const rect = target.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
    tooltip.style.width = `${width}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.min(window.innerHeight - 72, rect.bottom + 10)}px`;
  }

  _hideTooltip(root) {
    const tooltip = root.querySelector('.ultra-tooltip');
    if (!tooltip) return;
    tooltip.classList.remove('is-visible');
    tooltip.setAttribute('aria-hidden', 'true');
  }

  _deploy() {
    if (this._deploying) return;
    this._deploying = true;
    const game = this.game;
    game.selectedMap = this.selectedMap;
    this.menu.close();
    game.startMatch(this.selectedMode, this.selectedMap);
    if (!game.input?.touchActive) game.input?.lock?.();
  }
}
