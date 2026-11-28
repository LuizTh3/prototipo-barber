import {
  addDays,
  cancelBookingSchema,
  clientLookupSchema,
  createBookingSchema,
  DEFAULT_BOOKING_RULES,
  isDayOff,
  lockId,
  notBeforeMinute,
  nowInTz,
  occupiedSlotKeys,
  tenantTimezone,
  toMinutes,
  weekdayOf,
  zonedToUtc,
  type Appointment,
  type BookingRules,
  type Professional,
  type Service,
  type Tenant,
  type TimeOff,
} from '@barber/shared';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Env } from './env';
import { Firestore, FirestoreError, type Write } from './firebase/firestore';

/** Rotas públicas de agendamento, por tenantId (obtido em GET /public/:slug). */
export const booking = new Hono<{ Bindings: Env }>();

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

interface ClientDoc {
  name: string;
  phone: string;
  upcoming?: { id: string; start: string }[];
}

/**
 * cancelTokenHash: link entregue ao cliente no agendamento online.
 * linkTokenHashes: links gerados pela equipe (ex.: mensagem de confirmação no WhatsApp),
 * inclusive para encaixes. Guardamos só o hash; o token só existe no link.
 */
type StoredAppointment = Appointment & { cancelTokenHash?: string; linkTokenHashes?: string[] };

export async function newLinkToken() {
  const token = randomToken();
  return { token, hash: await sha256(token) };
}

function assertId(...ids: string[]) {
  if (!ids.every((id) => ID_RE.test(id))) throw new HTTPException(404, { message: 'Não encontrado' });
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const clientIdOf = (e164: string) => e164.replace(/\D/g, '');

async function loadActiveTenant(fs: Firestore, tenantId: string) {
  const tenant = await fs.get<Tenant>(`tenants/${tenantId}`);
  if (!tenant || tenant.status !== 'active') throw new HTTPException(404, { message: 'Barbearia não encontrada' });
  return { ...tenant, bookingRules: { ...DEFAULT_BOOKING_RULES, ...tenant.bookingRules } as BookingRules };
}

// ---------- Horários ocupados ----------

/** GET /public/t/:tenantId/busy?date=YYYY-MM-DD&pros=a,b -> { busy: { [proId]: ["0900", ...] } } */
booking.get('/t/:tenantId/busy', async (c) => {
  const tenantId = c.req.param('tenantId');
  const date = c.req.query('date') ?? '';
  const pros = (c.req.query('pros') ?? '').split(',').filter(Boolean).slice(0, 30);
  assertId(tenantId, ...pros);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HTTPException(400, { message: 'Data inválida' });

  const fs = new Firestore(c.env);
  const docs = await fs.batchGet<{ slots?: string[] }>(pros.map((p) => `tenants/${tenantId}/busy/${p}_${date}`));
  const busy = Object.fromEntries(pros.map((p, i) => [p, docs[i]?.slots ?? []]));
  return c.json({ busy }, 200, { 'Cache-Control': 'no-store' });
});

// ---------- Autopreenchimento do nome ----------

// Limite simples por IP (memória do isolate; best-effort). Ver PENDENCIAS P12.
const lookupHits = new Map<string, { count: number; resetAt: number }>();
function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const hit = lookupHits.get(key);
  if (!hit || hit.resetAt < now) {
    lookupHits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++hit.count > max) throw new HTTPException(429, { message: 'Muitas tentativas. Aguarde um minuto.' });
}

/** Devolve só o PRIMEIRO nome de um telefone que já agendou nesta loja (regra LGPD, ARQUITETURA §10.1). */
booking.post('/t/:tenantId/client-lookup', async (c) => {
  const tenantId = c.req.param('tenantId');
  assertId(tenantId);
  rateLimit(`${c.req.header('CF-Connecting-IP') ?? 'local'}:${tenantId}`, 10, 60_000);
  const { phone } = clientLookupSchema.parse(await c.req.json());
  const fs = new Firestore(c.env);
  const client = await fs.get<ClientDoc>(`tenants/${tenantId}/clients/${clientIdOf(phone)}`);
  return c.json({ firstName: client?.name.split(/\s+/)[0] ?? null });
});

// ---------- Criar agendamento ----------

