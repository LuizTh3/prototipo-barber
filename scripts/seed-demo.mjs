// Atendimentos fictícios de demonstração numa barbearia que já tem serviços e barbeiros.
//
//   npm run seed -- minha-barbearia                    90 dias de histórico + 14 futuros (emuladores)
//   npm run seed -- minha-barbearia --days 60          outro tamanho de histórico
//   npm run seed -- minha-barbearia --clear            remove tudo o que o seed criou
//   ... --prod caminho/service-account.json            no projeto Firebase REAL (cuidado: usa a cota)
//
// Gera: atendimentos online e de balcão, concluídos (com pagamento, desconto e comissão),
// faltas, cancelamentos, estornos, bloqueios de horário, agenda futura com mensagens de
// confirmação enviadas/confirmadas, clientes com histórico e observações, e os totais diários.
// Tudo leva `seed: true`; dados reais da loja não são apagados nem sobrepostos.

import { connect, withoutProd } from './lib/firebase-admin.mjs';

const rawArgs = process.argv.slice(2);
const conn = await connect(rawArgs);
const args = withoutProd(rawArgs);
const slug = args.find((a) => !a.startsWith('--'));
const clear = args.includes('--clear');
const opt = (flag, def) => (args.includes(flag) ? Number(args[args.indexOf(flag) + 1]) : def);
const days = opt('--days', 90);
const futureDays = opt('--future', 14);

if (!slug) {
  console.error('Informe o slug da barbearia: npm run seed -- minha-barbearia [--days 90] [--clear] [--prod chave.json]');
  process.exit(1);
}

