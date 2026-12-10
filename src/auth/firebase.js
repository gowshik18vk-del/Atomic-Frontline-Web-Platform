import { initializeApp, getApps } from 'firebase/app';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  connectAuthEmulator,
  getRedirectResult,
  onIdTokenChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  connectFirestoreEmulator,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';

const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyAqbFQ3Msq_r0JETX6QZ_orArhiJblxDfk",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "atomic-frontline.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "atomic-frontline",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "atomic-frontline.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "327613077849",
  appId: env.VITE_FIREBASE_APP_ID || "1:327613077849:web:11fc03a79ab7db65755448",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-YVRMVM588P",
};

const configuredValue = (value) => typeof value === 'string' && value.length > 0 && !/^your[-_]/i.test(value);
export const firebaseConfigured = [firebaseConfig.apiKey, firebaseConfig.authDomain, firebaseConfig.projectId, firebaseConfig.appId].every(configuredValue);
export const firebaseConfigMeta = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  usingEnvOverride: Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID),
};
const app = firebaseConfigured ? (getApps()[0] || initializeApp(firebaseConfig)) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
export const firebaseApp = app;
export const rtdb = app ? getDatabase(app, env.VITE_FIREBASE_DATABASE_URL || undefined) : null;
if (app && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, import.meta.env.VITE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
}

export const AVATARS = [
  { id: 'recon', name: 'RECON', symbol: '◈' },
  { id: 'vanguard', name: 'VANGUARD', symbol: '⬟' },
  { id: 'phantom', name: 'PHANTOM', symbol: '⟁' },
  { id: 'sentinel', name: 'SENTINEL', symbol: '✦' },
];

export async function prepareAuth() {
  if (!auth) return null;
  try {
    await setPersistence(auth, browserLocalPersistence);
    return await getRedirectResult(auth);
  } catch (err) {
    console.warn('prepareAuth getRedirectResult handled:', err?.message || err);
    return null;
  }
}

export function watchAuth(callback) {
  if (!auth) return () => {};
  return onIdTokenChanged(auth, callback);
}

export async function startProviderSignIn(providerName) {
  if (!auth) throw new Error('Firebase sign-in is not configured for this game.');
  await setPersistence(auth, browserLocalPersistence);
  const provider = providerName === 'facebook' ? new FacebookAuthProvider() : new GoogleAuthProvider();
  if (providerName === 'facebook') {
    provider.addScope('email');
    provider.addScope('public_profile');
  } else {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  try {
    return await signInWithPopup(auth, provider);
  } catch (error) {
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw error;
  }
}

export async function endSession() {
  if (auth) await signOut(auth);
}

export function isUnauthorizedDomainError(error) {
  const code = String(error?.code || '').toLowerCase();
  const msg = String(typeof error === 'string' ? error : (error?.message || '')).toLowerCase();
  return code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain');
}

export async function fetchAuthorizedDomainDiagnostic() {
  const currentDomain = typeof window !== 'undefined' ? window.location.hostname : '';
  const isLocalIp = currentDomain === '127.0.0.1' || currentDomain === '[::1]';
  const result = {
    currentDomain,
    projectId: firebaseConfig.projectId,
    authDomain: firebaseConfig.authDomain,
    usingEnvOverride: firebaseConfigMeta.usingEnvOverride,
    authorizedDomains: [],
    isDomainListed: null,
    isLocalIp,
    firebaseConsoleUrl: `https://console.firebase.google.com/project/${encodeURIComponent(firebaseConfig.projectId)}/authentication/settings`,
  };
  if (!firebaseConfigured || !firebaseConfig.apiKey) return result;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      const list = Array.isArray(json.authorizedDomains) ? json.authorizedDomains : [];
      result.authorizedDomains = list;
      result.isDomainListed = currentDomain ? list.includes(currentDomain) : null;
    }
  } catch {
    // Non-fatal diagnostic lookup failure
  }
  return result;
}

