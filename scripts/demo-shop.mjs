// Barbearia de DEMONSTRAÇÃO completa ("Barbearia Allah"), para mostrar o sistema a clientes.
//
// Emuladores (cria também a conta do dono de demonstração, só local):
//   npm run demo
//   npm run demo -- --clear
//
// Produção: crie antes, no site, a conta que vai ser o dono da demo (ex.: demo@seudominio.com.br):
//   npm run demo -- --owner demo@seudominio.com.br --prod C:\chaves\barber-service-account.json
//   npm run demo -- --clear --prod C:\chaves\barber-service-account.json
//
// Cria: loja (tema, endereço, regras, modelo de mensagem), 9 serviços, 3 barbeiros com
// horários e comissões, folgas/feriados e ~90 dias de movimento + 14 dias de agenda
// (via scripts/seed-demo.mjs). Tudo fica no tenant fixo "demo-barbearia-allah".

import { spawnSync } from 'node:child_process';
import { connect, withoutProd } from './lib/firebase-admin.mjs';

const TENANT_ID = 'demo-barbearia-allah';
const SLUG = 'barbearia-allah';
// Conta de demonstração SÓ dos emuladores locais (some ao reiniciá-los).
// Mesmo padrão de packages/shared/src/timezones.ts (DEFAULT_TIMEZONE).
const TZ = 'America/Rio_Branco';
const LOCAL_OWNER = { email: 'dono@barbeariaallah.demo', password: 'demo-allah-2026' };

const rawArgs = process.argv.slice(2);
const conn = await connect(rawArgs);
const args = withoutProd(rawArgs);
const clear = args.includes('--clear');
const ownerEmail = args.includes('--owner') ? args[args.indexOf('--owner') + 1] : null;

if (conn.prod && !clear && !ownerEmail) {
  console.error('Em produção, informe a conta do dono da demo (crie-a antes no site): --owner email@exemplo.com');
  process.exit(1);
}

const H = { Authorization: `Bearer ${conn.token}`, 'Content-Type': 'application/json' };
const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, enc(x)])) } };
};
async function call(url, init = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, headers: H });
  } catch {
    console.error(conn.prod ? 'Sem conexão com o Firebase.' : 'Os emuladores não estão rodando. Rode antes: npm run emulators');
    process.exit(1);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}
const exists = async (path) => {
  try {
    await call(`${conn.firestore}/${path}`);
    return true;
  } catch {
    return false;
  }
};
const docName = (path) => `${conn.root}/${path}`;
const setDoc = (path, data) => ({ update: { name: docName(path), fields: enc(data).mapValue.fields } });
const del = (path) => ({ delete: docName(path) });
async function commit(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${conn.firestore}:commit`, { method: 'POST', body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  }
}
async function listIds(path) {
  const out = [];
  let token = '';
  do {
    const page = await call(`${conn.firestore}/${path}?pageSize=300&mask.fieldPaths=__name__${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    out.push(...(page.documents ?? []).map((d) => d.name.split('/').pop()));
    token = page.nextPageToken ?? '';
  } while (token);
  return out;
}
const identity = (path, body) => call(`${conn.identity}/${path}`, { method: 'POST', body: JSON.stringify(body) });
async function lookup(email) {
  const { users } = await identity('accounts:lookup', { email: [email] });
  const u = users?.[0];
  return u ? { uid: u.localId, claims: u.customAttributes ? JSON.parse(u.customAttributes) : {} } : null;
}
const setClaims = (uid, claims) => identity('accounts:update', { localId: uid, customAttributes: JSON.stringify(claims) });

const t = `tenants/${TENANT_ID}`;
const SUBCOLLECTIONS = ['appointments', 'locks', 'busy', 'stats', 'clients', 'services', 'professionals', 'timeOff'];

// ---------- Remover ----------
if (clear) {
  let removed = 0;
  for (const sub of SUBCOLLECTIONS) {
    const ids = await listIds(`${t}/${sub}`);
    removed += ids.length;
    await commit(ids.map((id) => del(`${t}/${sub}/${id}`)));
  }
  // Desvincula quem estava ligado à demo
  const linked = await listIds('users').then(async (ids) => {
    const out = [];
    for (const id of ids) {
      const u = await call(`${conn.firestore}/users/${id}`).catch(() => null);
      if (u?.fields?.tenantId?.stringValue === TENANT_ID) out.push(id);
    }
    return out;
  });
  for (const uid of linked) {
    const info = await identity('accounts:lookup', { localId: [uid] });
    const claims = info.users?.[0]?.customAttributes ? JSON.parse(info.users[0].customAttributes) : {};
    delete claims.tenantId;
    delete claims.role;
    await setClaims(uid, claims);
  }
  await commit([del(t), del(`slugs/${SLUG}`), ...linked.map((uid) => del(`users/${uid}`))]);
  console.log(`Barbearia Allah removida (${removed} documentos, ${linked.length} conta(s) desvinculada(s)).`);
  process.exit(0);
}

