import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

const env = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Em produção, faltar alguma variável é erro de configuração: falha cedo e com mensagem clara
// (em vez de cair silenciosamente no projeto de demonstração).
if (!useEmulators) {
  const missing = Object.entries({ ...env, apiUrl: import.meta.env.VITE_API_URL })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    throw new Error(`Configuração ausente (variáveis VITE_*): ${missing.join(', ')}. Veja docs/DEPLOY.md.`);
  }
}

export const app = initializeApp({
  apiKey: env.apiKey || 'demo-key',
  authDomain: env.authDomain || 'demo-barber.firebaseapp.com',
  // Projetos "demo-*" funcionam só nos emuladores, sem conta Google.
  projectId: env.projectId || 'demo-barber',
  appId: env.appId || 'demo-app',
});

export const auth = getAuth(app);

if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
