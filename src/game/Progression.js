import * as THREE from 'three';

const SAVE_PREFIX = 'atomicfrontline.progression.v1.';
const KILL_RUBY = 15;
const HEADSHOT_RUBY = 5;
const DAILY_KILL_CAP = 300;
export const EVENT_SKINS = {
  redline_ak: {
    id: 'redline_ak', weapon: 'ak', weaponName: 'KR-47 Redline', name: 'Redline Protocol', rarity: 'EPIC',
    perk: '4% lower vertical and horizontal recoil', color: '#e2573d',
  },
  longwatch_awm: {
    id: 'longwatch_awm', weapon: 'awm', weaponName: 'WM-338 Apex', name: 'Longwatch', rarity: 'EPIC',
    perk: '6% faster aim-down-sight transition', color: '#72b6c7',
  },
  ironveil_ak: {
    id: 'ironveil_ak', weapon: 'ak', weaponName: 'KR-47', name: 'Ironveil', rarity: 'ELITE',
    perk: '4% faster reload cycle', color: '#c49b55',
  },
  solar_flare_m4: {
    id: 'solar_flare_m4', weapon: 'm4', weaponName: 'M4A1', name: 'Solar Flare Titanium', rarity: 'EPIC',
    perk: '5% faster tactical reload · anodized titanium alloy', color: '#f59e0b',
  },
  cryo_alloy_mp5: {
    id: 'cryo_alloy_mp5', weapon: 'mp5', weaponName: 'MP5', name: 'Cryo Alloy', rarity: 'ELITE',
    perk: '5% tighter sustained spread · brushed cryo steel', color: '#38bdf8',
  },
};

export const EVENT_OUTFITS = {
  nightglass_recon: {
    id: 'nightglass_recon', name: 'Nightglass Recon', rarity: 'ELITE',
    perk: 'Original slate field uniform · cosmetic', color: '#71818a',
  },
};

export const EVENT_COSMETICS = {
  steelwall_banner: { id: 'steelwall_banner', type: 'banner', name: 'Steelwall Insignia', rarity: 'ELITE', color: '#9daab0' },
  solar_flare_banner: { id: 'solar_flare_banner', type: 'banner', name: 'Solar Flare Standard', rarity: 'EPIC', color: '#f59e0b' },
  lastlight_emote: { id: 'lastlight_emote', type: 'emote', name: 'Last Light Salute', rarity: 'ELITE', color: '#c3a36a' },
};

export const EVENT_MISSIONS = [
  { id: 'daily-contact', eventId: 'tactical-challenge', category: 'daily', title: 'CONTACT REPORT', description: 'Eliminate 3 enemy operators in any match.', metric: 'kills', target: 3, tokens: 1 },
  { id: 'weekly-victories', eventId: 'weekly-mission', category: 'weekly', title: 'HOLD THE LINE', description: 'Win 2 matches this week.', metric: 'wins', target: 2, tokens: 3 },
  { id: 'solar-flare-surge', eventId: 'operation-solar-flare', category: 'weekly', title: 'SOLAR FLARE SURGE', description: 'Eliminate 8 enemy operators to unlock Solar Flare Titanium, Cryo Alloy & Solar Flare Banner.', metric: 'kills', target: 8, tokens: 4 },
  { id: 'shadow-strike', eventId: 'operation-shadow-strike', category: 'operations', title: 'SHADOW STRIKE', description: 'Record 15 eliminations before the operation closes.', metric: 'kills', target: 15, tokens: 5 },
];

export const EVENT_WHEEL_SECTORS = [
  { type: 'skin', id: 'ironveil_ak', label: 'IRONVEIL' },
  { type: 'ruby', amount: 75, label: '75 RUBY' },
  { type: 'skin', id: 'redline_ak', label: 'REDLINE' },
  { type: 'ruby', amount: 125, label: '125 RUBY' },
  { type: 'outfit', id: 'nightglass_recon', label: 'NIGHTGLASS' },
  { type: 'ruby', amount: 50, label: '50 RUBY' },
  { type: 'skin', id: 'longwatch_awm', label: 'LONGWATCH' },
  { type: 'cosmetic', id: 'steelwall_banner', label: 'BANNER' },
  { type: 'cosmetic', id: 'lastlight_emote', label: 'SALUTE' },
  { type: 'ruby', amount: 250, label: '250 RUBY' },
];

