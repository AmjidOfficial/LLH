import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { getFunctions, type Functions } from 'firebase/functions';

// Values are the public Firebase web-app config (safe to ship in the bundle).
// Env overrides win; the fallbacks are the `legacy-leathers` web app shown in
// the Firebase console (project 974463386256).
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'AIzaSyB_hyDBVkNfW7bcxD1osYbzrZM93R9D6wc',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'legacy-leathers.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'legacy-leathers',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? 'legacy-leathers.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '974463386256',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:974463386256:web:f5f4d7f637026678ff4e15',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? 'G-SXDZL07FTT'
};

const app: FirebaseApp = getApps()[0] ?? initializeApp(config);

// The provisioned Firestore database is named `default` inside the project
// (the billing-free first database). The SDK must address it explicitly.
const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID ?? 'default';

export const firebaseAuth: Auth = getAuth(app);
export const firebaseDb: Firestore = getFirestore(app, databaseId);
export const firebaseStorage: FirebaseStorage = getStorage(app);
export const firebaseFunctions: Functions = getFunctions(app, 'asia-south1');
