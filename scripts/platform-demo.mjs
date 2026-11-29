// Barbearias FICTÍCIAS para testar a área da plataforma (/plataforma). Só emuladores.
//
//   npm run platform:demo            cria ~10 lojas em situações variadas + conta de super admin local
//   npm run platform:demo -- --clear remove as lojas fictícias
//
// Também cria a cobrança (billing/) das lojas que ainda não têm (ex.: a Barbearia Allah vira Cortesia).
// Cada loja ganha 2 serviços e 1 barbeiro, para a página pública abrir.

import { connect } from './lib/firebase-admin.mjs';

const args = process.argv.slice(2);
if (args.includes('--prod')) {
  console.error('Este script é só para os emuladores (dados fictícios).');
  process.exit(1);
}
const conn = await connect([]);
const clear = args.includes('--clear');

// Conta de super admin SÓ dos emuladores (some ao reiniciá-los).
const LOCAL_ADMIN = { email: 'admin@nareguanorte.demo', password: 'admin-local-2026' };
const TZ = 'America/Rio_Branco';
const PREFIX = 'pdemo-';

// ---------- Firestore / Auth REST ----------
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
const dec = (v) => {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)]));
  return undefined;
};
async function call(url, init = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, headers: H });
  } catch {
    console.error('Os emuladores não estão rodando. Rode antes: npm run emulators');
    process.exit(1);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}
const docName = (path) => `${conn.root}/${path}`;
const setDoc = (path, data) => ({ update: { name: docName(path), fields: enc(data).mapValue.fields } });
const del = (path) => ({ delete: docName(path) });
async function commit(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${conn.firestore}:commit`, { method: 'POST', body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  }
}
async function list(path) {
  const out = [];
  let token = '';
  do {
    const page = await call(`${conn.firestore}/${path}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    out.push(...(page.documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...dec({ mapValue: { fields: d.fields ?? {} } }) })));
    token = page.nextPageToken ?? '';
  } while (token);
  return out;
}
const identity = (path, body) => call(`${conn.identity}/${path}`, { method: 'POST', body: JSON.stringify(body) });

// ---------- Datas ----------
const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (d, n) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
};
const at = (date, hour = 10) => new Date(`${date}T${String(hour).padStart(2, '0')}:00:00-05:00`).toISOString();

// ---------- Remover ----------
const demoTenants = (await list('tenants')).filter((t) => t.id.startsWith(PREFIX));
if (clear) {
  const writes = [];
  for (const t of demoTenants) {
    for (const sub of ['services', 'professionals']) for (const d of await list(`tenants/${t.id}/${sub}`)) writes.push(del(`tenants/${t.id}/${sub}/${d.id}`));
    for (const e of await list(`billing/${t.id}/events`)) writes.push(del(`billing/${t.id}/events/${e.id}`));
    writes.push(del(`billing/${t.id}`), del(`tenants/${t.id}`), del(`slugs/${t.slug}`));
  }
  await commit(writes);
  console.log(`Removidas ${demoTenants.length} barbearias fictícias.`);
  process.exit(0);
}
if (demoTenants.length) {
  console.error('As barbearias fictícias já existem. Para recriar: npm run platform:demo -- --clear');
  process.exit(1);
}

// ---------- Super admin local ----------
let admin = (await identity('accounts:lookup', { email: [LOCAL_ADMIN.email] })).users?.[0];
if (!admin) {
  const r = await call(`${conn.identity.replace(/\/projects\/[^/]+$/, '')}/accounts:signUp?key=demo-key`, {
    method: 'POST',
    body: JSON.stringify({ email: LOCAL_ADMIN.email, password: LOCAL_ADMIN.password, returnSecureToken: false }),
  });
  admin = { localId: r.localId };
}
await identity('accounts:update', { localId: admin.localId, customAttributes: JSON.stringify({ superAdmin: true }) });

// ---------- Lojas ----------
const PLANS = {
  trial: { days: 14, price: 0 },
  monthly: { days: 30, price: 3500 },
  semiannual: { days: 180, price: 18000 },
  annual: { days: 365, price: 33600 },
  courtesy: { days: null, price: 0 },
};

// left = dias até o vencimento (negativo = vencido); paid = quantos pagamentos no histórico
const SHOPS = [
  { name: 'Barbearia Dom Corte', city: 'Rio Branco', contact: 'Marcelo Dantas', plan: 'monthly', left: 18, paid: 4, method: 'pix' },
  { name: 'Navalha de Ouro', city: 'Rio Branco', contact: 'Jéssica Moura', plan: 'semiannual', left: 120, paid: 2, method: 'transfer' },
  { name: 'Studio Fade', city: 'Cruzeiro do Sul', contact: 'Ítalo Nogueira', plan: 'monthly', left: 3, paid: 3, method: 'pix' },
  { name: 'Barba & Cia', city: 'Rio Branco', contact: 'Rogério Lins', plan: 'monthly', left: -3, paid: 2, method: 'cash', note: 'Costuma pagar com alguns dias de atraso.' },
  { name: 'Corte Fino', city: 'Sena Madureira', contact: 'Paulo Henrique', plan: 'monthly', left: -40, paid: 1, method: 'pix', note: 'Não responde desde o mês passado.' },
  { name: 'Barbearia Nova Era', city: 'Rio Branco', contact: 'Thiago Brito', plan: 'trial', left: 9, paid: 0 },
  { name: 'Barbearia Raiz', city: 'Tarauacá', contact: 'Edson Farias', plan: 'trial', left: -2, paid: 0, note: 'Gostou do teste, disse que vai assinar.' },
  { name: 'Seu Zé Barbeiro', city: 'Xapuri', contact: 'José Almeida', plan: 'monthly', left: -20, paid: 2, method: 'cash', status: 'suspended', note: 'Suspensa a pedido: reforma da loja.' },
  { name: 'Clube do Bigode', city: 'Rio Branco', contact: 'Renata Paiva', plan: 'monthly', left: 25, paid: 6, method: 'card', price: 3000, note: 'Desconto de R$ 5 por indicar a Navalha de Ouro.' },
  { name: 'Old School Barber', city: 'Brasileia', contact: 'Anderson Reis', plan: 'annual', left: -60, paid: 1, method: 'boleto', status: 'closed', note: 'Fechou a loja.' },
];

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const phoneOf = (i) => `(68) 9${9100 + ((i * 37) % 899)}-${String(1000 + i * 731).slice(-4)}`;

