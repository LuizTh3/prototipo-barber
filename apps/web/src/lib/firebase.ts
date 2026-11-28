import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

export const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-barber.firebaseapp.com',
  // Projetos "demo-*" funcionam só nos emuladores, sem conta Google.
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-barber',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'demo-app',
});

export const auth = getAuth(app);

if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
