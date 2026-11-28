import {
  coveringSlotKeys,
  lockId,
  statsDocId,
  toMinutes,
  zonedToUtc,
  type Appointment,
  type PaymentMethod,
  type Professional,
  type Service,
} from '@barber/shared';
import { FirebaseError } from 'firebase/app';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { db } from '@/lib/db';

/** Agendamento como vem do Firestore (datas como Timestamp). */
export type AppointmentDoc = Omit<Appointment, 'start' | 'end'> & { id: string; start: Timestamp; end: Timestamp };

/**
 * Agendamentos de um intervalo de datas, em TEMPO REAL: um agendamento feito
 * pela página pública aparece na agenda sem recarregar.
 */
export function useAppointments(startDate: string, endDate: string) {
  const { claims } = useAuth();
  const [data, setData] = useState<AppointmentDoc[] | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!claims.tenantId) return;
    setData(null);
    const q = query(
      collection(db, 'tenants', claims.tenantId, 'appointments'),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      orderBy('date'),
    );
    return onSnapshot(
      q,
      (snap) => setData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentDoc, 'id'>) }))),
      (err) => setError(err),
    );
  }, [claims.tenantId, startDate, endDate]);

  return { data, error, isLoading: data === null && !error };
}

// ---------- Escritas ----------

export class SlotTakenError extends Error {
  constructor() {
    super('Este horário já está ocupado para este barbeiro.');
  }
}

/** Lotes com travas falham com permission-denied quando a trava já existe (regra: trava não se sobrescreve). */
async function commitWithLocks(batch: WriteBatch) {
  try {
    await batch.commit();
  } catch (e) {
    if (e instanceof FirebaseError && e.code === 'permission-denied') throw new SlotTakenError();
    throw e;
  }
}

const base = (tenantId: string) => ['tenants', tenantId] as const;
const isoOf = (t: Timestamp | string) => (typeof t === 'string' ? t : t.toDate().toISOString());

interface ManualInput {
  tenantId: string;
  timezone: string;
  stepMin: number;
  professional: Professional & { id: string };
  date: string;
  start: string; // HH:mm
}