const writes = [];
let n = 0;
for (const [i, s] of SHOPS.entries()) {
  const id = `${PREFIX}${slugify(s.name)}`;
  const slug = slugify(s.name);
  const plan = PLANS[s.plan];
  const price = s.price ?? plan.price;
  const paidUntil = addDays(today, s.left);
  const days = plan.days;
  // Loja criada antes do primeiro período pago (ou do teste)
  const firstStart = s.plan === 'trial' ? addDays(paidUntil, -days) : addDays(paidUntil, -days * s.paid - 14);
  const status = s.status ?? 'active';

  writes.push(
    setDoc(`tenants/${id}`, {
      name: s.name,
      slug,
      timezone: TZ,
      phone: phoneOf(i),
      address: `Rua ${['das Palmeiras', 'Rio Branco', 'Benjamin Constant', 'Marechal Deodoro'][i % 4]}, ${100 + i * 17} – ${s.city}/AC`,
      plan: s.plan,
      status,
      paidUntil,
      theme: ['cobre', 'verde', 'rose', 'azul'][i % 4],
      ownerUid: `${id}-owner`,
      bookingRules: { slotStepMin: 15, minAdvanceMin: 60, maxAdvanceDays: 30, cancelUntilMin: 120, maxUpcomingPerPhone: 2 },
      createdAt: new Date(at(firstStart)),
    }),
    setDoc(`slugs/${slug}`, { tenantId: id }),
    setDoc(`tenants/${id}/services/corte`, { name: 'Corte', durationMin: 30, priceCents: 4000, active: true, order: 0 }),
    setDoc(`tenants/${id}/services/barba`, { name: 'Barba', durationMin: 30, priceCents: 3000, active: true, order: 1 }),
    setDoc(`tenants/${id}/professionals/p1`, {
      name: s.contact,
      active: true,
      serviceIds: ['corte', 'barba'],
      commissionPct: 0,
      order: 0,
      weekly: Object.fromEntries(['tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, [{ start: '09:00', end: '18:00' }]])),
    }),
  );

  // Histórico
  const events = [];
  events.push({
    type: 'create',
    at: at(firstStart, 9),
    by: LOCAL_ADMIN.email,
    plan: 'trial',
    days: 14,
    fromDate: null,
    toDate: s.plan === 'trial' ? paidUntil : addDays(firstStart, 14),
  });
  let lastPayment;
  for (let k = 0; k < s.paid; k++) {
    const toDate = addDays(paidUntil, -days * (s.paid - 1 - k));
    const fromDate = addDays(toDate, -days); // períodos contínuos até o vencimento atual
    const date = addDays(fromDate, -((i + k) % 3));
    lastPayment = { date, amountCents: price, method: s.method };
    events.push({ type: 'payment', at: at(date, 11 + (k % 5)), by: LOCAL_ADMIN.email, date, amountCents: price, method: s.method, days, plan: s.plan, fromDate, toDate });
  }
  if (status === 'suspended') events.push({ type: 'suspend', at: at(addDays(today, -5), 15), by: LOCAL_ADMIN.email, note: s.note });
  if (status === 'closed') events.push({ type: 'close', at: at(addDays(today, -30), 15), by: LOCAL_ADMIN.email, note: s.note });

  writes.push(
    setDoc(`billing/${id}`, {
      contact: {
        name: s.contact,
        phone: phoneOf(i + 20),
        email: `${slugify(s.contact).split('-')[0]}@${slug.replace(/-/g, '')}.demo`,
        city: `${s.city}/AC`,
      },
      priceCents: price,
      notes: s.note,
      lastPayment,
      updatedAt: new Date().toISOString(),
    }),
    ...events.map((e, k) => setDoc(`billing/${id}/events/e${String(k).padStart(2, '0')}`, e)),
  );
  n++;
}

// Lojas reais/antigas sem cobrança: cria o registro (a demo de apresentação vira Cortesia).
const billingIds = new Set((await list('billing')).map((b) => b.id));
const others = (await list('tenants')).filter((t) => !t.id.startsWith(PREFIX) && !billingIds.has(t.id));
for (const t of others) {
  const courtesy = t.id === 'demo-barbearia-allah';
  writes.push(
    setDoc(`billing/${t.id}`, { contact: { name: 'Responsável', phone: t.phone }, priceCents: courtesy ? 0 : 3500, notes: courtesy ? 'Loja de demonstração para apresentar o sistema.' : undefined }),
    {
      update: { name: docName(`tenants/${t.id}`), fields: enc({ plan: courtesy ? 'courtesy' : 'monthly', paidUntil: courtesy ? null : addDays(today, 30) }).mapValue.fields },
      updateMask: { fieldPaths: ['plan', 'paidUntil'] },
    },
  );
}

await commit(writes);
console.log(`Criadas ${n} barbearias fictícias${others.length ? ` e cobrança de ${others.length} loja(s) existente(s)` : ''}.`);
console.log(`Entre em /plataforma com ${LOCAL_ADMIN.email} (senha no início de scripts/platform-demo.mjs).`);
