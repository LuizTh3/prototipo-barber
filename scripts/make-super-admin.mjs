// Transforma uma conta em super admin da plataforma.
//
// Local (emuladores):
//   npm run make-admin -- seu@email.com
//
// Produção (projeto Firebase real), usando a chave da service account baixada no seu computador:
//   npm run make-admin -- seu@email.com --prod caminho/para/service-account.json
//
// A chave NUNCA vai para o repositório (service-account*.json está no .gitignore).

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--') && a.includes('@'));
const prodIdx = args.indexOf('--prod');
const keyFile = prodIdx >= 0 ? args[prodIdx + 1] : null;

if (!email || (prodIdx >= 0 && !keyFile)) {
  console.error('Uso: npm run make-admin -- seu@email.com [--prod caminho/service-account.json]');
  process.exit(1);
}

/** Access token do Google a partir da service account (JWT RS256 assinado localmente). */
async function googleToken(sa) {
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

let base;
let token;
if (keyFile) {
  const sa = JSON.parse(readFileSync(keyFile, 'utf8'));
  base = `https://identitytoolkit.googleapis.com/v1/projects/${sa.project_id}`;
  token = await googleToken(sa);
  console.log(`Projeto: ${sa.project_id} (produção)`);
} else {
  const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-barber';
  base = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${projectId}`;
  token = 'owner'; // o emulador aceita "owner" como admin
}

async function call(path, body) {
  const res = await fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

try {
  const { users } = await call('accounts:lookup', { email: [email] });
  const user = users?.[0];
  if (!user) {
    console.error(`Nenhuma conta com o e-mail ${email}. Crie a conta no site primeiro (tela "Criar conta").`);
    process.exit(1);
  }
  const claims = user.customAttributes ? JSON.parse(user.customAttributes) : {};
  await call('accounts:update', { localId: user.localId, customAttributes: JSON.stringify({ ...claims, superAdmin: true }) });
  console.log(`Pronto! ${email} agora é super admin.`);
  console.log('No site, clique em "Sair" e entre de novo para o acesso valer. Depois abra /plataforma.');
} catch (e) {
  if (e.cause?.code === 'ECONNREFUSED') {
    console.error('Os emuladores não estão rodando. Abra outro terminal e rode: npm run emulators');
  } else {
    console.error(e.message);
  }
  process.exit(1);
}