booking.post('/t/:tenantId/bookings', async (c) => {
  const tenantId = c.req.param('tenantId');
  assertId(tenantId);
  rateLimit(`book:${c.req.header('CF-Connecting-IP') ?? 'local'}`, 10, 60_000);
  const input = createBookingSchema.parse(await c.req.json());
  assertId(input.professionalId, ...input.serviceIds);

  const fs = new Firestore(c.env);
  const clientId = clientIdOf(input.phone);
  const [tenant, [pro, ...serviceDocs], timeOffs, client] = await Promise.all([
    loadActiveTenant(fs, tenantId),
    fs.batchGet<Professional & Service>([
      `tenants/${tenantId}/professionals/${input.professionalId}`,
      ...input.serviceIds.map((id) => `tenants/${tenantId}/services/${id}`),
    ]),
    fs.query<TimeOff>(`tenants/${tenantId}`, 'timeOff'),
    fs.get<ClientDoc>(`tenants/${tenantId}/clients/${clientId}`),
  ]);
  const rules = tenant.bookingRules;
  const tz = tenantTimezone(tenant);

  // Profissional e serviços válidos
  if (!pro || !pro.active) throw new HTTPException(409, { message: 'Este barbeiro não está disponível' });
  const services = serviceDocs as (Service & { id: string })[];
  if (services.some((s) => !s || !s.active)) throw new HTTPException(409, { message: 'Algum serviço escolhido não está disponível' });
  if (!input.serviceIds.every((id) => pro.serviceIds.includes(id))) {
    throw new HTTPException(409, { message: 'Este barbeiro não faz todos os serviços escolhidos' });
  }

  // Janela de datas e antecedência
  const today = nowInTz(tz).date;
  if (input.date < today || input.date > addDays(today, rules.maxAdvanceDays)) {
    throw new HTTPException(400, { message: `Agende com até ${rules.maxAdvanceDays} dias de antecedência` });
  }
  const startMin = toMinutes(input.start);
  const durationMin = services.reduce((sum, s) => sum + s.durationMin, 0);
  const endMin = startMin + durationMin;
  if (startMin < notBeforeMinute(input.date, tz, rules.minAdvanceMin)) {
    throw new HTTPException(400, { message: 'Este horário já não pode ser agendado' });
  }
  if (startMin % rules.slotStepMin !== 0) throw new HTTPException(400, { message: 'Horário inválido' });

  // Expediente e folgas
  const ranges = pro.weekly?.[weekdayOf(input.date)] ?? [];
  const fits = ranges.some((r) => toMinutes(r.start) <= startMin && endMin <= toMinutes(r.end));
  if (!fits || isDayOff(timeOffs, pro.id, input.date)) {
    throw new HTTPException(409, { message: 'O barbeiro não atende neste horário' });
  }

  // Limite de agendamentos futuros por telefone
  const nowIso = new Date().toISOString();
  const upcoming = (client?.upcoming ?? []).filter((u) => u.start > nowIso);
  if (upcoming.length >= rules.maxUpcomingPerPhone) {
    throw new HTTPException(409, {
      message: `Este telefone já tem ${upcoming.length} agendamento(s) futuro(s). Cancele um para agendar outro.`,
    });
  }

  // Grava tudo de uma vez: agendamento + travas + ocupação + cliente
  const appointmentId = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const token = randomToken();
  const slotKeys = occupiedSlotKeys(startMin, durationMin, rules.slotStepMin);
  const start = zonedToUtc(input.date, startMin, tz);
  const end = zonedToUtc(input.date, endMin, tz);

  const appointment: StoredAppointment = {
    professionalId: pro.id,
    professionalName: pro.name,
    clientId,
    clientSnapshot: { name: input.name, phone: input.phone },
    services: services.map((s) => ({ id: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin })),
    date: input.date,
    startMin,
    endMin,
    start: start.toISOString(),
    end: end.toISOString(),
    slotKeys,
    status: 'scheduled',
    totalCents: services.reduce((sum, s) => sum + s.priceCents, 0),
    source: 'online',
    cancelTokenHash: await sha256(token),
  };

  const base = `tenants/${tenantId}`;
  const writes: Write[] = [
    fs.create(`${base}/appointments/${appointmentId}`, { ...appointment, start, end }, ['createdAt']),
    ...slotKeys.map((k) => fs.create(`${base}/locks/${lockId(pro.id, input.date, k)}`, { appointmentId }, ['createdAt'])),
    fs.arrayOp(`${base}/busy/${pro.id}_${input.date}`, 'slots', 'add', slotKeys),
    fs.merge(
      `${base}/clients/${clientId}`,
      { name: input.name, phone: input.phone, upcoming: [...upcoming, { id: appointmentId, start: appointment.start }] },
      ['updatedAt'],
    ),
  ];

  try {
    await fs.commit(writes);
  } catch (e) {
    if (e instanceof FirestoreError && ['FAILED_PRECONDITION', 'ALREADY_EXISTS'].includes(e.grpcStatus)) {
      throw new HTTPException(409, { message: 'Esse horário acabou de ser reservado por outra pessoa. Escolha outro.' });
    }
    throw e;
  }

  return c.json({ appointmentId, token }, 201);
});

// ---------- Consultar e cancelar pelo link ----------

