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
  const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 768 && window.matchMedia('(pointer: coarse)').matches);
  try {
    if (isMobileDevice) {
      await signInWithRedirect(auth, provider);
      return null;
    }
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

export function firebaseCredentialError(error) {
  let code = error?.code || '';
  const rawMsg = typeof error === 'string' ? error : (error?.message || '');
  if (!code && rawMsg) {
    const match = rawMsg.match(/auth\/([a-z0-9-]+)/i);
    if (match) {
      code = 'auth/' + match[1].toLowerCase();
    }
  }

  const messages = {
    'auth/configuration-not-found': 'Firebase Authentication configuration not found for this provider. Enable Google or Facebook in Firebase Console > Authentication > Sign-in method, or deploy instantly as Guest below.',
    'auth/operation-not-allowed': 'This sign-in provider is currently disabled in your Firebase Console. Go to Firebase Console > Authentication > Sign-in method to enable Google or Facebook.',
    'auth/unauthorized-domain': 'This domain is not in your Firebase authorized domains list. Add your domain/localhost in Firebase Console > Authentication > Settings > Authorized domains.',
    'auth/account-exists-with-different-credential': 'An account already exists with the same email using a different sign-in method. Sign in with your original provider first.',
    'auth/popup-closed-by-user': 'Sign-in popup was closed before completing authentication.',
    'auth/cancelled-popup-request': 'Another sign-in popup is already in progress.',
    'auth/network-request-failed': 'Network error occurred. Check your internet connection and try again.',
    'auth/invalid-api-key': 'Invalid Firebase API Key. Check VITE_FIREBASE_API_KEY in your local environment.',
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
    return snapshot.exists() ? snapshot.data() : null;
  } catch (err) {
    console.warn('loadPlayerProfile warning (Firestore offline, disabled or timed out):', err?.message || err);
    return null;
  }
}

export async function createPlayerProfileSafe(user, profile) {
  if (!db || !user?.uid) return profile;
  try {
    const playerRef = doc(db, 'players', user.uid);
    const data = {
      uid: user.uid,
      nickname: profile.nickname || 'OPERATOR',
      name: profile.name || profile.nickname || 'OPERATOR',
      email: user.email || profile.email || '',
      photoURL: user.photoURL || profile.photoURL || '',
      avatar: profile.avatar || 'recon',
      playerId: user.uid,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      level: Number(profile.level) || 1,
      experience: Number(profile.experience) || 0,
      totalMatches: Number(profile.totalMatches) || 0,
      wins: Number(profile.wins) || 0,
      kills: Number(profile.kills) || 0,
      deaths: Number(profile.deaths) || 0,
      settings: profile.settings || {},
    };
    const { setDoc } = await import('firebase/firestore');
    await setDoc(playerRef, data, { merge: true });
    return { ...profile, ...data };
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
    const playerRef = doc(db, 'players', user.uid);
    const nickRef = doc(db, 'nicknames', normalized.toLowerCase());
    const saved = await runTransaction(db, async (transaction) => {
      const [playerSnapshot, nickSnapshot] = await Promise.all([
        transaction.get(playerRef).catch(() => ({ exists: () => false })),
        transaction.get(nickRef).catch(() => ({ exists: () => false }))
      ]);
      if (playerSnapshot.exists()) return playerSnapshot.data();
      if (nickSnapshot.exists()) throw new Error('That nickname is taken. Choose another one.');
      const data = {
        ...fallbackProfile,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      };
      transaction.set(nickRef, { uid: user.uid, nickname: normalized, nicknameLower: normalized.toLowerCase() });
      transaction.set(playerRef, data);
      return data;
    });
    return saved;
  } catch (err) {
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
  const keys = ['sensitivity', 'adsSensMult', 'invertY', 'fov', 'viewmodelFov', 'quality', 'renderScale', 'volume', 'fpsCounter', 'dynamicRes', 'crosshairColor', 'holdCrouch', 'toggleAds', 'reduceMotion', 'botDifficulty', 'botCount', 'botCountAuto', 'godMode', 'qualityAuto', 'upscaling', 'upscalingAuto', 'sharpness', 'adaptiveQuality', 'adaptiveLevel', 'loadout'];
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
