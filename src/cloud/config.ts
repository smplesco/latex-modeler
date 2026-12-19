// Firebase settings. A web app's Firebase config is not a secret: it only names the project, and the
// Firestore security rules (firestore.rules) decide who can read and write what.
// Until a project is set here (or in VITE_FIREBASE_* variables at build time), every cloud feature stays hidden
// and the app works exactly as before: files, share links in the URL, nothing uploaded.
import type { FirebaseOptions } from 'firebase/app';

/** paste the Firebase console's firebaseConfig here (Project settings → Your apps → Web app) */
const PROJECT: FirebaseOptions | null = {
  apiKey: 'AIzaSyA_mWXirUOg7XF0lyMo-fstcgc4_cxvVHg',
  authDomain: 'latex-modeler.firebaseapp.com',
  projectId: 'latex-modeler',
  storageBucket: 'latex-modeler.firebasestorage.app',
  messagingSenderId: '384891631413',
  appId: '1:384891631413:web:d7f74c8ef8228a5d94be7c',
};

const env = (import.meta as any).env ?? {};
const fromEnv: FirebaseOptions | null = env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID ? {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || env.VITE_FIREBASE_PROJECT_ID + '.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
} : null;

export const FIREBASE_CONFIG: FirebaseOptions | null = fromEnv ?? PROJECT;
/** set VITE_FIREBASE_EMULATOR=1 (with any project id) to use the local Auth and Firestore emulators */
export const USE_EMULATOR = !!env.VITE_FIREBASE_EMULATOR;
/** one Firebase project can serve all of Simon's apps: each keeps its data under apps/<this id> */
export const APP_ID = 'latex-modeler';
