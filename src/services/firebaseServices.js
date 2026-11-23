import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { getDatabase, ref, onValue, onDisconnect, set, serverTimestamp, connectDatabaseEmulator } from 'firebase/database';
import { auth, db, firebaseConfigured } from '../auth/firebase.js';

const region = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
const databaseUrl = import.meta.env.VITE_FIREBASE_DATABASE_URL;
let functions;
let database;
let functionsEmulatorConnected = false;
let databaseEmulatorConnected = false;
function requireAccount() {
  if (!firebaseConfigured || !auth?.currentUser) throw new Error('Sign in to use online social features.');
  return auth.currentUser;
}
function call(name) {
  if (!functions) {
    functions = getFunctions(getApp(), region);
    if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !functionsEmulatorConnected) { connectFunctionsEmulator(functions, '127.0.0.1', 5001); functionsEmulatorConnected = true; }
  }
  return async (payload = {}) => (await httpsCallable(functions, name)(payload)).data;
}

export const AuthService = Object.freeze({ currentUser: () => auth?.currentUser || null });
export const FriendsService = Object.freeze({
  ensureProfile: (profile = {}) => call('ensurePublicProfile')({ displayName: profile.displayName || auth?.currentUser?.displayName || 'Operator', avatar: profile.avatar || 'recon' }),
  sendRequest: (playerId) => call('sendFriendRequest')({ playerId: String(playerId || '').trim().toUpperCase() }),
  respondRequest: (requestId, accept) => call('respondFriendRequest')({ requestId, accept: Boolean(accept) }),
  listen: async (onFriends, onRequests, onInvites = () => {}, onError = console.error) => {
    const user = requireAccount();
    const { collection, onSnapshot, query, where } = await import('firebase/firestore');
    if (!db) throw new Error('Firestore is not configured.');
    const unsubFriends = onSnapshot(collection(db, 'friends', user.uid, 'list'), (s) => onFriends(s.docs.map((d) => ({ uid: d.id, ...d.data() }))), onError);
    const unsubRequests = onSnapshot(query(collection(db, 'friendRequests'), where('toUid', '==', user.uid), where('status', '==', 'pending')), (s) => onRequests(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
    const unsubInvites = onSnapshot(query(collection(db, 'invites'), where('toUid', '==', user.uid), where('status', '==', 'pending')), (s) => onInvites(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
    return () => { unsubFriends(); unsubRequests(); unsubInvites(); };
  },
});
export const SquadService = Object.freeze({
  create: (mode, map) => call('createSquad')({ mode, map }),
  mine: () => call('getMySquad')(),
  invite: (toUid) => call('sendInvite')({ toUid }),
  respond: (inviteId, accept) => call('respondInvite')({ inviteId, accept: Boolean(accept) }),
  joinByCode: (code) => call('joinByCode')({ code: String(code || '').trim().toUpperCase() }),
  leave: () => call('leaveSquad')(), kick: (uid) => call('kickMember')({ uid }),
  setMode: (mode, map) => call('setMode')({ mode, map }), setReady: (ready) => call('setReady')({ ready: Boolean(ready) }),
});
export const PresenceService = Object.freeze({
  start: async (squadId = null, onStatus = () => {}, onError = console.error) => {
    const user = requireAccount();
    if (!databaseUrl) throw new Error('Set VITE_FIREBASE_DATABASE_URL to enable online presence.');
    if (!database) { database = getDatabase(getApp(), databaseUrl); if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !databaseEmulatorConnected) { connectDatabaseEmulator(database, '127.0.0.1', 9000); databaseEmulatorConnected = true; } }
    const statusRef = ref(database, `status/${user.uid}`);
    const connectionRef = ref(database, '.info/connected');
    const stop = onValue(connectionRef, async (snap) => {
      if (!snap.val()) return;
      try {
        await onDisconnect(statusRef).set({ state: 'offline', lastChanged: serverTimestamp(), squadId: null });
        await set(statusRef, { state: 'online', lastChanged: serverTimestamp(), squadId });
      } catch (error) { onError(error); }
    }, onError);
    const unstatus = onValue(statusRef, (s) => onStatus(s.val()), onError);
    return () => { stop(); unstatus(); set(statusRef, { state: 'offline', lastChanged: serverTimestamp(), squadId: null }).catch(onError); };
  },
  listenSquad: (squadId, callback, onError = console.error) => {
    if (!databaseUrl) throw new Error('Set VITE_FIREBASE_DATABASE_URL to enable squad presence.');
    if (!database) { database = getDatabase(getApp(), databaseUrl); if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !databaseEmulatorConnected) { connectDatabaseEmulator(database, '127.0.0.1', 9000); databaseEmulatorConnected = true; } }
    return onValue(ref(database, `squads/${squadId}`), (s) => callback(s.val()), onError);
  },
  listenStatus: (uid, callback, onError = console.error) => {
    if (!databaseUrl) throw new Error('Set VITE_FIREBASE_DATABASE_URL to enable online presence.');
    if (!database) { database = getDatabase(getApp(), databaseUrl); if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !databaseEmulatorConnected) { connectDatabaseEmulator(database, '127.0.0.1', 9000); databaseEmulatorConnected = true; } }
    return onValue(ref(database, `status/${uid}`), (s) => callback(s.val()), onError);
  },
});
export const RoomService = Object.freeze({ create: (settings) => call('createPrivateMatch')(settings), join: (code, password = '') => call('joinPrivateMatch')({ code, password }) });
export const EconomyService = Object.freeze({ draw: (free = false) => call('atomicDraw')({ free }), purchase: (itemId) => call('purchaseItem')({ itemId }) });
/** Phase 1 only: local bot fill. Colyseus match server will replace this adapter. */
export const MatchmakingService = Object.freeze({
  find: ({ mode, map, onTick = () => {}, onFound = () => {} }) => {
    let elapsed = 0;
    const timer = setInterval(() => { elapsed += 1; onTick(elapsed); if (elapsed >= 8) { clearInterval(timer); onFound({ mode, map, bots: true, liveSync: false }); } }, 1000);
    return () => clearInterval(timer);
  },
  cancel: (cancel) => cancel?.(),
});
