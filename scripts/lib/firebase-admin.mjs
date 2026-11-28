// Acesso de administrador ao Firebase para os scripts (sem dependências).
// - Emuladores: o token "owner" é aceito como admin.
// - Produção: access token gerado a partir da service account (arquivo JSON local).

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Access token OAuth2 do Google a partir da service account (JWT RS256 assinado localmente). */
export async function googleToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  if (!res.ok) throw new Error(`Falha ao autenticar com a service account: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

/**
 * Lê --prod <arquivo.json> dos argumentos e devolve a conexão.
 * Sem --prod: emuladores locais (projeto demo-barber).
 */
export async function connect(args) {
  const i = args.indexOf('--prod');
  if (i >= 0) {
    const file = args[i + 1];
    if (!file) throw new Error('Informe o arquivo da service account: --prod caminho/service-account.json');
    const sa = JSON.parse(readFileSync(file, 'utf8'));
    return {
      prod: true,
      projectId: sa.project_id,
      token: await googleToken(sa),
      firestore: `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`,
      root: `projects/${sa.project_id}/databases/(default)/documents`,
      identity: `https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}`,
    };
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-barber';
  return {
    prod: false,
    projectId,
    token: 'owner',
    firestore: `http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents`,
    root: `projects/${projectId}/databases/(default)/documents`,
    identity: `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${projectId}`,
  };
}

/** Remove "--prod <arquivo>" da lista de argumentos (para os demais parsers). */
export function withoutProd(args) {
  const i = args.indexOf('--prod');
  return i < 0 ? args : [...args.slice(0, i), ...args.slice(i + 2)];
}
