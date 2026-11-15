import { initializeApp, getApps } from 'firebase/app';
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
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

export const AVATARS = [
  { id: 'recon', name: 'RECON', symbol: '◈' },
  { id: 'vanguard', name: 'VANGUARD', symbol: '⬟' },
  { id: 'phantom', name: 'PHANTOM', symbol: '⟁' },
  { id: 'sentinel', name: 'SENTINEL', symbol: '✦' },
];

export async function prepareAuth() {
  if (!auth) return null;
  await setPersistence(auth, browserLocalPersistence);
  return getRedirectResult(auth);
}

export function watchAuth(callback) {
  if (!auth) return () => {};
  return onIdTokenChanged(auth, callback);
}

export async function startProviderSignIn(providerName) {
  if (!auth) throw new Error('Firebase sign-in is not configured for this game.');
  await setPersistence(auth, browserLocalPersistence);
  const provider = providerName === 'facebook' ? new FacebookAuthProvider() : new GoogleAuthProvider();
  if (providerName === 'facebook') provider.addScope('email');
  else provider.setCustomParameters({ prompt: 'select_account' });
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;
  try {
    if (mobile) return await signInWithRedirect(auth, provider);
    return await signInWithPopup(auth, provider);
  } catch (error) {
    if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
      return signInWithRedirect(auth, provider);
    }
    throw error;
  }
}

export async function endSession() {
  if (auth) await signOut(auth);
}

export function firebaseCredentialError(error) {
  const code = error?.code || '';
  const messages = {
    'auth/configuration-not-found': 'Google Sign-In is not enabled in Firebase Console. Go to Firebase Console > Authentication > Sign-in method and enable Google (or click "Deploy as Guest" below to play immediately).',
    'auth/operation-not-allowed': 'This sign-in provider is disabled in Firebase Console. Enable Google under Authentication > Sign-in method.',
    'auth/unauthorized-domain': 'This domain/port is not in Firebase authorized domains. Add localhost to Firebase Console > Authentication > Settings > Authorized domains.',
    'auth/account-exists-with-different-credential': 'This email already uses another sign-in method. Sign in with that provider first.',
    'auth/popup-closed-by-user': 'Sign-in popup was closed before finishing.',
    'auth/cancelled-popup-request': 'Another sign-in popup is already in progress.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'auth/invalid-api-key': 'Check VITE_FIREBASE_API_KEY in your local environment.',
  };
  return messages[code] || error?.message || 'Sign-in failed. Please try again.';
}

export async function loadPlayerProfile(uid) {
  if (!db || !uid) throw new Error('Player profile storage is not configured.');
  const ref = doc(db, 'players', uid);
  const snapshot = await getDoc(ref);
  return snapshot.exists() ? snapshot.data() : null;
}

export async function createPlayerProfile(user, nickname, avatar, settings) {
  if (!db || !user?.uid) throw new Error('Player profile storage is not configured.');
  const normalized = String(nickname || '').trim().toLowerCase();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(normalized)) throw new Error('Use 3–16 letters, numbers, or underscores for your nickname.');
  if (!AVATARS.some((item) => item.id === avatar)) throw new Error('Choose an available operator avatar.');

  const playerRef = doc(db, 'players', user.uid);
  const nickRef = doc(db, 'nicknames', normalized.toLowerCase());
  const profile = await runTransaction(db, async (transaction) => {
    const [playerSnapshot, nickSnapshot] = await Promise.all([transaction.get(playerRef), transaction.get(nickRef)]);
    if (playerSnapshot.exists()) return playerSnapshot.data();
    if (nickSnapshot.exists()) throw new Error('That nickname is taken. Choose another one.');
    const now = serverTimestamp();
    const data = {
      uid: user.uid,
      nickname: normalized,
      nicknameLower: normalized.toLowerCase(),
      avatar,
      playerId: user.uid,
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
    if (user.email) data.email = user.email;
    if (user.photoURL) data.photoURL = user.photoURL;
    transaction.set(nickRef, { uid: user.uid, nickname: normalized, nicknameLower: normalized });
    transaction.set(playerRef, data);
    return data;
  });
  return profile;
}

export async function checkNicknameAvailable(nickname) {
  if (!db) throw new Error('Firebase is not configured.');
  const normalized = String(nickname || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(normalized)) return false;
  const snapshot = await getDoc(doc(db, 'nicknames', normalized));
  return !snapshot.exists();
}

export async function saveLoginTime(uid) {
  if (!db || !uid) return;
  const ref = doc(db, 'players', uid);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists()) transaction.update(ref, { lastLoginAt: serverTimestamp() });
  });
}

export async function savePlayerSettings(uid, settings) {
  if (!db || !uid) return;
  await updateDoc(doc(db, 'players', uid), { settings: serializePlayerSettings(settings) });
}

function serializePlayerSettings(settings) {
  const keys = ['sensitivity', 'adsSensMult', 'invertY', 'fov', 'viewmodelFov', 'quality', 'renderScale', 'perspective', 'volume', 'fpsCounter', 'dynamicRes', 'crosshairColor', 'holdCrouch', 'toggleAds', 'reduceMotion', 'botDifficulty', 'botCount', 'botCountAuto', 'godMode', 'qualityAuto', 'upscaling', 'upscalingAuto', 'sharpness', 'adaptiveQuality', 'adaptiveLevel', 'loadout'];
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