export function firebaseCredentialError(error) {
  let code = error?.code || '';
  const rawMsg = typeof error === 'string' ? error : (error?.message || '');
  if (!code && rawMsg) {
    const match = rawMsg.match(/auth\/([a-z0-9-]+)/i);
    if (match) {
      code = 'auth/' + match[1].toLowerCase();
    }
  }

  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const hostNote = host ? `Domain "${host}"` : 'This domain';
  const localhostHint = host === '127.0.0.1' || host === '[::1]'
    ? ' Switch to http://localhost or add this IP in Firebase Console.'
    : '';

  const messages = {
    'auth/configuration-not-found': `Firebase Authentication configuration not found for project "${firebaseConfig.projectId}". Enable Google in Firebase Console > Authentication > Sign-in method.`,
    'auth/operation-not-allowed': `This sign-in provider is disabled in Firebase project "${firebaseConfig.projectId}". Enable it in Firebase Console > Authentication > Sign-in method.`,
    'auth/unauthorized-domain': `${hostNote} is not in Authorized Domains for Firebase project "${firebaseConfig.projectId}" (authDomain: ${firebaseConfig.authDomain}). Add "${host || 'this domain'}" under Authentication > Settings > Authorized domains.${localhostHint}`,
    'auth/account-exists-with-different-credential': 'An account already exists with the same email using a different sign-in method. Sign in with your original provider first.',
    'auth/popup-closed-by-user': 'Sign-in popup was closed before completing authentication.',
    'auth/cancelled-popup-request': 'Another sign-in popup is already in progress.',
    'auth/network-request-failed': 'Network error occurred. Check your internet connection and try again.',
    'auth/invalid-api-key': 'Invalid Firebase API Key. Check VITE_FIREBASE_API_KEY in your environment.',
  };
  return messages[code] || rawMsg || 'Authentication failed. Please try again.';
}

export async function loadPlayerProfile(uid) {
  if (!db || !uid) return null;
  try {
    const fetchPromise = getDoc(doc(db, 'players', uid));
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('FIRESTORE_TIMEOUT')), 3000)
    );
    const snapshot = await Promise.race([fetchPromise, timeoutPromise]);
    if (!snapshot.exists()) return null;
    const data = snapshot.data();
    // The security rules only accept the canonical lower-case nickname, so the stored document
    // cannot carry the casing the player signed in with. Re-attach the display name that was
    // cached locally at sign-in so the operator tag keeps its original spelling.
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem('atomicfrontline.profile.' + uid) || 'null'); } catch { /* storage unavailable */ }
    return {
      ...data,
      nickname: cached?.nickname || data.nickname,
      name: cached?.name || data.name || data.nickname,
    };
  } catch (err) {
    console.warn('loadPlayerProfile warning (Firestore offline, disabled or timed out):', err?.message || err);
    return null;
  }
}

/**
 * Write /players/{uid} and its /nicknames/{nicknameLower} reservation in ONE transaction.
 *
 * `firestore.rules` accepts a player create only when
 *   - the document contains exactly the allow-listed keys (there is NO `name` key),
 *   - `nicknameLower` is present and equals the (lower-case) `nickname`,
 *   - the nickname reservation exists and is owned by the same uid — the rules read it with
 *     `getAfter()`, so the reservation and the profile must be written together,
 *   - `createdAt` / `lastLoginAt` are timestamps and the stats fields are numbers.
 *
 * The previous implementation wrote a `name` key, omitted `nicknameLower` and never reserved the
 * nickname, so EVERY create was rejected with PERMISSION_DENIED. The error was swallowed, so
 * /players/{uid} never existed and every later `updateDoc` (login time, settings, career) failed
 * with NOT_FOUND.
 */
async function writePlayerProfile(user, nickname, avatar, settings, stats = {}) {
  const lower = String(nickname || '').toLowerCase();
  const playerRef = doc(db, 'players', user.uid);
  const nickRef = doc(db, 'nicknames', lower);
  let safeSettings = {};
  try { safeSettings = serializePlayerSettings(settings || {}); } catch { safeSettings = {}; }
  const data = {
    uid: user.uid,
    nickname: lower,
    nicknameLower: lower,
    avatar: AVATARS.some((item) => item.id === avatar) ? avatar : 'recon',
    playerId: user.uid,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    level: Math.max(1, Math.floor(Number(stats.level) || 1)),
    experience: Math.max(0, Math.floor(Number(stats.experience) || 0)),
    totalMatches: Math.max(0, Math.floor(Number(stats.totalMatches) || 0)),
    wins: Math.max(0, Math.floor(Number(stats.wins) || 0)),
    kills: Math.max(0, Math.floor(Number(stats.kills) || 0)),
    deaths: Math.max(0, Math.floor(Number(stats.deaths) || 0)),
    settings: safeSettings,
  };
  const email = user.email || stats.email || '';
  const photoURL = user.photoURL || stats.photoURL || '';
  if (email) data.email = email;
  if (photoURL) data.photoURL = photoURL;
  return runTransaction(db, async (transaction) => {
    const [playerSnapshot, nickSnapshot] = await Promise.all([
      transaction.get(playerRef).catch(() => ({ exists: () => false })),
      transaction.get(nickRef).catch(() => ({ exists: () => false }))
    ]);
    // Never overwrite an existing profile: the update rule forbids changing createdAt.
    if (playerSnapshot.exists()) return playerSnapshot.data();
    if (nickSnapshot.exists()) throw new Error('NICKNAME_TAKEN');
    transaction.set(nickRef, { uid: user.uid, nickname: lower, nicknameLower: lower });
    transaction.set(playerRef, data);
    return data;
  });
}

