// Transforma uma conta em super admin da plataforma (ambiente LOCAL / emuladores).
// Uso: npm run make-admin -- seu@email.com
//
// Fala direto com o emulador do Firebase Auth, que aceita "Bearer owner" como admin.
// Em produção, use a rota /bootstrap/super-admin do Worker (veja o README).

const email = process.argv[2];
const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-barber';
const base = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${projectId}`;

if (!email) {
  console.error('Informe o e-mail: npm run make-admin -- seu@email.com');
  process.exit(1);
}

async function call(path, body) {
  const res = await fetch(`${base}/${path}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

try {
  const { users } = await call('accounts:lookup', { email: [email] });
  const user = users?.[0];
  if (!user) {
    console.error(`Nenhuma conta com o e-mail ${email}. Crie a conta no app primeiro (tela "Criar conta").`);
    process.exit(1);
  }
  const claims = user.customAttributes ? JSON.parse(user.customAttributes) : {};
  await call('accounts:update', { localId: user.localId, customAttributes: JSON.stringify({ ...claims, superAdmin: true }) });
  console.log(`Pronto! ${email} agora é super admin.`);
  console.log('No app, clique em "Sair" e entre de novo para o acesso valer. Depois abra /plataforma.');
} catch (e) {
  if (e.cause?.code === 'ECONNREFUSED') {
    console.error('Os emuladores não estão rodando. Abra outro terminal e rode: npm run emulators');
  } else {
    console.error(e.message);
  }
  process.exit(1);
}