export const EVENT_SPIN_COST = 3;
const EVENT_SEASON_MS = 14 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Elite Pass (season track). One season = EVENT_SEASON_MS, shared with the
// event calendar, so the wheel and the pass roll over together. Rewards reuse
// the same grant helpers as the wheel, so duplicates convert to Ruby the same
// way and nothing new has to be equipped anywhere else.
// ---------------------------------------------------------------------------
export const PASS_TIERS = 30;
export const PASS_TIER_XP = 50;        // XP needed per tier
export const PASS_PREMIUM_COST = 500;  // Ruby to upgrade the current season

/**
 * Reward tables, index 0 = tier 1. Every entry is `{ free, premium }`; a
 * reward is `{ type: 'ruby' | 'tokens', amount }` or
 * `{ type: 'skin' | 'outfit' | 'cosmetic', id }`. Cosmetic ids must exist in
 * EVENT_SKINS / EVENT_OUTFITS / EVENT_COSMETICS — the grant helpers fall back
 * to Ruby for anything unknown, but the UI labels would then lie.
 */
export const PASS_REWARDS = [
  /*  1 */ { free: { type: 'ruby', amount: 25 }, premium: { type: 'ruby', amount: 50 } },
  /*  2 */ { free: { type: 'tokens', amount: 1 }, premium: { type: 'tokens', amount: 2 } },
  /*  3 */ { free: { type: 'ruby', amount: 30 }, premium: { type: 'ruby', amount: 75 } },
  /*  4 */ { free: { type: 'ruby', amount: 40 }, premium: { type: 'ruby', amount: 100 } },
  /*  5 */ { free: { type: 'cosmetic', id: 'steelwall_banner' }, premium: { type: 'ruby', amount: 125 } },
  /*  6 */ { free: { type: 'tokens', amount: 1 }, premium: { type: 'tokens', amount: 3 } },
  /*  7 */ { free: { type: 'ruby', amount: 50 }, premium: { type: 'cosmetic', id: 'lastlight_emote' } },
  /*  8 */ { free: { type: 'ruby', amount: 60 }, premium: { type: 'ruby', amount: 150 } },
  /*  9 */ { free: { type: 'tokens', amount: 2 }, premium: { type: 'tokens', amount: 4 } },
  /* 10 */ { free: { type: 'ruby', amount: 75 }, premium: { type: 'skin', id: 'ironveil_ak' } },
  /* 11 */ { free: { type: 'ruby', amount: 50 }, premium: { type: 'ruby', amount: 175 } },
  /* 12 */ { free: { type: 'tokens', amount: 1 }, premium: { type: 'tokens', amount: 3 } },
  /* 13 */ { free: { type: 'ruby', amount: 60 }, premium: { type: 'ruby', amount: 200 } },
  /* 14 */ { free: { type: 'ruby', amount: 75 }, premium: { type: 'ruby', amount: 225 } },
  /* 15 */ { free: { type: 'cosmetic', id: 'lastlight_emote' }, premium: { type: 'tokens', amount: 5 } },
  /* 16 */ { free: { type: 'tokens', amount: 2 }, premium: { type: 'ruby', amount: 250 } },
  /* 17 */ { free: { type: 'ruby', amount: 75 }, premium: { type: 'cosmetic', id: 'steelwall_banner' } },
  /* 18 */ { free: { type: 'ruby', amount: 90 }, premium: { type: 'ruby', amount: 275 } },
  /* 19 */ { free: { type: 'tokens', amount: 2 }, premium: { type: 'tokens', amount: 5 } },
  /* 20 */ { free: { type: 'ruby', amount: 100 }, premium: { type: 'skin', id: 'longwatch_awm' } },
  /* 21 */ { free: { type: 'ruby', amount: 75 }, premium: { type: 'ruby', amount: 300 } },
  /* 22 */ { free: { type: 'tokens', amount: 2 }, premium: { type: 'tokens', amount: 6 } },
  /* 23 */ { free: { type: 'ruby', amount: 90 }, premium: { type: 'ruby', amount: 350 } },
  /* 24 */ { free: { type: 'ruby', amount: 100 }, premium: { type: 'ruby', amount: 400 } },
  /* 25 */ { free: { type: 'tokens', amount: 3 }, premium: { type: 'outfit', id: 'nightglass_recon' } },
  /* 26 */ { free: { type: 'ruby', amount: 100 }, premium: { type: 'ruby', amount: 450 } },
  /* 27 */ { free: { type: 'tokens', amount: 3 }, premium: { type: 'tokens', amount: 8 } },
  /* 28 */ { free: { type: 'ruby', amount: 125 }, premium: { type: 'ruby', amount: 500 } },
  /* 29 */ { free: { type: 'tokens', amount: 4 }, premium: { type: 'tokens', amount: 10 } },
  /* 30 */ { free: { type: 'ruby', amount: 150 }, premium: { type: 'skin', id: 'redline_ak' } },
];

