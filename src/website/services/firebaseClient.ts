import { getFunctions, httpsCallable, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  firebaseApp,
  firebaseConfigMeta,
  firebaseConfigured,
  prepareAuth,
  watchAuth,
  startProviderSignIn,
  endSession,
  isUnauthorizedDomainError,
  fetchAuthorizedDomainDiagnostic,
  firebaseCredentialError,
} from '../../auth/firebase.js';

const region = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';

export const storage = firebaseApp ? getStorage(firebaseApp) : null;
export const functions = firebaseApp ? getFunctions(firebaseApp, region) : null;

let emulatorsWired = false;
if (useEmulators && !emulatorsWired) {
  emulatorsWired = true;
  if (storage) connectStorageEmulator(storage, '127.0.0.1', 9199);
  if (functions) connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

export {
  auth,
  db,
  firebaseApp,
  firebaseConfigMeta,
  firebaseConfigured,
  prepareAuth,
  watchAuth,
  startProviderSignIn,
  endSession,
  isUnauthorizedDomainError,
  fetchAuthorizedDomainDiagnostic,
  firebaseCredentialError,
};

export async function signInWithEmail(email: string, password: string): Promise<User> {
  if (!auth) throw new Error('Firebase authentication is not configured.');
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(email: string, password: string): Promise<User> {
  if (!auth) throw new Error('Firebase authentication is not configured.');
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signInWithGoogle(): Promise<User | null> {
  const result = await startProviderSignIn('google');
  return (result as { user?: User } | null)?.user || auth?.currentUser || null;
}

export async function callClaimAdminAccess(code: string): Promise<{ authorized: boolean; uid: string }> {
  if (!functions) throw new Error('Firebase Functions not initialized.');
  const fn = httpsCallable<{ code: string }, { authorized: boolean; uid: string }>(functions, 'claimAdminAccess');
  const res = await fn({ code });
  return res.data;
}
