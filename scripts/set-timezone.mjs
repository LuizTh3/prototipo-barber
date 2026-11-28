// Troca o fuso horário de uma barbearia (ou de todas) mantendo o horário "de relógio" da agenda.
//
//   npm run set-timezone -- barbearia-allah                    para o fuso padrão (Acre), nos emuladores
//   npm run set-timezone -- --all                              todas as lojas
//   npm run set-timezone -- barbearia-allah --tz America/Sao_Paulo
//   ... --prod C:\chaves\barber-service-account.json            no projeto Firebase REAL
//
// O que muda:
// - tenants/{id}.timezone
// - start/end (UTC) de cada atendimento, recalculados a partir de date + startMin/endMin.
//   Um corte marcado às 09:00 continua às 09:00 no novo fuso.
// Travas, ocupação e totais diários usam data/hora local e não precisam mudar.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, withoutProd } from './lib/firebase-admin.mjs';

// Fusos aceitos: lidos de packages/shared/src/timezones.ts (fonte única).
const tzFile = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'packages/shared/src/timezones.ts'), 'utf8');
const SUPPORTED = [...tzFile.matchAll(/'([A-Za-z_]+\/[A-Za-z_]+)':\s*\{\s*label/g)].map((m) => m[1]);
const DEFAULT = tzFile.match(/DEFAULT_TIMEZONE: TimezoneId = '([^']+)'/)?.[1];

const rawArgs = process.argv.slice(2);
const conn = await connect(rawArgs);
const args = withoutProd(rawArgs);
const all = args.includes('--all');
const tz = args.includes('--tz') ? args[args.indexOf('--tz') + 1] : DEFAULT;
const slug = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--tz');

if (!all && !slug) {
  console.error('Uso: npm run set-timezone -- <slug | --all> [--tz America/Rio_Branco] [--prod chave.json]');
  process.exit(1);
}
if (!SUPPORTED.includes(tz)) {
  console.error(`Fuso "${tz}" não suportado. Aceitos: ${SUPPORTED.join(', ')} (veja packages/shared/src/timezones.ts).`);
  process.exit(1);
}

// ---------- Firestore REST ----------
const BASE = conn.firestore;
const H = { Authorization: `Bearer ${conn.token}`, 'Content-Type': 'application/json' };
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
async function commit(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${BASE}:commit`, { method: 'POST', body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  }
}
/** Atualiza só os campos informados. */
const patch = (path, fields) => ({
  update: { name: `${conn.root}/${path}`, fields },
  updateMask: { fieldPaths: Object.keys(fields) },
});

// ---------- Hora local -> UTC (mesma lógica de packages/shared/src/calendar.ts) ----------
function partsInTz(instant, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
function zonedToUtc(date, minutes, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  const off = (t) => {
    const p = partsInTz(new Date(t), timeZone);
    const [py, pm, pd] = p.date.split('-').map(Number);
    return Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - t;
  };
  return new Date(guess - off(guess - off(guess)));
}

// ---------- Principal ----------
let tenantIds;
if (all) {
  tenantIds = (await list('tenants')).map((t) => t.id);
} else {
  const ref = await get(`slugs/${slug}`);
  if (!ref) {
    console.error(`Barbearia "${slug}" não encontrada${conn.prod ? ` no projeto ${conn.projectId}` : ' nos emuladores'}.`);
    process.exit(1);
  }
  tenantIds = [ref.tenantId];
}

for (const id of tenantIds) {
  const t = `tenants/${id}`;
  const tenant = await get(t);
  const appts = await list(`${t}/appointments`);
  const writes = [patch(t, { timezone: { stringValue: tz } })];
  for (const a of appts) {
    if (!a.date || typeof a.startMin !== 'number' || typeof a.endMin !== 'number') continue;
    writes.push(
      patch(`${t}/appointments/${a.id}`, {
        start: { timestampValue: zonedToUtc(a.date, a.startMin, tz).toISOString() },
        end: { timestampValue: zonedToUtc(a.date, a.endMin, tz).toISOString() },
      }),
    );
  }
  await commit(writes);
  console.log(`${tenant?.name ?? id}: ${tenant?.timezone || '(sem fuso)'} -> ${tz}, ${writes.length - 1} atendimento(s) ajustado(s).`);
}
console.log(
  'Pronto. A página pública pode levar até 5 minutos para refletir (cache). Quem estiver com o painel aberto deve recarregar a página.',
);
