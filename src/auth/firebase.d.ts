import type { FirebaseApp } from 'firebase/app';
import type { Auth, User, UserCredential } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

export const firebaseConfigured: boolean;
export const auth: Auth | null;
export const db: Firestore | null;
export const firebaseApp: FirebaseApp | null;

export function prepareAuth(): Promise<UserCredential | null>;
export function watchAuth(callback: (user: User | null) => void): () => void;
export function startProviderSignIn(providerName: 'google' | 'facebook'): Promise<UserCredential | null>;
export function endSession(): Promise<void>;
export function firebaseCredentialError(error: unknown): string;
