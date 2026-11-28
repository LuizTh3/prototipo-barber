export interface Env {
  FIREBASE_PROJECT_ID: string;
  USE_EMULATORS: string;
  ALLOWED_ORIGINS: string;
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_ROOT_FOLDER: string;
  // secrets
  FIREBASE_SERVICE_ACCOUNT?: string;
  CLOUDINARY_API_SECRET?: string;
  BOOTSTRAP_SECRET?: string;
}

export const isEmulator = (env: Env) => env.USE_EMULATORS === 'true';
