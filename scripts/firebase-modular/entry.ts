// Sole browser boundary for the locally bundled Firebase modular SDK.
import { initializeApp, getApp, SDK_VERSION } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, indexedDBLocalPersistence, browserLocalPersistence,
  setPersistence, GoogleAuthProvider, signInWithPopup, signInWithCredential,
  onAuthStateChanged, signOut, updateProfile, type Auth
} from 'firebase/auth';

export { initializeApp, getAuth, SDK_VERSION, connectAuthEmulator, GoogleAuthProvider,
  signInWithPopup, onAuthStateChanged, signOut, signInWithCredential, updateProfile };

export function getFieldAuth(): Auth {
  return getAuth(getApp('mini-field'));
}

// Probe durable storage using browser APIs (no private Firebase APIs).
// The isolated temporary database contains no identity or application data.
async function indexedDbAvailable(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  return new Promise(resolve => {
    const name = 'mini-auth-storage-probe-' + Math.random().toString(36).slice(2);
    let settled = false;
    let db: IDBDatabase | undefined;
    const finish = (available: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      db?.close();
      try { indexedDB.deleteDatabase(name); } catch { /* best effort */ }
      resolve(available);
    };
    const timer = setTimeout(() => finish(false), 3000);
    try {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('probe');
      request.onerror = () => finish(false);
      request.onblocked = () => finish(false);
      request.onsuccess = () => {
        db = request.result;
        if (settled) { db.close(); indexedDB.deleteDatabase(name); return; }
        try {
          const tx = db.transaction('probe', 'readwrite');
          tx.objectStore('probe').put(true, 'ready');
          tx.oncomplete = () => finish(true);
          tx.onerror = tx.onabort = () => finish(false);
        } catch { finish(false); }
      };
    } catch { finish(false); }
  });
}

export async function prepareLocalPersistence(auth: Auth): Promise<void> {
  await auth.authStateReady();
  if (await indexedDbAvailable()) {
    await setPersistence(auth, indexedDBLocalPersistence);
    return;
  }
  // Match Compat's durable fallback, never deliberately choose memory/session.
  const key = 'mini-auth-storage-probe-' + Math.random().toString(36).slice(2);
  localStorage.setItem(key, 'ready');
  try {
    if (localStorage.getItem(key) !== 'ready') throw new Error('Local auth storage unavailable');
  } finally { localStorage.removeItem(key); }
  await setPersistence(auth, browserLocalPersistence);
}