const PASS_SEASON_NAME = 'OPERATION NIGHTGLASS';

export function applyWeaponSkin(root, id) {
  const skin = EVENT_SKINS[id];
  if (!root || !skin) return;
  const tint = new THREE.Color(skin.color);
  root.traverse((object) => {
    if (!object.isMesh || /glass|lens|scope/i.test(object.name)) return;
    const tintMaterial = (source) => {
      if (!source?.color || source.transparent) return source;
      const material = source.clone();
      material.color = source.color.clone().lerp(tint, 0.24);
      if (material.emissive) {
        material.emissive = material.emissive.clone().lerp(tint, 0.08);
        material.emissiveIntensity = Math.max(material.emissiveIntensity || 0, 0.06);
      }
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(tintMaterial) : tintMaterial(object.material);
  });
}

const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
const yesterdayKey = (date = new Date()) => {
  const previous = new Date(date);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return dayKey(previous);
};
const weekKey = (date = new Date()) => {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return dayKey(monday);
};

function freshState() {
  return {
    ruby: 250,
    gold: 25000,
    ownedSkins: [],
    equippedSkins: {},
    ownedOutfits: [],
    equippedOutfit: null,
    loginStreak: 0,
    lastLogin: '',
    lastFreeSpin: '',
    pity: 0,
    killDay: '',
    rubyFromKillsToday: 0,
    lastLoginReward: null,
    totalSpins: 0,
    totalMatches: 0,
    totalScore: 0,
    eventTokens: 0,
    starterTokensGranted: false,
    walletSeeded: false,
    ownedCosmetics: [],
    equippedCosmetics: {},
    eventMissions: Object.fromEntries(EVENT_MISSIONS.map((mission) => [mission.id, { progress: 0, claimed: false }])),
    eventDailyKey: '',
    eventWeeklyKey: '',
    eventSeasonStart: 0,
    passTier: 0,
    passXp: 0,
    passSeason: 1,
    passPremium: false,
    passClaimed: [],
  };
}

function cleanState(value) {
  const state = freshState();
  if (!value || typeof value !== 'object') return state;
  state.ruby = Math.max(250, Math.floor(Number(value.ruby) || 0));
  state.gold = Math.max(0, Math.floor(Number(value.gold) !== undefined && !isNaN(Number(value.gold)) ? Number(value.gold) : 25000));
  state.ownedSkins = Array.isArray(value.ownedSkins) ? [...new Set(value.ownedSkins.filter((id) => EVENT_SKINS[id]))] : [];
  state.ownedOutfits = Array.isArray(value.ownedOutfits) ? [...new Set(value.ownedOutfits.filter((id) => EVENT_OUTFITS[id]))] : [];
  state.equippedOutfit = state.ownedOutfits.includes(value.equippedOutfit) ? value.equippedOutfit : null;
  state.equippedSkins = {};
  for (const skin of Object.values(EVENT_SKINS)) {
    if (state.ownedSkins.includes(skin.id) && value.equippedSkins?.[skin.weapon] === skin.id) state.equippedSkins[skin.weapon] = skin.id;
  }
  state.loginStreak = Math.max(0, Math.min(7, Math.floor(Number(value.loginStreak) || 0)));
  state.lastLogin = typeof value.lastLogin === 'string' ? value.lastLogin : '';
  state.lastFreeSpin = typeof value.lastFreeSpin === 'string' ? value.lastFreeSpin : '';
  state.pity = Math.max(0, Math.min(9, Math.floor(Number(value.pity) || 0)));
  state.killDay = typeof value.killDay === 'string' ? value.killDay : '';
  state.rubyFromKillsToday = Math.max(0, Math.floor(Number(value.rubyFromKillsToday) || 0));
  state.lastLoginReward = value.lastLoginReward && typeof value.lastLoginReward === 'object' ? value.lastLoginReward : null;
  state.totalSpins = Math.max(0, Math.floor(Number(value.totalSpins) || 0));
  state.totalMatches = Math.max(0, Math.floor(Number(value.totalMatches) || 0));
  state.totalScore = Math.max(0, Math.floor(Number(value.totalScore) || 0));
  // Event tokens are SPENT (a spin costs EVENT_SPIN_COST). The balance must be allowed to reach 0,
  // otherwise reloading the page silently refills it and the mission grind becomes pointless.
  // New players get their starter grant from the profile bootstrap, not from a floor here.
  state.eventTokens = Math.max(0, Math.floor(Number(value.eventTokens) || 0));
  state.starterTokensGranted = value.starterTokensGranted === true;
  state.walletSeeded = value.walletSeeded === true;
  state.ownedCosmetics = Array.isArray(value.ownedCosmetics) ? [...new Set(value.ownedCosmetics.filter((id) => EVENT_COSMETICS[id]))] : [];
  state.equippedCosmetics = {};
  for (const cosmetic of Object.values(EVENT_COSMETICS)) {
    if (state.ownedCosmetics.includes(cosmetic.id) && value.equippedCosmetics?.[cosmetic.type] === cosmetic.id) state.equippedCosmetics[cosmetic.type] = cosmetic.id;
  }
  state.eventMissions = {};
  for (const mission of EVENT_MISSIONS) {
    const old = value.eventMissions?.[mission.id];
    state.eventMissions[mission.id] = { progress: Math.max(0, Math.min(mission.target, Math.floor(Number(old?.progress) || 0))), claimed: old?.claimed === true };
  }
  state.eventDailyKey = typeof value.eventDailyKey === 'string' ? value.eventDailyKey : '';
  state.eventWeeklyKey = typeof value.eventWeeklyKey === 'string' ? value.eventWeeklyKey : '';
  state.eventSeasonStart = Math.max(0, Number(value.eventSeasonStart) || 0);
  // Elite Pass. Claimed keys are "tier:track"; anything malformed is dropped so a corrupted save
  // can never make a tier permanently unclaimable.
  state.passTier = Math.max(0, Math.min(PASS_TIERS, Math.floor(Number(value.passTier) || 0)));
  state.passXp = Math.max(0, Math.min(PASS_TIER_XP - 1, Math.floor(Number(value.passXp) || 0)));
  state.passSeason = Math.max(1, Math.floor(Number(value.passSeason) || 1));
  state.passPremium = value.passPremium === true;
  state.passClaimed = Array.isArray(value.passClaimed)
    ? [...new Set(value.passClaimed.filter((key) => {
        const [tier, track] = String(key).split(':');
        return tier >= 1 && tier <= PASS_TIERS && (track === 'free' || track === 'premium');
      }))]
    : [];
  return state;
}

/** Local, account-scoped rewards. Online match rewards are intentionally not granted client-side. */
export class Progression {
  constructor(game) {
    this.game = game;
    this.accountId = 'guest';
    this.data = this._load(this.accountId);
    this.refreshEventPeriods();
  }

  _key(accountId) { return `${SAVE_PREFIX}${accountId}`; }

  _load(accountId) {
    try { return cleanState(JSON.parse(localStorage.getItem(this._key(accountId)) || 'null')); }
    catch { return freshState(); }
  }

  _save() {
    try { localStorage.setItem(this._key(this.accountId), JSON.stringify(this.data)); }
    catch (error) { console.warn('Could not save local event progress:', error); }
  }

  setAccount(accountId = 'guest') {
    this.accountId = String(accountId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    this.data = this._load(this.accountId);
    this.refreshEventPeriods();
    // The daily requisition is NOT granted here. It used to be, which made the Events tab's
    // CLAIM button permanently disabled ("already claimed") and handed guests their reward with
    // no toast at all. The player now claims it from the Events tab, where the reward is announced.
    return null;
  }

  refreshEventPeriods(now = Date.now()) {
    let changed = false;
    // A completed-but-unclaimed objective must survive the period rollover. Resetting it wiped the
    // player's reward with no warning: finish the daily mission at 23:59 and do not press CLAIM
    // before midnight, and the objective (and its token) were gone.
    const roll = (mission) => {
      if (!mission) return;
      if (mission.claimed || mission.progress < mission.target) {
        mission.progress = 0;
        mission.claimed = false;
        changed = true;
      }
    };
    if (!this.data.eventSeasonStart) { this.data.eventSeasonStart = now; changed = true; }
    else if (now >= this.data.eventSeasonStart + EVENT_SEASON_MS) {
      this.data.eventSeasonStart += Math.floor((now - this.data.eventSeasonStart) / EVENT_SEASON_MS) * EVENT_SEASON_MS;
      roll(this.data.eventMissions['shadow-strike']);
      // The Elite Pass is season-scoped: the track, the claimed rewards and the premium upgrade all
      // reset so the next season can be earned (and upgraded) again. The season number is a real
      // counter — deriving it from epoch windows produced nonsense like "SEASON 1466".
      this.data.passTier = 0;
      this.data.passXp = 0;
      this.data.passSeason = (this.data.passSeason || 1) + 1;
      this.data.passPremium = false;
      this.data.passClaimed = [];
      changed = true;
    }
    const today = dayKey(new Date(now));
    if (this.data.eventDailyKey !== today) {
      this.data.eventDailyKey = today;
      roll(this.data.eventMissions['daily-contact']);
    }
    const week = weekKey(new Date(now));
    if (this.data.eventWeeklyKey !== week) {
      this.data.eventWeeklyKey = week;
      roll(this.data.eventMissions['weekly-victories']);
      roll(this.data.eventMissions['solar-flare-surge']);
    }
    if (changed) this._save();
    return { seasonEndsAt: this.data.eventSeasonStart + EVENT_SEASON_MS, nextDailyAt: Date.parse(`${today}T00:00:00.000Z`) + 86400000, nextWeeklyAt: Date.parse(`${week}T00:00:00.000Z`) + 7 * 86400000 };
  }

  /** Streak day (1-7) shown for today's Daily Check-In card and claim button, matching recordDailyLogin(). */
  nextLoginDay(date = new Date()) {
    const today = dayKey(date);
    if (this.data.lastLogin === today) return this.data.loginStreak || 1;
    if (this.data.lastLogin === yesterdayKey(date)) return (this.data.loginStreak % 7) + 1;
    return 1;
  }

  canClaimDailyLogin(date = new Date()) {
    const today = dayKey(date);
    return this.data.lastLogin !== today;
  }

  claimDailyLogin(date = new Date()) {
    const today = dayKey(date);
    if (this.data.lastLogin === today) {
      return { error: 'Today’s login requisition has already been claimed.', streak: this.data.loginStreak };
    }
    const reward = this.recordDailyLogin(date);
    return { reward, streak: this.data.loginStreak, ruby: this.data.ruby };
  }

  recordDailyLogin(date = new Date()) {
    const today = dayKey(date);
    if (this.data.lastLogin === today) return null;
    this.data.loginStreak = this.data.lastLogin === yesterdayKey(date) ? (this.data.loginStreak % 7) + 1 : 1;
    this.data.lastLogin = today;
    this.data.lastLoginReward = this._grantLoginReward(this.data.loginStreak);
    this._save();
    return this.data.lastLoginReward;
  }

  _grantRuby(amount) {
    this.data.ruby += amount;
    return { type: 'ruby', amount };
  }

  grantRuby(amount) {
    this.data.ruby = (this.data.ruby || 0) + Math.max(0, Math.floor(Number(amount) || 0));
    this._save();
    return this.data.ruby;
  }

  _grantSkin(id) {
    const skin = EVENT_SKINS[id];
    if (this.data.ownedSkins.includes(id)) return { ...this._grantRuby(500), duplicate: id };
    this.data.ownedSkins.push(id);
    if (!this.data.equippedSkins[skin.weapon]) this.data.equippedSkins[skin.weapon] = id;
    return { type: 'skin', id };
  }

  _grantOutfit(id) {
    const outfit = EVENT_OUTFITS[id];
    if (!outfit) return this._grantRuby(250);
    if (this.data.ownedOutfits.includes(id)) return { ...this._grantRuby(500), duplicate: id };
    this.data.ownedOutfits.push(id);
    if (!this.data.equippedOutfit) this.data.equippedOutfit = id;
    return { type: 'outfit', id };
  }

  _grantLoginReward(day) {
    if (day === 1) return this._grantSkin('redline_ak');
    if (day === 2) return this._grantRuby(100);
    if (day === 3) return this._grantRuby(150);
    if (day === 4) return this._grantRuby(200);
    if (day === 5) return this._grantRuby(250);
    if (day === 6) return this._grantRuby(350);
    return this._grantSkin('longwatch_awm');
  }

  awardKill(headshot = false) {
    const today = dayKey();
    if (this.data.killDay !== today) {
      this.data.killDay = today;
      this.data.rubyFromKillsToday = 0;
    }
    const amount = Math.min(KILL_RUBY + (headshot ? HEADSHOT_RUBY : 0), DAILY_KILL_CAP - this.data.rubyFromKillsToday);
    if (amount <= 0) return 0;
    this.data.ruby += amount;
    this.data.rubyFromKillsToday += amount;
    this._save();
    return amount;
  }

  mission(id) {
    this.refreshEventPeriods();
    const def = EVENT_MISSIONS.find((mission) => mission.id === id);
    return def ? { ...def, ...(this.data.eventMissions[id] || { progress: 0, claimed: false }) } : null;
  }

  recordMatch({ kills = 0, score = 0, won = false } = {}) {
    this.refreshEventPeriods();
    kills = Math.max(0, Math.floor(Number(kills) || 0));
    const add = (id, amount) => {
      const state = this.data.eventMissions[id];
      const def = EVENT_MISSIONS.find((mission) => mission.id === id);
      state.progress = Math.min(def.target, state.progress + amount);
    };
    add('daily-contact', kills);
    add('solar-flare-surge', kills);
    add('shadow-strike', kills);
    if (won) add('weekly-victories', 1);
    this.data.totalMatches++;
    const ruby = 25 + (won ? 25 : 0);
    this.data.ruby += ruby;
    this.data.totalScore = (this.data.totalScore || 0) + Math.max(0, Math.floor(Number(score) || 0));
    // Elite Pass XP: every match progresses the season track (base + win bonus + kills, kill part capped
    // so a 30-kill Bot-mode blowout cannot leap half the track in one match).
    const passXp = 10 + (won ? 10 : 0) + Math.min(20, kills * 2);
    const pass = this.addPassXp(passXp);
    this._save();
    return { ruby, passXp, pass };
  }

  claimMission(id) {
    const mission = this.mission(id);
    if (!mission || mission.claimed || mission.progress < mission.target) return { error: 'Complete the objective before claiming its reward.' };
    this.data.eventMissions[id].claimed = true;
    this.data.eventTokens += mission.tokens;
    const bonusItems = [];
    if (id === 'solar-flare-surge') {
      bonusItems.push(this._grantSkin('solar_flare_m4'));
      bonusItems.push(this._grantSkin('cryo_alloy_mp5'));
      bonusItems.push(this._grantCosmetic('solar_flare_banner'));
    }
    this._save();
    return { tokens: mission.tokens, balance: this.data.eventTokens, bonusItems };
  }

  // ---------------------------------------------------------------- Elite Pass
  /** Snapshot for the pass UI: tier, XP, season window and everything already claimed. */
  passInfo() {
    return {
      tier: this.data.passTier,
      xp: this.data.passXp,
      need: PASS_TIER_XP,
      tiers: PASS_TIERS,
      premium: this.data.passPremium,
      premiumCost: PASS_PREMIUM_COST,
      claimed: [...this.data.passClaimed],
      seasonName: PASS_SEASON_NAME,
      seasonNumber: this.data.passSeason || 1,
      seasonEndsAt: this.data.eventSeasonStart + EVENT_SEASON_MS,
    };
  }

  /** Add pass XP and tier up. Overflow beyond the final tier is capped, not banked. */
  addPassXp(amount) {
    amount = Math.max(0, Math.floor(Number(amount) || 0));
    if (!amount) return { tier: this.data.passTier, tiered: 0 };
    this.data.passXp += amount;
    let tiered = 0;
    while (this.data.passTier < PASS_TIERS && this.data.passXp >= PASS_TIER_XP) {
      this.data.passXp -= PASS_TIER_XP;
      this.data.passTier++;
      tiered++;
    }
    if (this.data.passTier >= PASS_TIERS) this.data.passXp = Math.min(this.data.passXp, PASS_TIER_XP - 1);
    this._save();
    return { tier: this.data.passTier, tiered };
  }

  /** Claim one reward cell. Free cells are always claimable once the tier is reached; premium cells need the upgrade. */
  claimPassReward(tier, track) {
    tier = Math.floor(Number(tier) || 0);
    track = track === 'premium' ? 'premium' : 'free';
    if (tier < 1 || tier > PASS_TIERS) return { error: 'Invalid pass tier.' };
    if (tier > this.data.passTier) return { error: 'Reach that pass tier first.' };
    if (track === 'premium' && !this.data.passPremium) return { error: 'Upgrade to the Premium Elite Pass first.' };
    const key = `${tier}:${track}`;
    if (this.data.passClaimed.includes(key)) return { error: 'Already claimed.' };
    const reward = PASS_REWARDS[tier - 1]?.[track];
    if (!reward) return { error: 'No reward at this tier.' };
    this.data.passClaimed.push(key);
    const prize = this._grantPassReward(reward);
    this._save();
    return { prize, tier, track };
  }

  _grantPassReward(reward) {
    if (!reward) return this._grantRuby(50);
    if (reward.type === 'ruby') return this._grantRuby(reward.amount);
    if (reward.type === 'tokens') {
      this.data.eventTokens += reward.amount;
      return { type: 'tokens', amount: reward.amount };
    }
    if (reward.type === 'skin') return this._grantSkin(reward.id);
    if (reward.type === 'outfit') return this._grantOutfit(reward.id);
    if (reward.type === 'cosmetic') return this._grantCosmetic(reward.id);
    return this._grantRuby(50);
  }

  /** Upgrade the current season to the Premium track, paid in Ruby. Resets with the season. */
  buyPremiumPass() {
    if (this.data.passPremium) return { error: 'The Premium Elite Pass is already active for this season.' };
    if (this.data.ruby < PASS_PREMIUM_COST) return { error: `Not enough Ruby — the Premium Pass costs ${PASS_PREMIUM_COST}.` };
    this.data.ruby -= PASS_PREMIUM_COST;
    this.data.passPremium = true;
    this._save();
    return { premium: true, ruby: this.data.ruby };
  }

  _grantCosmetic(id) {
    const cosmetic = EVENT_COSMETICS[id];
    if (!cosmetic) return this._grantRuby(100);
    if (this.data.ownedCosmetics.includes(id)) return { ...this._grantRuby(300), duplicate: id };
    this.data.ownedCosmetics.push(id);
    if (!this.data.equippedCosmetics[cosmetic.type]) this.data.equippedCosmetics[cosmetic.type] = id;
    return { type: 'cosmetic', id };
  }

  /**
   * True while at least one cosmetic on the wheel is still unowned. When it is false there is
   * nothing left for the Lucky Meter to guarantee, and the counter must not stay pinned at 7/7
   * advertising a guarantee that can never be cashed in.
   */
  cosmeticsRemaining() {
    return EVENT_WHEEL_SECTORS.some((sector) => {
      if (!['skin', 'outfit', 'cosmetic'].includes(sector.type)) return false;
      return sector.type === 'skin' ? !this.data.ownedSkins.includes(sector.id)
        : sector.type === 'outfit' ? !this.data.ownedOutfits.includes(sector.id)
          : !this.data.ownedCosmetics.includes(sector.id);
    });
  }

  spin(random = Math.random) {
    this.refreshEventPeriods();
    if (this.data.eventTokens < EVENT_SPIN_COST) return { error: `Earn ${EVENT_SPIN_COST} event tokens before spinning.` };

    this.data.eventTokens -= EVENT_SPIN_COST;
    const cosmeticsRemain = this.cosmeticsRemaining();
    const guaranteed = this.data.pity >= 7 && cosmeticsRemain;
    const eligible = EVENT_WHEEL_SECTORS.map((sector, index) => ({ sector, index })).filter(({ sector }) => {
      if (!guaranteed) return true;
      if (sector.type === 'skin') return !this.data.ownedSkins.includes(sector.id);
      if (sector.type === 'outfit') return !this.data.ownedOutfits.includes(sector.id);
      if (sector.type === 'cosmetic') return !this.data.ownedCosmetics.includes(sector.id);
      return false;
    });
    // A bad RNG (NaN, negative, or a stubbed server draw) used to index past the end of `eligible`
    // and throw a TypeError AFTER the token deduction but BEFORE _save(): the player lost 3 tokens,
    // got no prize and no feedback, and the click handler died with an unhandled rejection.
    const raw = Number(random());
    const roll = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
    const selected = eligible[Math.min(eligible.length - 1, Math.floor(roll * eligible.length))] || eligible[0];
    if (!selected) {
      // Nothing to award: give the tokens back so the spin is never charged for nothing.
      this.data.eventTokens += EVENT_SPIN_COST;
      this._save();
      return { error: 'The Lucky Royale wheel is unavailable right now.', eventTokens: this.data.eventTokens };
    }
    const { sector, index: sectorIndex } = selected;
    let prize;
    if (sector.type === 'skin') prize = this._grantSkin(sector.id);
    else if (sector.type === 'outfit') prize = this._grantOutfit(sector.id);
    else if (sector.type === 'cosmetic') prize = this._grantCosmetic(sector.id);
    else prize = this._grantRuby(sector.amount);

    const cosmeticWon = ['skin', 'outfit', 'cosmetic'].includes(prize.type);
    // Once every cosmetic is owned the guarantee can never be honoured, so the meter resets instead
    // of sitting at 7/7 forever.
    this.data.pity = cosmeticWon || !cosmeticsRemain ? 0 : Math.min(7, this.data.pity + 1);
    this.data.totalSpins++;
    this._save();
    return { prize, sectorIndex, eventTokens: this.data.eventTokens, ruby: this.data.ruby, pity: this.data.pity };
  }

  /**
   * Merge the cloud profile into the local wallet.
   *
   * The server never writes `ruby` / `pity` back — `firestore.rules` forbids those fields on
   * `/players/{uid}` and no callable updates them — so `cloudProfile.ruby` is the untouched 1000
   * from profile creation and `cloudProfile.pity` is always 0. Copying them over the local state
   * therefore wiped every Ruby the player had earned, reset the Lucky Meter and (via
   * `equippedOutfit`, which the cloud never sets) unequipped the outfit on every sign-in.
   *
   * The local wallet is the source of truth; the cloud only seeds a brand-new account, once.
   */
  adoptCloudWallet(cloudProfile = {}) {
    if (!cloudProfile || typeof cloudProfile !== 'object') return;
    const cloudRuby = Math.max(0, Math.floor(Number(cloudProfile.ruby) || 0));
    if (!this.data.walletSeeded) {
      this.data.ruby = Math.max(this.data.ruby || 0, cloudRuby);
      this.data.walletSeeded = true;
    }
    this.data.pity = Math.max(this.data.pity || 0, Math.min(7, Math.floor(Number(cloudProfile.pity) || 0)));
    if (cloudProfile.equippedOutfit && this.data.ownedOutfits.includes(cloudProfile.equippedOutfit)) {
      this.data.equippedOutfit = cloudProfile.equippedOutfit;
    }
    if (!this.data.lastFreeSpin && typeof cloudProfile.lastFreeDraw === 'string') {
      this.data.lastFreeSpin = cloudProfile.lastFreeDraw;
    }
  }

  /**
   * One-time starter grant. Flagged in the saved state so a reload (or a second login) can never
   * re-collect it — topping the balance up on every login would defeat the mission grind.
   * @param {number} amount
   * @returns {boolean} true when the grant was actually paid out
   */
  grantStarterTokens(amount) {
    const grant = Math.max(0, Math.floor(Number(amount) || 0));
    if (!grant || this.data.starterTokensGranted) return false;
    this.data.starterTokensGranted = true;
    this.data.eventTokens += grant;
    this._save();
    return true;
  }

  equipSkin(id) {
    const skin = EVENT_SKINS[id];
    if (!skin || !this.data.ownedSkins.includes(id)) return false;
    this.data.equippedSkins[skin.weapon] = id;
    this._save();
    return true;
  }

  equipOutfit(id) {
    if (!EVENT_OUTFITS[id] || !this.data.ownedOutfits.includes(id)) return false;
    this.data.equippedOutfit = id;
    this._save();
    return true;
  }

  equipCosmetic(id) {
    const cosmetic = EVENT_COSMETICS[id];
    if (!cosmetic || !this.data.ownedCosmetics.includes(id)) return false;
    this.data.equippedCosmetics[cosmetic.type] = id;
    this._save();
    return true;
  }

  equippedSkinFor(weaponId) { return this.data.equippedSkins[weaponId] || null; }
}
