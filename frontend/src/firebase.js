import { deleteApp, initializeApp, getApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const ENV_KEY_NAMES = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
};

const missingEnvKeys = Object.entries(ENV_KEY_NAMES)
  .filter(([field]) => !firebaseConfig[field] || String(firebaseConfig[field]).trim() === '')
  .map(([, envName]) => envName);

let app = null;
let auth = null;
let db = null;
let firebaseInitError = '';

if (missingEnvKeys.length > 0) {
  firebaseInitError = `Missing environment variables: ${missingEnvKeys.join(', ')}`;
} else {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    // Enable offline cache so products/settings stay available if Wi-Fi drops briefly
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch (err) {
    firebaseInitError = err?.message || 'Failed to initialize Firebase.';
    app = null;
    auth = null;
    db = null;
  }
}

/**
 * Verify an Admin's email/password on a secondary Firebase app instance
 * so the active Cashier session is never signed out.
 */
export async function verifyAdminCredentials(email, password) {
  if (firebaseInitError || !app) {
    throw new Error(firebaseInitError || 'App configuration is incomplete.');
  }
  const secondaryName = 'admin-override-verifier';
  const secondaryApp = getApps().some((a) => a.name === secondaryName)
    ? getApp(secondaryName)
    : initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);
  const secondaryDb = getFirestore(secondaryApp);
  try {
    const cred = await signInWithEmailAndPassword(secondaryAuth, email.trim(), password);
    const userSnap = await getDoc(doc(secondaryDb, 'users', cred.user.uid));
    const userData = userSnap.exists() ? userSnap.data() : null;
    if (!userData || userData.role !== 'admin' || userData.active === false) {
      throw new Error('This account does not have active Owner/Admin privileges.');
    }
    return {
      method: 'password',
      uid: cred.user.uid,
      approverName: userData.name || userData.email || 'Owner',
    };
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

/**
 * Create a new Firebase Auth staff account using an isolated secondary app instance
 * so the active Owner/Admin stays signed in the entire time (Spark plan, no Cloud Functions).
 */
export async function createStaffAccountClientSide(username, password) {
  if (firebaseInitError || !app) {
    throw new Error(firebaseInitError || 'App configuration is incomplete.');
  }
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9]{2,30}$/.test(cleanUsername)) {
    throw new Error('Username must be 2–30 lowercase letters or numbers only.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const creatorName = 'staff-creator';
  const existing = getApps().find((a) => a.name === creatorName);
  if (existing) {
    await deleteApp(existing).catch(() => {});
  }

  const creatorApp = initializeApp(firebaseConfig, creatorName);
  const creatorAuth = getAuth(creatorApp);
  const email = `${cleanUsername}@stepstyle.local`;

  try {
    const cred = await createUserWithEmailAndPassword(creatorAuth, email, password);
    return {
      uid: cred.user.uid,
      email,
      username: cleanUsername,
    };
  } catch (err) {
    if (err?.code === 'auth/email-already-in-use') {
      throw new Error(`Username "${cleanUsername}" is already taken. Choose a different username.`);
    }
    if (err?.code === 'auth/weak-password') {
      throw new Error('Password must be at least 6 characters.');
    }
    throw new Error(err?.message || 'Could not create staff login.');
  } finally {
    await signOut(creatorAuth).catch(() => {});
    await deleteApp(creatorApp).catch(() => {});
  }
}

/**
 * Update the currently logged-in user's own Firebase Auth password after verifying current password.
 */
export async function changeMyPassword(currentPassword, newPassword) {
  if (!auth) {
    throw new Error(firebaseInitError || 'Authentication is unavailable.');
  }
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in to change your password.');
  }
  if (!currentPassword) {
    throw new Error('Please enter your current password.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (err) {
    if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
      throw new Error('Current password is incorrect.');
    }
    if (err?.code === 'auth/requires-recent-login') {
      throw new Error('Recent login required. Please logout and sign in again, then retry.');
    }
    if (err?.code === 'auth/weak-password') {
      throw new Error('New password must be at least 6 characters.');
    }
    throw new Error(err?.message || 'Could not update password.');
  }
}

export { app, auth, db, firebaseInitError, missingEnvKeys };