// ---------- Firestore REST ----------
const BASE = conn.firestore;
const ROOT = conn.root;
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
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(dec);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)]));
};
const docOf = (d) => ({ id: d.name.split('/').pop(), ...dec({ mapValue: { fields: d.fields ?? {} } }) });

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
const get = async (path) => {
  try {
    return docOf(await call(`${BASE}/${path}`));
  } catch {
    return null;
  }
};
async function list(path) {
  const out = [];
  let token = '';
  do {
    const page = await call(`${BASE}/${path}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`);
    out.push(...(page.documents ?? []).map(docOf));
    token = page.nextPageToken ?? '';
  } while (token);
  return out;
}
async function queryWhere(parent, collectionId, field, value) {
  const rows = await call(`${BASE}/${parent}:runQuery`, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: { from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: enc(value) } } },
    }),
  });
  return rows.filter((r) => r.document).map((r) => docOf(r.document));
}
async function commit(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${BASE}:commit`, { method: 'POST', body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  }
}
const name = (path) => `${ROOT}/${path}`;
const setDoc = (path, data) => ({ update: { name: name(path), fields: enc(data).mapValue.fields } });
const del = (path) => ({ delete: name(path) });
const arrayOp = (path, field, op, values) => ({
  transform: {
    document: name(path),
    fieldTransforms: [{ fieldPath: field, [op === 'add' ? 'appendMissingElements' : 'removeAllFromArray']: { values: values.map(enc) } }],
  },
});

/** Rateio do valor pago entre serviços (mesma regra do app: packages/shared/src/reports.ts). */
function shares(a, paid) {
  let distributed = 0;
  return a.services.map((s, j) => {
    const cents = j === a.services.length - 1 ? paid - distributed : Math.round((paid * s.priceCents) / (a.totalCents || 1));
    distributed += cents;
    return { id: s.id, cents };
  });
}

/**
 * Recalcula do zero os totais diários (stats/daily_*) das datas informadas a partir de
 * TODOS os atendimentos da loja (reais e fictícios). Idempotente: corrige qualquer desvio.
 */
async function rebuildStats(t, dates) {
  const all = await list(`${t}/appointments`);
  const writes = [];
  for (const date of dates) {
    const s = { revenueCents: 0, count: 0, noShows: 0, byProfessional: {}, byService: {}, byPayment: {}, lastAppointmentId: '' };
    for (const a of all.filter((x) => x.date === date && x.source !== 'block')) {
      if (a.status === 'no_show') s.noShows++;
      if (a.status !== 'completed') continue;
      const paid = a.paidCents ?? 0;
      s.revenueCents += paid;
      s.count++;
      s.lastAppointmentId = a.id;
      const p = (s.byProfessional[a.professionalId] ??= { count: 0, revenueCents: 0 });
      p.count++;
      p.revenueCents += paid;
      if (a.paymentMethod) s.byPayment[a.paymentMethod] = (s.byPayment[a.paymentMethod] ?? 0) + paid;
      for (const sv of shares(a, paid)) {
        const g = (s.byService[sv.id] ??= { count: 0, revenueCents: 0 });
        g.count++;
        g.revenueCents += sv.cents;
      }
    }
    writes.push(s.count || s.noShows ? setDoc(`${t}/stats/daily_${date}`, s) : del(`${t}/stats/daily_${date}`));
  }
  await commit(writes);
}

// ---------- Datas no fuso da loja ----------
function partsInTz(instant, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
function zonedToUtc(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  const off = (t) => {
    const p = partsInTz(new Date(t), tz);
    const [py, pm, pd] = p.date.split('-').map(Number);
    return Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - t;
  };
  return new Date(guess - off(guess - off(guess)));
}
const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const weekday = (date) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const slotKey = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;

// ---------- Aleatório reproduzível ----------
let seed = 20261128;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const weighted = (pairs) => {
  let r = rand() * pairs.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of pairs) if ((r -= w) <= 0) return v;
  return pairs[0][0];
};

const FIRST = ['João', 'Pedro', 'Lucas', 'Gabriel', 'Rafael', 'Mateus', 'Gustavo', 'Felipe', 'Bruno', 'Thiago', 'André', 'Diego', 'Rodrigo', 'Caio', 'Vinícius', 'Leonardo', 'Henrique', 'Eduardo', 'Marcos', 'Daniel', 'Paulo', 'Igor', 'Renan', 'Otávio', 'Samuel', 'Arthur', 'Heitor', 'Davi', 'Enzo', 'Miguel'];
const LAST = ['Silva', 'Souza', 'Oliveira', 'Santos', 'Pereira', 'Lima', 'Costa', 'Ferreira', 'Almeida', 'Ribeiro', 'Carvalho', 'Gomes', 'Martins', 'Rocha', 'Barbosa', 'Nascimento', 'Araújo', 'Moura'];
const NOTES = [
  'Degradê baixo, navalha na nuca.',
  'Prefere tesoura em cima, máquina 2 nas laterais.',
  'Pele sensível: usar loção pós-barba sem álcool.',
  'Gosta de conversar sobre futebol. Torcedor do Corinthians.',
  'Sempre pede café sem açúcar.',
  'Risquinho na sobrancelha do lado esquerdo.',
  'Vem a cada 15 dias, de preferência sexta à tarde.',
  'Barba desenhada, mantendo o volume no queixo.',
  'Alérgico a pomada com fragrância forte.',
  'Traz o filho junto às vezes (corte infantil).',
];
const BLOCK_REASONS = ['Almoço estendido', 'Consulta médica', 'Curso de visagismo', 'Saída antecipada', 'Buscar o filho na escola'];

// ---------- Principal ----------
const ref = await get(`slugs/${slug}`);
if (!ref) {
  console.error(`Barbearia "${slug}" não encontrada${conn.prod ? ` no projeto ${conn.projectId}` : ' nos emuladores'}.`);
  process.exit(1);
}
const t = `tenants/${ref.tenantId}`;
const tenant = await get(t);
const tz = tenant.timezone || 'America/Rio_Branco';
const step = tenant.bookingRules?.slotStepMin || 15;
const statsDates = async () => (await list(`${t}/stats`)).map((s) => s.id.replace('daily_', ''));

if (clear) {
  const appts = await queryWhere(t, 'appointments', 'seed', true);
  const clients = await queryWhere(t, 'clients', 'seed', true);
  const writes = [];
  for (const a of appts) {
    // Atendimentos que ainda ocupam a agenda liberam travas e blocos ocupados
    if (a.status !== 'canceled') {
      for (const sk of a.slotKeys) writes.push(del(`${t}/locks/${a.professionalId}_${a.date}_${sk}`));
      writes.push(arrayOp(`${t}/busy/${a.professionalId}_${a.date}`, 'slots', 'remove', a.slotKeys));
    }
    writes.push(del(`${t}/appointments/${a.id}`));
  }
  for (const c of clients) writes.push(del(`${t}/clients/${c.id}`));
  await commit(writes);
  await rebuildStats(t, [...new Set([...appts.map((a) => a.date), ...(await statsDates())])]);
  console.log(`Removidos: ${appts.length} atendimentos e ${clients.length} clientes fictícios de "${tenant.name}". Totais diários recalculados.`);
  process.exit(0);
}

const services = (await list(`${t}/services`)).filter((s) => s.active);
const pros = (await list(`${t}/professionals`)).filter((p) => p.active && Object.keys(p.weekly ?? {}).length);
const timeOffs = await list(`${t}/timeOff`);
if (!services.length || !pros.length) {
  console.error('Cadastre serviços e barbeiros (com horários) antes de gerar dados.');
  process.exit(1);
}
if ((await queryWhere(t, 'appointments', 'seed', true)).length) {
  console.error('Já existem dados fictícios nesta loja. Rode com --clear antes de gerar de novo.');
  process.exit(1);
}
const dayOff = (proId, date) =>
  timeOffs.some((o) => (o.professionalId === null || o.professionalId === proId) && o.startDate <= date && date <= o.endDate);

// Clientes fictícios (telefones +55 11 90000-0xxx: claramente falsos)
const pool = Array.from({ length: 90 }, (_, i) => ({
  id: `55119000${String(i + 1).padStart(5, '0')}`,
  name: `${pick(FIRST)} ${pick(LAST)}`,
  phone: `+55119000${String(i + 1).padStart(5, '0')}`,
  notes: i < 25 ? NOTES[i % NOTES.length] : undefined,
  visits: 0,
  noShows: 0,
  lastVisitAt: null,
  upcoming: [],
}));
const regulars = pool.slice(0, 25); // clientes fiéis voltam mais

const now = partsInTz(new Date(), tz);
// Ocupação já existente (1 leitura da coleção, não sobrepõe atendimentos de verdade)
const busyIdx = new Map((await list(`${t}/busy`)).map((b) => [b.id, new Set(b.slots ?? [])]));

const writes = [];
const stats = new Set();
const counters = { total: 0, revenue: 0, blocks: 0, reversals: 0, sent: 0, confirmedByClient: 0 };
const intensity = { mon: 0.5, tue: 0.55, wed: 0.6, thu: 0.65, fri: 0.8, sat: 0.9, sun: 0.4 };
const yesterdayIso = new Date(Date.now() - 20 * 3600_000).toISOString();

for (let i = -days; i <= futureDays; i++) {
  const date = addDays(now.date, i);
  const wd = weekday(date);
  for (const p of pros) {
    if (dayOff(p.id, date)) continue;
    const offered = services.filter((s) => p.serviceIds?.includes(s.id));
    if (!offered.length) continue;
    const key = `${p.id}_${date}`;
    const taken = busyIdx.get(key) ?? new Set();
    busyIdx.set(key, taken);

    // Bloqueio de horário em ~6% dos dias (ex.: consulta médica)
    const ranges = p.weekly?.[wd] ?? [];
    if (ranges.length && rand() < 0.06) {
      const r = pick(ranges);
      const bStart = Math.min(toMin(r.end) - 60, toMin(r.start) + Math.floor(rand() * 8) * 30);
      const bEnd = bStart + pick([30, 60, 90]);
      const slotKeys = [];
      for (let x = bStart; x < bEnd; x += step) slotKeys.push(slotKey(x));
      if (bStart >= toMin(r.start) && bEnd <= toMin(r.end) && !slotKeys.some((k) => taken.has(k))) {
        slotKeys.forEach((k) => taken.add(k));
        const id = `seed${date.replace(/-/g, '')}${p.id.slice(0, 6)}B${slotKey(bStart)}`;
        writes.push(
          setDoc(`${t}/appointments/${id}`, {
            seed: true,
            source: 'block',
            status: 'scheduled',
            professionalId: p.id,
            professionalName: p.name,
            clientId: '',
            clientSnapshot: { name: pick(BLOCK_REASONS), phone: '' },
            services: [],
            totalCents: 0,
            date,
            startMin: bStart,
            endMin: bEnd,
            start: zonedToUtc(date, bStart, tz),
            end: zonedToUtc(date, bEnd, tz),
            slotKeys,
          }),
        );
        for (const k of slotKeys) writes.push(setDoc(`${t}/locks/${p.id}_${date}_${k}`, { appointmentId: id, seed: true }));
        writes.push(arrayOp(`${t}/busy/${key}`, 'slots', 'add', slotKeys));
        counters.blocks++;
      }
    }

    for (const r of ranges) {
      let m = toMin(r.start);
      const end = toMin(r.end);
      while (m < end) {
        if (rand() > intensity[wd]) {
          m += 30;
          continue;
        }
        const first = pick(offered);
        const second = rand() < 0.3 ? pick(offered.filter((s) => s.id !== first.id)) : undefined;
        const svc = second ? [first, second] : [first];
        const dur = svc.reduce((s, x) => s + x.durationMin, 0);
        const slotKeys = [];
        for (let x = m; x < m + dur; x += step) slotKeys.push(slotKey(x));
        if (m + dur > end || slotKeys.some((k) => taken.has(k))) {
          m += step;
          continue;
        }
        slotKeys.forEach((k) => taken.add(k));

        const past = date < now.date || (date === now.date && m + dur <= now.minutes);
        const status = past ? weighted([['completed', 85], ['no_show', 6], ['canceled', 9]]) : weighted([['scheduled', 70], ['confirmed', 30]]);
        const source = rand() < 0.65 ? 'online' : 'walk_in';
        const client = rand() < 0.45 ? pick(regulars) : pick(pool);
        const anonymous = source === 'walk_in' && rand() < 0.3;
        const totalCents = svc.reduce((s, x) => s + x.priceCents, 0);
        const discount = status === 'completed' && rand() < 0.12 ? pick([500, 1000]) : 0;
        const paid = totalCents - discount;
        const method = weighted([['pix', 50], ['credit', 20], ['debit', 15], ['cash', 15]]);
        const id = `seed${date.replace(/-/g, '')}${p.id.slice(0, 6)}${slotKey(m)}`;
        const start = zonedToUtc(date, m, tz);

        // Agenda futura: mensagem de confirmação enviada (nos próximos 3 dias) e confirmada pelo cliente
        const soon = !past && i <= 3 && !anonymous;
        const sent = soon && (status === 'confirmed' || rand() < 0.5);
        const byClient = status === 'confirmed' && sent && rand() < 0.7;
        // Estorno (corrigido): ~1% dos concluídos tiveram o pagamento estornado e lançado de novo
        const reversed = status === 'completed' && rand() < 0.01;

        writes.push(
          setDoc(`${t}/appointments/${id}`, {
            seed: true,
            professionalId: p.id,
            professionalName: p.name,
            clientId: anonymous ? '' : client.id,
            clientSnapshot: anonymous ? { name: `${pick(FIRST)} (balcão)`, phone: '' } : { name: client.name, phone: client.phone },
            services: svc.map((s) => ({ id: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin })),
            date,
            startMin: m,
            endMin: m + dur,
            start,
            end: zonedToUtc(date, m + dur, tz),
            slotKeys,
            status,
            totalCents,
            source,
            ...(status === 'completed' && { paidCents: paid, discountCents: discount, paymentMethod: method, commissionPct: p.commissionPct ?? 0 }),
            ...(status === 'canceled' && { canceledBy: rand() < 0.6 ? 'client' : 'staff' }),
            ...(status === 'confirmed' && { confirmedBy: byClient ? 'client' : 'staff' }),
            ...(sent && { confirmationSentAt: yesterdayIso }),
            ...(reversed && {
              reversals: [{ by: 'demo', at: new Date(start.getTime() + 2 * 3600_000).toISOString(), paidCents: totalCents, paymentMethod: 'cash' }],
            }),
            createdAt: new Date(start.getTime() - 3 * 86400000),
          }),
        );
        counters.total++;
        if (sent) counters.sent++;
        if (byClient) counters.confirmedByClient++;
        if (reversed) counters.reversals++;

        if (status === 'scheduled' || status === 'confirmed') {
          for (const k of slotKeys) writes.push(setDoc(`${t}/locks/${p.id}_${date}_${k}`, { appointmentId: id, seed: true }));
          writes.push(arrayOp(`${t}/busy/${key}`, 'slots', 'add', slotKeys));
          if (!anonymous) client.upcoming.push({ id, start: start.toISOString() });
        }

        stats.add(date);
        if (status === 'completed') {
          counters.revenue += paid;
          if (!anonymous) {
            client.visits++;
            if (!client.lastVisitAt || start > new Date(client.lastVisitAt)) client.lastVisitAt = start;
          }
        }
        if (status === 'no_show' && !anonymous) client.noShows++;
        m += dur + (rand() < 0.3 ? step : 0);
      }
    }
  }
}

let clientCount = 0;
for (const c of pool) {
  if (!c.visits && !c.noShows && !c.upcoming.length) continue;
  clientCount++;
  writes.push(
    setDoc(`${t}/clients/${c.id}`, {
      seed: true,
      name: c.name,
      phone: c.phone,
      ...(c.notes && { notes: c.notes }),
      visits: c.visits,
      noShows: c.noShows,
      upcoming: c.upcoming,
      ...(c.lastVisitAt && { lastVisitAt: c.lastVisitAt }),
      updatedAt: new Date(),
    }),
  );
}

console.log(`Gravando ${writes.length} documentos${conn.prod ? ` no projeto ${conn.projectId}` : ' nos emuladores'}...`);
await commit(writes);
await rebuildStats(t, [...new Set([...stats, ...(await statsDates())])]);
console.log(`"${tenant.name}": ${counters.total} atendimentos (${days} dias de histórico + ${futureDays} futuros), ${clientCount} clientes.`);
console.log(
  `Bloqueios: ${counters.blocks} · estornos: ${counters.reversals} · confirmações enviadas: ${counters.sent} (${counters.confirmedByClient} confirmadas pelo cliente)`,
);
console.log(`Faturamento fictício: R$ ${(counters.revenue / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
console.log(`Para remover: npm run seed -- ${slug} --clear${conn.prod ? ' --prod <chave.json>' : ''}`);