async function loadByToken(fs: Firestore, tenantId: string, appointmentId: string, token: string) {
  assertId(tenantId, appointmentId);
  const appt = await fs.get<StoredAppointment>(`tenants/${tenantId}/appointments/${appointmentId}`);
  const hash = await sha256(token);
  if (!appt || appt.source === 'block' || (appt.cancelTokenHash !== hash && !(appt.linkTokenHashes ?? []).includes(hash))) {
    throw new HTTPException(404, { message: 'Agendamento não encontrado' });
  }
  return appt;
}

booking.get('/t/:tenantId/bookings/:id', async (c) => {
  const fs = new Firestore(c.env);
  const { token } = cancelBookingSchema.parse({ token: c.req.query('token') ?? '' });
  const tenantId = c.req.param('tenantId');
  const [appt, tenant] = await Promise.all([
    loadByToken(fs, tenantId, c.req.param('id'), token),
    loadActiveTenant(fs, tenantId),
  ]);
  // Só o que o cliente precisa ver (sem hashes, comissão, estornos etc.)
  const publicData = {
    professionalName: appt.professionalName,
    clientSnapshot: { name: appt.clientSnapshot.name, phone: '' },
    services: appt.services,
    date: appt.date,
    startMin: appt.startMin,
    endMin: appt.endMin,
    start: appt.start,
    end: appt.end,
    status: appt.status,
    totalCents: appt.totalCents,
    source: appt.source,
    confirmedBy: appt.confirmedBy,
  };
  const cancelDeadline = new Date(new Date(appt.start).getTime() - tenant.bookingRules.cancelUntilMin * 60_000);
  return c.json(
    {
      ...publicData,
      canConfirm: appt.status === 'scheduled' && Date.now() < new Date(appt.start).getTime(),
      tenant: { name: tenant.name, phone: tenant.phone, address: tenant.address, slug: tenant.slug, timezone: tenantTimezone(tenant), theme: tenant.theme ?? 'cobre' },
      canCancel: (appt.status === 'scheduled' || appt.status === 'confirmed') && Date.now() <= cancelDeadline.getTime(),
      cancelDeadline: cancelDeadline.toISOString(),
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
});

/** O cliente confirma a presença pelo link (ex.: recebido na mensagem do WhatsApp). */
booking.post('/t/:tenantId/bookings/:id/confirm', async (c) => {
  const fs = new Firestore(c.env);
  const tenantId = c.req.param('tenantId');
  const appointmentId = c.req.param('id');
  const { token } = cancelBookingSchema.parse(await c.req.json());
  const appt = await loadByToken(fs, tenantId, appointmentId, token);
  if (appt.status === 'confirmed') return c.json({ ok: true, already: true });
  if (appt.status !== 'scheduled') throw new HTTPException(409, { message: 'Este agendamento não pode mais ser confirmado' });
  if (Date.now() >= new Date(appt.start).getTime()) throw new HTTPException(409, { message: 'O horário já passou' });
  await fs.commit([
    fs.merge(`tenants/${tenantId}/appointments/${appointmentId}`, { status: 'confirmed', confirmedBy: 'client' }, [
      'confirmedAt',
      'updatedAt',
    ]),
  ]);
  return c.json({ ok: true });
});

booking.post('/t/:tenantId/bookings/:id/cancel', async (c) => {
  const fs = new Firestore(c.env);
  const tenantId = c.req.param('tenantId');
  const appointmentId = c.req.param('id');
  const { token } = cancelBookingSchema.parse(await c.req.json());
  const [appt, tenant] = await Promise.all([loadByToken(fs, tenantId, appointmentId, token), loadActiveTenant(fs, tenantId)]);

  if (appt.status !== 'scheduled' && appt.status !== 'confirmed') {
    throw new HTTPException(409, { message: 'Este agendamento não pode mais ser cancelado' });
  }
  const deadline = new Date(appt.start).getTime() - tenant.bookingRules.cancelUntilMin * 60_000;
  if (Date.now() > deadline) {
    throw new HTTPException(409, {
      message: `O cancelamento online vai até ${tenant.bookingRules.cancelUntilMin / 60} h antes. Fale com a barbearia.`,
    });
  }

  const base = `tenants/${tenantId}`;
  const client = await fs.get<ClientDoc>(`${base}/clients/${appt.clientId}`);
  await fs.commit([
    fs.merge(`${base}/appointments/${appointmentId}`, { status: 'canceled', canceledBy: 'client' }, ['canceledAt', 'updatedAt']),
    ...appt.slotKeys.map((k) => fs.remove(`${base}/locks/${lockId(appt.professionalId, appt.date, k)}`)),
    fs.arrayOp(`${base}/busy/${appt.professionalId}_${appt.date}`, 'slots', 'remove', appt.slotKeys),
    ...(client
      ? [fs.merge(`${base}/clients/${appt.clientId}`, { upcoming: (client.upcoming ?? []).filter((u) => u.id !== appointmentId) })]
      : []),
  ]);
  return c.json({ ok: true });
});