// ---------- Criar ----------
if (await exists(`slugs/${SLUG}`)) {
  console.error('A Barbearia Allah já existe. Para recriar: npm run demo -- --clear' + (conn.prod ? ' --prod <chave.json>' : ''));
  process.exit(1);
}

// Dono da demo
let owner;
if (ownerEmail) {
  owner = await lookup(ownerEmail);
  if (!owner) {
    console.error(`Nenhuma conta com o e-mail ${ownerEmail}. Crie a conta no site primeiro ("Criar conta").`);
    process.exit(1);
  }
  if (owner.claims.tenantId && owner.claims.tenantId !== TENANT_ID) {
    console.error(`${ownerEmail} já é de outra barbearia. Use uma conta só para a demonstração.`);
    process.exit(1);
  }
  owner.email = ownerEmail;
} else {
  owner = await lookup(LOCAL_OWNER.email);
  if (!owner) {
    const r = await call(`${conn.identity.replace(/\/projects\/[^/]+$/, '')}/accounts:signUp?key=demo-key`, {
      method: 'POST',
      body: JSON.stringify({ email: LOCAL_OWNER.email, password: LOCAL_OWNER.password, returnSecureToken: false }),
    });
    owner = { uid: r.localId, claims: {} };
  }
  owner.email = LOCAL_OWNER.email;
}

const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (d, n) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
};
const range = (start, end) => [{ start, end }];
const two = (a, b, c, d) => [{ start: a, end: b }, { start: c, end: d }];

const services = [
  { id: 'corte-social', name: 'Corte social', category: 'Cabelo', durationMin: 30, priceCents: 4500, description: 'Tesoura e máquina, acabamento na navalha.' },
  { id: 'corte-degrade', name: 'Corte degradê', category: 'Cabelo', durationMin: 45, priceCents: 5500, description: 'Fade do zero ao comprido, com desenho opcional.' },
  { id: 'corte-infantil', name: 'Corte infantil', category: 'Cabelo', durationMin: 30, priceCents: 3500, description: 'Até 10 anos.' },
  { id: 'barba', name: 'Barba', category: 'Barba', durationMin: 30, priceCents: 3500, description: 'Toalha quente, navalha e balm.' },
  { id: 'barboterapia', name: 'Barboterapia', category: 'Barba', durationMin: 45, priceCents: 5000, description: 'Esfoliação, vapor de ozônio e hidratação.' },
  { id: 'sobrancelha', name: 'Sobrancelha', category: 'Acabamento', durationMin: 15, priceCents: 1500, description: 'Na navalha ou pinça.' },
  { id: 'pigmentacao', name: 'Pigmentação de barba', category: 'Química', durationMin: 30, priceCents: 4000, description: 'Preenche falhas com pigmento natural.' },
  { id: 'hidratacao', name: 'Hidratação capilar', category: 'Tratamento', durationMin: 30, priceCents: 4000, description: 'Máscara nutritiva com massagem.' },
  { id: 'platinado', name: 'Platinado', category: 'Química', durationMin: 120, priceCents: 18000, description: 'Descoloração completa + matização. Agende com antecedência.' },
].map((s, i) => ({ ...s, active: true, order: i }));