function reserve(
  batch: WriteBatch,
  { tenantId, timezone, stepMin, professional, date, start }: ManualInput,
  endMin: number,
  data: Partial<Appointment>,
) {
  const startMin = toMinutes(start);
  const slotKeys = coveringSlotKeys(startMin, endMin, stepMin);
  const ref = doc(collection(db, ...base(tenantId), 'appointments'));
  const startAt = zonedToUtc(date, startMin, timezone);

  batch.set(ref, {
    professionalId: professional.id,
    professionalName: professional.name,
    clientId: '',
    clientSnapshot: { name: '', phone: '' },
    services: [],
    totalCents: 0,
    ...data,
    date,
    startMin,
    endMin,
    start: Timestamp.fromDate(startAt),
    end: Timestamp.fromDate(zonedToUtc(date, endMin, timezone)),
    slotKeys,
    status: 'scheduled',
    createdAt: serverTimestamp(),
  });
  for (const k of slotKeys) {
    batch.set(doc(db, ...base(tenantId), 'locks', lockId(professional.id, date, k)), {
      appointmentId: ref.id,
      createdAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, ...base(tenantId), 'busy', `${professional.id}_${date}`), { slots: arrayUnion(...slotKeys) }, { merge: true });
  return { ref, startIso: startAt.toISOString() };
}

/** Encaixe: cliente atendido sem agendamento online. Pode ficar fora do expediente (o barbeiro decide). */
export async function createWalkIn(
  input: ManualInput & { services: (Service & { id: string })[]; name: string; phone: string; notes?: string },
) {
  const startMin = toMinutes(input.start);
  const duration = input.services.reduce((s, x) => s + x.durationMin, 0);
  const clientId = input.phone.replace(/\D/g, '');
  const batch = writeBatch(db);
  const { ref, startIso } = reserve(batch, input, startMin + duration, {
    source: 'walk_in',
    clientId,
    clientSnapshot: { name: input.name, phone: input.phone },
    services: input.services.map((s) => ({ id: s.id, name: s.name, priceCents: s.priceCents, durationMin: s.durationMin })),
    totalCents: input.services.reduce((s, x) => s + x.priceCents, 0),
    ...(input.notes && { notes: input.notes }),
  });
  if (clientId) {
    batch.set(
      doc(db, ...base(input.tenantId), 'clients', clientId),
      { name: input.name, phone: input.phone, upcoming: arrayUnion({ id: ref.id, start: startIso }), updatedAt: serverTimestamp() },
      { merge: true },
    );
  }
  await commitWithLocks(batch);
  return ref.id;
}

/** Bloqueio de horário: ocupa a agenda do barbeiro sem cliente. */
export async function createBlock(input: ManualInput & { end: string; reason?: string }) {
  const batch = writeBatch(db);
  const { ref } = reserve(batch, input, toMinutes(input.end), {
    source: 'block',
    clientSnapshot: { name: input.reason || 'Horário bloqueado', phone: '' },
  });
  await commitWithLocks(batch);
  return ref.id;
}

/** Libera travas e blocos ocupados (cancelamento). */
function release(batch: WriteBatch, tenantId: string, a: AppointmentDoc) {
  for (const k of a.slotKeys) batch.delete(doc(db, ...base(tenantId), 'locks', lockId(a.professionalId, a.date, k)));
  if (a.slotKeys.length) {
    batch.set(doc(db, ...base(tenantId), 'busy', `${a.professionalId}_${a.date}`), { slots: arrayRemove(...a.slotKeys) }, { merge: true });
  }
}

/** Remove o agendamento da lista de "futuros" do cliente (usada no limite por telefone). */
function dropUpcoming(batch: WriteBatch, tenantId: string, a: AppointmentDoc, extra: Record<string, unknown> = {}) {
  if (!a.clientId) return;
  batch.set(
    doc(db, ...base(tenantId), 'clients', a.clientId),
    { upcoming: arrayRemove({ id: a.id, start: isoOf(a.start) }), ...extra },
    { merge: true },
  );
}

export async function confirmAppointment(tenantId: string, a: AppointmentDoc) {
  const batch = writeBatch(db);
  batch.update(doc(db, ...base(tenantId), 'appointments', a.id), { status: 'confirmed', updatedAt: serverTimestamp() });
  await batch.commit();
}

export async function cancelAppointment(tenantId: string, a: AppointmentDoc) {
  const batch = writeBatch(db);
  batch.update(doc(db, ...base(tenantId), 'appointments', a.id), {
    status: 'canceled',
    canceledBy: 'staff',
    canceledAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  release(batch, tenantId, a);
  dropUpcoming(batch, tenantId, a);
  await batch.commit();
}

/**
 * Conclui o atendimento: registra o pagamento e soma nos totais do dia, no MESMO lote
 * (as regras conferem que o valor somado é igual ao pago).
 */
export async function completeAppointment(tenantId: string, a: AppointmentDoc, paymentMethod: PaymentMethod, discountCents: number) {
  const paidCents = Math.max(0, a.totalCents - discountCents);
  const batch = writeBatch(db);
  batch.update(doc(db, ...base(tenantId), 'appointments', a.id), {
    status: 'completed',
    paidCents,
    discountCents,
    paymentMethod,
    completedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Rateio do valor pago entre os serviços, proporcional ao preço de tabela (para o relatório por serviço).
  const byService: Record<string, { count: ReturnType<typeof increment>; revenueCents: ReturnType<typeof increment> }> = {};
  let distributed = 0;
  a.services.forEach((s, i) => {
    const share =
      i === a.services.length - 1 ? paidCents - distributed : Math.round((paidCents * s.priceCents) / (a.totalCents || 1));
    distributed += share;
    byService[s.id] = { count: increment(1), revenueCents: increment(share) };
  });

  batch.set(
    doc(db, ...base(tenantId), 'stats', statsDocId(a.date)),
    {
      revenueCents: increment(paidCents),
      count: increment(1),
      lastAppointmentId: a.id,
      byProfessional: { [a.professionalId]: { count: increment(1), revenueCents: increment(paidCents) } },
      byService,
      byPayment: { [paymentMethod]: increment(paidCents) },
    },
    { merge: true },
  );
  dropUpcoming(batch, tenantId, a, { visits: increment(1), lastVisitAt: a.start });
  await batch.commit();
}

/** Cliente não compareceu: conta nos totais, sem faturamento. O horário continua ocupado (já passou). */
export async function markNoShow(tenantId: string, a: AppointmentDoc) {
  const batch = writeBatch(db);
  batch.update(doc(db, ...base(tenantId), 'appointments', a.id), {
    status: 'no_show',
    noShowAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, ...base(tenantId), 'stats', statsDocId(a.date)), { noShows: increment(1), lastAppointmentId: a.id }, { merge: true });
  dropUpcoming(batch, tenantId, a, { noShows: increment(1) });
  await batch.commit();
}
