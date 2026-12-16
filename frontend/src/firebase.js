import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// Enable offline cache so products/settings stay available if Wi-Fi drops briefly
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

const functionsRegion = import.meta.env.VITE_FUNCTIONS_REGION || 'asia-south1';
const functions = getFunctions(app, functionsRegion);

export function callBackend(name, data = {}) {
  const fn = httpsCallable(functions, name);
  return fn(data);
}

/**
 * Verify an Admin's email/password on a secondary Firebase app instance
 * so the active Cashier session is never signed out.
 */
export async function getAdminOverrideToken(email, password) {
  const secondaryName = 'admin-override-verifier';
  const secondaryApp = getApps().some((a) => a.name === secondaryName)
    ? getApp(secondaryName)
    : initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  const cred = await signInWithEmailAndPassword(secondaryAuth, email.trim(), password);
  const token = await cred.user.getIdToken();
  await signOut(secondaryAuth);
  return token;
}

export { app, auth, db, functions };