const S = (...ids) => ids;
const professionals = [
  {
    id: 'yusuf',
    name: 'Yusuf Rahman',
    commissionPct: 50,
    serviceIds: S('corte-social', 'corte-degrade', 'corte-infantil', 'barba', 'barboterapia', 'sobrancelha', 'pigmentacao', 'hidratacao', 'platinado'),
    weekly: {
      tue: two('09:00', '12:00', '13:00', '19:00'),
      wed: two('09:00', '12:00', '13:00', '19:00'),
      thu: two('09:00', '12:00', '13:00', '19:00'),
      fri: two('09:00', '12:00', '13:00', '20:00'),
      sat: range('08:00', '16:00'),
    },
  },
  {
    id: 'davi',
    name: 'Davi Costa',
    commissionPct: 45,
    serviceIds: S('corte-social', 'corte-degrade', 'corte-infantil', 'barba', 'sobrancelha', 'hidratacao'),
    weekly: {
      mon: two('10:00', '13:00', '14:00', '19:00'),
      tue: two('10:00', '13:00', '14:00', '19:00'),
      wed: two('10:00', '13:00', '14:00', '19:00'),
      fri: two('10:00', '13:00', '14:00', '20:00'),
      sat: range('08:00', '16:00'),
    },
  },
  {
    id: 'rafael',
    name: 'Rafael Moura',
    commissionPct: 40,
    serviceIds: S('corte-social', 'corte-degrade', 'barba', 'barboterapia', 'sobrancelha', 'pigmentacao'),
    weekly: {
      wed: two('13:00', '16:00', '16:30', '21:00'),
      thu: two('13:00', '16:00', '16:30', '21:00'),
      fri: two('13:00', '16:00', '16:30', '21:00'),
      sat: range('09:00', '17:00'),
      sun: range('09:00', '13:00'),
    },
  },
].map((p, i) => ({ ...p, active: true, order: i }));

const timeOff = [
  { id: 'natal', professionalId: null, startDate: '2026-12-25', endDate: '2026-12-25', reason: 'Natal' },
  { id: 'ano-novo', professionalId: null, startDate: '2026-12-31', endDate: '2027-01-01', reason: 'Réveillon' },
  { id: 'ferias-davi', professionalId: 'davi', startDate: addDays(today, 18), endDate: addDays(today, 24), reason: 'Férias' },
  { id: 'curso-rafael', professionalId: 'rafael', startDate: addDays(today, -40), endDate: addDays(today, -38), reason: 'Curso de visagismo' },
];

const writes = [
  setDoc(t, {
    name: 'Barbearia Allah',
    slug: SLUG,
    timezone: TZ,
    phone: '(11) 90000-0000',
    address: 'Rua das Navalhas, 100 – Centro, São Paulo/SP',
    plan: 'free',
    status: 'active',
    theme: 'verde',
    ownerUid: owner.uid,
    bookingRules: { slotStepMin: 15, minAdvanceMin: 60, maxAdvanceDays: 30, cancelUntilMin: 120, maxUpcomingPerPhone: 2 },
    messageTemplates: {
      confirmation: [
        'Salve, {cliente}! Aqui é da {barbearia} ✂️',
        '',
        'Seu horário: *{data}, às {hora}*, com {barbeiro}.',
        'Serviços: {servicos} — {valor}',
        'Endereço: {endereco}',
        '',
        'Toque para confirmar sua presença: {link}',
        'Precisa remarcar? Use o mesmo link. Até breve!',
      ].join('\n'),
    },
    createdAt: new Date(),
  }),
  setDoc(`slugs/${SLUG}`, { tenantId: TENANT_ID }),
  setDoc(`users/${owner.uid}`, { tenantId: TENANT_ID, role: 'owner', email: owner.email, updatedAt: new Date() }),
  ...services.map(({ id, ...s }) => setDoc(`${t}/services/${id}`, s)),
  ...professionals.map(({ id, ...p }) => setDoc(`${t}/professionals/${id}`, p)),
  ...timeOff.map(({ id, ...o }) => setDoc(`${t}/timeOff/${id}`, o)),
];
await commit(writes);
await setClaims(owner.uid, { ...owner.claims, tenantId: TENANT_ID, role: 'owner' });
console.log(`Loja criada${conn.prod ? ` no projeto ${conn.projectId}` : ' nos emuladores'}: 9 serviços, 3 barbeiros, 4 folgas. Dono: ${owner.email}`);

// Movimento (atendimentos, clientes, totais) com o gerador comum
const seedArgs = ['scripts/seed-demo.mjs', SLUG, '--days', '90', '--future', '14', ...(conn.prod ? ['--prod', rawArgs[rawArgs.indexOf('--prod') + 1]] : [])];
const r = spawnSync(process.execPath, seedArgs, { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);

console.log('');
console.log(`Página pública: /b/${SLUG}`);
console.log(`Para remover a demonstração inteira: npm run demo -- --clear${conn.prod ? ' --prod <chave.json>' : ''}`);
if (conn.prod) console.log(`Entre no painel com ${owner.email} (saia e entre de novo para o acesso valer).`);
else console.log(`Painel local: entre com ${LOCAL_OWNER.email} (senha no início de scripts/demo-shop.mjs).`);