export async function createPlayerProfileSafe(user, profile) {
  if (!db || !user?.uid) return profile;
  try {
    const display = String(profile.nickname || profile.name || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
    // The rules only accept ^[a-z0-9_]{3,16}$, so the fallback has to be sanitised too.
    const fallback = `soldier_${String(user.uid).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toLowerCase() || 'x'}`;
    const nickname = (display.length >= 3 ? display : fallback).toLowerCase();
    const saved = await writePlayerProfile(user, nickname, profile.avatar, profile.settings, profile);
    return { ...profile, ...saved, nickname: profile.nickname || nickname, name: profile.name || profile.nickname || nickname };
  } catch (err) {
    console.warn('createPlayerProfileSafe non-blocking warning:', err?.message || err);
    return profile;
  }
}

export async function createPlayerProfile(user, nickname, avatar, settings) {
  const normalized = String(nickname || '').trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
  if (normalized.length < 3) throw new Error('Use 3–16 letters, numbers, or underscores for your nickname.');
  if (!AVATARS.some((item) => item.id === avatar)) throw new Error('Choose an available operator avatar.');

  const now = new Date().toISOString();
  const fallbackProfile = {
    uid: user?.uid || 'user_' + Date.now(),
    nickname: normalized,
    nicknameLower: normalized.toLowerCase(),
    name: normalized,
    avatar,
    playerId: user?.uid || 'user_' + Date.now(),
    createdAt: now,
    lastLoginAt: now,
    level: 1,
    experience: 0,
    totalMatches: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    settings: serializePlayerSettings(settings),
  };
  if (user?.email) fallbackProfile.email = user.email;
  if (user?.photoURL) fallbackProfile.photoURL = user.photoURL;

  if (!db || !user?.uid) return fallbackProfile;

  try {
    const saved = await writePlayerProfile(user, normalized, avatar, settings, {});
    return { ...fallbackProfile, ...saved, nickname: normalized, name: normalized };
  } catch (err) {
    if (err?.message === 'NICKNAME_TAKEN') throw new Error('That nickname is taken. Choose another one.');
    console.warn('createPlayerProfile transaction skipped, saving safe profile:', err?.message || err);
    return fallbackProfile;
  }
}

export async function checkNicknameAvailable(nickname) {
  if (!db) return true;
  const normalized = String(nickname || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(normalized)) return false;
  try {
    const snapshot = await getDoc(doc(db, 'nicknames', normalized));
    return !snapshot.exists();
  } catch {
    return true;
  }
}

export async function saveLoginTime(uid) {
  if (!db || !uid) return;
  try {
    const ref = doc(db, 'players', uid);
    await updateDoc(ref, { lastLoginAt: serverTimestamp() });
  } catch (err) {
    console.warn('saveLoginTime warning:', err?.message || err);
  }
}

export async function savePlayerSettings(uid, settings) {
  if (!db || !uid) return;
  try {
    await updateDoc(doc(db, 'players', uid), { settings: serializePlayerSettings(settings) });
  } catch (err) {
    console.warn('savePlayerSettings warning:', err?.message || err);
  }
}

function serializePlayerSettings(settings) {
  const keys = ['sensitivity', 'adsSensMult', 'invertY', 'fov', 'viewmodelFov', 'quality', 'renderScale', 'volume', 'fpsCounter', 'dynamicRes', 'crosshairColor', 'holdCrouch', 'toggleAds', 'reduceMotion', 'botDifficulty', 'botCount', 'botCountAuto', 'godMode', 'qualityAuto', 'upscaling', 'upscalingAuto', 'sharpness', 'adaptiveQuality', 'adaptiveLevel', 'physicsHz', 'physicsIterations', 'ultraPreset', 'ultraHdTier', 'loadout'];
  const saved = {};
  for (const key of keys) if (settings[key] !== undefined) saved[key] = structuredClone(settings[key]);
  return saved;
}

export async function savePlayerProgress(uid, career) {
  if (!db || !uid) return;
  await updateDoc(doc(db, 'players', uid), {
    experience: Math.max(0, Number(career.xp) || 0),
    totalMatches: Math.max(0, Number(career.matches) || 0),
    wins: Math.max(0, Number(career.wins) || 0),
    kills: Math.max(0, Number(career.kills) || 0),
    deaths: Math.max(0, Number(career.deaths) || 0),
    level: Math.max(1, Number(career.level) || 1),
  });
}
