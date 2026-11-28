import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';
import type { AuthClaims } from '@barber/shared';
import { isEmulator, type Env } from '../env';
import { getAccessToken } from './google-auth';

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export interface AuthUser extends AuthClaims {
  uid: string;
  email?: string;
}

/**
 * Valida o ID token do Firebase Auth enviado pelo front.
 * No emulador os tokens não são assinados, então só decodificamos.
 */
export async function verifyIdToken(env: Env, token: string): Promise<AuthUser> {
  const projectId = env.FIREBASE_PROJECT_ID;
  const payload = isEmulator(env)
    ? decodeJwt(token)
    : (
        await jwtVerify(token, GOOGLE_JWKS, {
          issuer: `https://securetoken.google.com/${projectId}`,
          audience: projectId,
        })
      ).payload;

  if (!payload.sub) throw new Error('Token sem sub');
  if (isEmulator(env) && payload.aud !== projectId) throw new Error('Token de outro projeto');

  return {
    uid: payload.sub,
    email: payload.email as string | undefined,
    tenantId: payload.tenantId as string | undefined,
    role: payload.role as AuthClaims['role'],
    superAdmin: payload.superAdmin === true,
  };
}

interface AccountInfo {
  localId: string;
  email?: string;
  customAttributes?: string;
}

function identityBase(env: Env): string {
  const host = isEmulator(env)
    ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com'
    : 'https://identitytoolkit.googleapis.com';
  return `${host}/v1/projects/${env.FIREBASE_PROJECT_ID}`;
}

async function identityCall<T>(env: Env, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${identityBase(env)}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getAccessToken(env)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Identity Toolkit ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** Busca usuário pelo e-mail. Retorna null se não existir. */
export async function getUserByEmail(
  env: Env,
  email: string,
): Promise<{ uid: string; email?: string; claims: AuthClaims } | null> {
  const data = await identityCall<{ users?: AccountInfo[] }>(env, 'accounts:lookup', { email: [email] });
  const u = data.users?.[0];
  if (!u) return null;
  return { uid: u.localId, email: u.email, claims: u.customAttributes ? JSON.parse(u.customAttributes) : {} };
}

/** Substitui as custom claims do usuário (vale no próximo refresh do token). */
export async function setCustomClaims(env: Env, uid: string, claims: AuthClaims): Promise<void> {
  await identityCall(env, 'accounts:update', { localId: uid, customAttributes: JSON.stringify(claims) });
}
