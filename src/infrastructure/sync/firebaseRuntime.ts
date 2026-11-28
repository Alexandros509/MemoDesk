import { deleteApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import type { FirebaseConfigInput } from '@/domain/models/types';

const STORAGE_KEY = 'memodesk_firebase_config';
const FIREBASE_APP_NAME = 'memodesk-cloud';

export interface FirebaseInstances {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  config: FirebaseConfigInput;
}

let cachedInstances: FirebaseInstances | null = null;
const configListeners = new Set<() => void>();

function readEnvFirebaseConfig(): FirebaseConfigInput | null {
  const env = import.meta.env;
  const apiKey = typeof env.VITE_FIREBASE_API_KEY === 'string' ? env.VITE_FIREBASE_API_KEY.trim() : '';
  const authDomain =
    typeof env.VITE_FIREBASE_AUTH_DOMAIN === 'string' ? env.VITE_FIREBASE_AUTH_DOMAIN.trim() : '';
  const projectId =
    typeof env.VITE_FIREBASE_PROJECT_ID === 'string' ? env.VITE_FIREBASE_PROJECT_ID.trim() : '';
  const appId = typeof env.VITE_FIREBASE_APP_ID === 'string' ? env.VITE_FIREBASE_APP_ID.trim() : '';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  const config: FirebaseConfigInput = { apiKey, authDomain, projectId, appId };
  if (typeof env.VITE_FIREBASE_STORAGE_BUCKET === 'string' && env.VITE_FIREBASE_STORAGE_BUCKET.trim()) {
    config.storageBucket = env.VITE_FIREBASE_STORAGE_BUCKET.trim();
  }
  if (
    typeof env.VITE_FIREBASE_MESSAGING_SENDER_ID === 'string' &&
    env.VITE_FIREBASE_MESSAGING_SENDER_ID.trim()
  ) {
    config.messagingSenderId = env.VITE_FIREBASE_MESSAGING_SENDER_ID.trim();
  }
  if (
    typeof env.VITE_GOOGLE_WEB_CLIENT_ID === 'string' &&
    env.VITE_GOOGLE_WEB_CLIENT_ID.trim()
  ) {
    config.googleWebClientId = env.VITE_GOOGLE_WEB_CLIENT_ID.trim();
  }
  return config;
}

function readStoredFirebaseConfig(): FirebaseConfigInput | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirebaseConfigInput>;
    if (
      typeof parsed.apiKey === 'string' &&
      typeof parsed.authDomain === 'string' &&
      typeof parsed.projectId === 'string' &&
      typeof parsed.appId === 'string' &&
      parsed.apiKey.trim() &&
      parsed.authDomain.trim() &&
      parsed.projectId.trim() &&
      parsed.appId.trim()
    ) {
      return {
        apiKey: parsed.apiKey.trim(),
        authDomain: parsed.authDomain.trim(),
        projectId: parsed.projectId.trim(),
        appId: parsed.appId.trim(),
        storageBucket: parsed.storageBucket?.trim(),
        messagingSenderId: parsed.messagingSenderId?.trim(),
        googleWebClientId: parsed.googleWebClientId?.trim(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function getConfiguredFirebaseConfig(): FirebaseConfigInput | null {
  return readStoredFirebaseConfig() ?? readEnvFirebaseConfig();
}

export function onFirebaseConfigChanged(listener: () => void): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

function notifyConfigChanged(): void {
  for (const cb of configListeners) {
    cb();
  }
}

async function teardownExistingApp(): Promise<void> {
  cachedInstances = null;
  const existing = getApps().find((a) => a.name === FIREBASE_APP_NAME);
  if (existing) {
    try {
      await deleteApp(existing);
    } catch {
      // Ignore cleanup error during hot swap
    }
  }
}

export async function saveRuntimeFirebaseConfig(config: FirebaseConfigInput): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }
  await teardownExistingApp();
  ensureFirebaseInstances();
  notifyConfigChanged();
}

export async function clearRuntimeFirebaseConfig(): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  await teardownExistingApp();
  notifyConfigChanged();
}

export function ensureFirebaseInstances(): FirebaseInstances | null {
  if (cachedInstances) return cachedInstances;

  const config = getConfiguredFirebaseConfig();
  if (!config) return null;

  const existing = getApps().find((a) => a.name === FIREBASE_APP_NAME);
  const app = existing ?? initializeApp(config, FIREBASE_APP_NAME);

  let auth: Auth;
  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    auth = getAuth(app);
  }

  const db = getFirestore(app);
  cachedInstances = { app, auth, db, config };
  return cachedInstances;
}
