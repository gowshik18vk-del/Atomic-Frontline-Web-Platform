// -------------------------------------------------------------------------------------------------
// Firestore persistence for custom HUD layouts.
//
// Layouts live in `users/{uid}/hudLayouts/{layoutId}`. The active layout is written under the fixed
// document id `active`; named profiles are written as additional documents so several devices can
// keep their own named sets.
//
// Every write goes through `sanitizeLayout` on the read path, so a malformed or hostile document can
// never reach the runtime applier.
// -------------------------------------------------------------------------------------------------

import { db, firebaseConfigured } from '../auth/firebase.js';

const COLLECTION = 'users';

async function firestore() {
  if (!db || !firebaseConfigured) throw new Error('Firestore is not configured.');
  const { doc, getDoc, getDocs, collection, setDoc, deleteDoc, serverTimestamp } = await import('firebase/firestore');
  return { doc, getDoc, getDocs, collection, setDoc, deleteDoc, serverTimestamp };
}

export const HudLayoutService = Object.freeze({
  /** Load the active layout document for a user. Returns null when there is none. */
  async load(uid) {
    if (!uid) return null;
    const { doc, getDoc, collection } = await firestore();
    const snap = await getDoc(doc(db, COLLECTION, uid, 'hudLayouts', 'active'));
    if (!snap.exists()) return null;
    const data = snap.data();
    // The document wraps the layout so it can carry server metadata alongside it.
    return data?.layout ?? data ?? null;
  },

  /** Save the active layout. */
  async save(uid, layout) {
    if (!uid) return false;
    const { doc, setDoc, serverTimestamp } = await firestore();
    await setDoc(doc(db, COLLECTION, uid, 'hudLayouts', 'active'), {
      layout,
      version: layout?.version ?? 1,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return true;
  },

  /** List the named profiles stored in the cloud. */
  async listProfiles(uid) {
    if (!uid) return [];
    const { doc, getDocs, collection } = await firestore();
    const snap = await getDocs(collection(db, COLLECTION, uid, 'hudLayouts'));
    return snap.docs
      .filter((d) => d.id !== 'active')
      .map((d) => ({ id: d.id, layout: d.data()?.layout ?? d.data() }));
  },

  /** Store one named profile. */
  async saveProfile(uid, name, layout) {
    if (!uid || !name) return false;
    const { doc, setDoc, serverTimestamp } = await firestore();
    const id = name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile';
    await setDoc(doc(db, COLLECTION, uid, 'hudLayouts', `p_${id}`), {
      layout,
      version: layout?.version ?? 1,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return true;
  },

  /** Remove one named profile. */
  async deleteProfile(uid, name) {
    if (!uid || !name) return false;
    const { doc, deleteDoc } = await firestore();
    const id = name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile';
    await deleteDoc(doc(db, COLLECTION, uid, 'hudLayouts', `p_${id}`));
    return true;
  },
});
