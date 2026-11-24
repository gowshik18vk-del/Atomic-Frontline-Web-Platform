import * as THREE from 'three';

const SAVE_PREFIX = 'atomicfrontline.progression.v1.';
const KILL_RUBY = 15;
const HEADSHOT_RUBY = 5;
const DAILY_KILL_CAP = 300;
export const SPIN_COST = 250;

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
};

export const EVENT_OUTFITS = {
  nightglass_recon: {
    id: 'nightglass_recon', name: 'Nightglass Recon', rarity: 'ELITE',
    perk: 'Original slate field uniform · cosmetic', color: '#71818a',
  },
};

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

function freshState() {
  return {
    ruby: 0,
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
  };
}

function cleanState(value) {
  const state = freshState();
  if (!value || typeof value !== 'object') return state;
  state.ruby = Math.max(0, Math.floor(Number(value.ruby) || 0));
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
  return state;
}

/** Local, account-scoped rewards. Online match rewards are intentionally not granted client-side. */
export class Progression {
  constructor(game) {
    this.game = game;
    this.accountId = 'guest';
    this.data = this._load(this.accountId);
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
    return this.recordDailyLogin();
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

  _grantSkin(id) {
    const skin = EVENT_SKINS[id];
    if (this.data.ownedSkins.includes(id)) return this._grantRuby(500);
    this.data.ownedSkins.push(id);
    if (!this.data.equippedSkins[skin.weapon]) this.data.equippedSkins[skin.weapon] = id;
    return { type: 'skin', id };
  }

  _grantOutfit(id) {
    const outfit = EVENT_OUTFITS[id];
    if (!outfit) return this._grantRuby(250);
    if (this.data.ownedOutfits.includes(id)) return this._grantRuby(500);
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

  canFreeSpin(date = new Date()) { return this.data.lastFreeSpin !== dayKey(date); }

  spin(useFree = false, random = Math.random) {
    if (useFree) {
      if (!this.canFreeSpin()) return { error: 'Your free spin has already been used today.' };
      this.data.lastFreeSpin = dayKey();
    } else {
      if (this.data.ruby < SPIN_COST) return { error: `You need ${SPIN_COST} Ruby for a spin.` };
      this.data.ruby -= SPIN_COST;
    }

    const skinIds = Object.keys(EVENT_SKINS);
    const outfitIds = Object.keys(EVENT_OUTFITS);
    const rewardIds = [...skinIds.map((id) => ({ type: 'skin', id })), ...outfitIds.map((id) => ({ type: 'outfit', id }))];
    let prize;
    if (this.data.pity >= 9) {
      const unowned = rewardIds.filter(({ type, id }) => type === 'skin' ? !this.data.ownedSkins.includes(id) : !this.data.ownedOutfits.includes(id));
      prize = unowned.length ? unowned[Math.floor(random() * unowned.length)] : rewardIds[Math.floor(random() * rewardIds.length)];
    } else {
      const roll = random() * 100;
      if (roll < 50) prize = this._grantRuby(50);
      else if (roll < 80) prize = this._grantRuby(125);
      else if (roll < 95) prize = this._grantRuby(250);
      else if (roll < 96.5) prize = { type: 'skin', id: 'redline_ak' };
      else if (roll < 98) prize = { type: 'skin', id: 'longwatch_awm' };
      else if (roll < 99.5) prize = { type: 'skin', id: 'ironveil_ak' };
      else if (roll < 99.8) prize = { type: 'outfit', id: 'nightglass_recon' };
      else prize = this._grantRuby(1000);
    }
    if (prize.type === 'skin') prize = this._grantSkin(prize.id);
    if (prize.type === 'outfit') prize = this._grantOutfit(prize.id);
    this.data.pity = ['skin', 'outfit'].includes(prize.type) ? 0 : Math.min(9, this.data.pity + 1);
    this.data.totalSpins++;
    this._save();
    return { prize, ruby: this.data.ruby, pity: this.data.pity };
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

  equippedSkinFor(weaponId) { return this.data.equippedSkins[weaponId] || null; }
}
