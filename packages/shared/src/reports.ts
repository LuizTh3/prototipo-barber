import type { Appointment, AppointmentStatus, PaymentMethod } from './types';

/** Rateio do valor pago entre os serviços, proporcional ao preço de tabela (centavos exatos). */
export function splitPaidByService(a: Pick<Appointment, 'services' | 'totalCents'>, paidCents: number) {
  let distributed = 0;
  return a.services.map((s, i) => {
    const cents =
      i === a.services.length - 1 ? paidCents - distributed : Math.round((paidCents * s.priceCents) / (a.totalCents || 1));
    distributed += cents;
    return { id: s.id, name: s.name, cents };
  });
}

export interface ReportFilters {
  professionalId?: string;
  serviceId?: string;
  paymentMethod?: PaymentMethod;
  statuses: AppointmentStatus[];
}

/** Campos do atendimento que o relatório usa (start pode ser Timestamp; não é usado aqui). */
export type ReportAppointment = Pick<
  Appointment,
  | 'professionalId'
  | 'professionalName'
  | 'clientSnapshot'
  | 'services'
  | 'date'
  | 'startMin'
  | 'status'
  | 'totalCents'
  | 'source'
  | 'paidCents'
  | 'discountCents'
  | 'paymentMethod'
  | 'commissionPct'
> & { id: string };

export interface ReportRow {
  id: string;
  date: string;
  startMin: number;
  client: string;
  professionalId: string;
  professional: string;
  services: string;
  status: AppointmentStatus;
  paymentMethod?: PaymentMethod;
  listCents: number;
  discountCents: number;
  /** Valor considerado (pago; ou a parte do serviço filtrado). */
  revenueCents: number;
  commissionCents: number;
}

interface Group {
  count: number;
  revenueCents: number;
}

export interface Report {
  rows: ReportRow[];
  revenueCents: number;
  discountCents: number;
  count: number; // concluídos
  noShows: number;
  canceled: number;
  commissionCents: number;
  byDay: Record<string, Group>;
  byPayment: Partial<Record<PaymentMethod, Group>>;
  byService: Record<string, Group & { name: string }>;
  byProfessional: Record<string, Group & { name: string; commissionCents: number; noShows: number }>;
}

/**
 * Monta o relatório a partir dos atendimentos do período.
 * - Faturamento e comissão: só atendimentos concluídos.
 * - Comissão: % gravado na conclusão; se não houver (dados antigos), usa o % atual do cadastro.
 * - Com filtro de serviço: entram os atendimentos com aquele serviço, e o valor é a parte dele.
 */
export function buildReport(
  appointments: ReportAppointment[],
  filters: ReportFilters,
  currentCommissionPct: (professionalId: string) => number,
): Report {
  const r: Report = {
    rows: [],
    revenueCents: 0,
    discountCents: 0,
    count: 0,
    noShows: 0,
    canceled: 0,
    commissionCents: 0,
    byDay: {},
    byPayment: {},
    byService: {},
    byProfessional: {},
  };

  const list = appointments
    .filter((a) => a.source !== 'block')
    .filter((a) => filters.statuses.includes(a.status))
    .filter((a) => !filters.professionalId || a.professionalId === filters.professionalId)
    .filter((a) => !filters.serviceId || a.services.some((s) => s.id === filters.serviceId))
    .filter((a) => !filters.paymentMethod || a.paymentMethod === filters.paymentMethod)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);

  for (const a of list) {
    const done = a.status === 'completed';
    const paid = done ? (a.paidCents ?? 0) : 0;
    const shares = splitPaidByService(a, paid);
    const revenue = filters.serviceId ? (shares.find((s) => s.id === filters.serviceId)?.cents ?? 0) : paid;
    const pct = a.commissionPct ?? currentCommissionPct(a.professionalId);
    const commission = done ? Math.round((revenue * pct) / 100) : 0;

    r.rows.push({
      id: a.id,
      date: a.date,
      startMin: a.startMin,
      client: a.clientSnapshot.name,
      professionalId: a.professionalId,
      professional: a.professionalName,
      services: a.services.map((s) => s.name).join(' + '),
      status: a.status,
      paymentMethod: a.paymentMethod,
      listCents: a.totalCents,
      discountCents: done ? (a.discountCents ?? 0) : 0,
      revenueCents: revenue,
      commissionCents: commission,
    });

    const pro = (r.byProfessional[a.professionalId] ??= {
      name: a.professionalName,
      count: 0,
      revenueCents: 0,
      commissionCents: 0,
      noShows: 0,
    });

    if (a.status === 'no_show') {
      r.noShows++;
      pro.noShows++;
    }
    if (a.status === 'canceled') r.canceled++;
    if (!done) continue;

    r.count++;
    r.revenueCents += revenue;
    r.discountCents += a.discountCents ?? 0;
    r.commissionCents += commission;
    pro.count++;
    pro.revenueCents += revenue;
    pro.commissionCents += commission;

    const day = (r.byDay[a.date] ??= { count: 0, revenueCents: 0 });
    day.count++;
    day.revenueCents += revenue;

    if (a.paymentMethod) {
      const pay = (r.byPayment[a.paymentMethod] ??= { count: 0, revenueCents: 0 });
      pay.count++;
      pay.revenueCents += revenue;
    }

    for (const s of shares) {
      if (filters.serviceId && s.id !== filters.serviceId) continue;
      const g = (r.byService[s.id] ??= { name: s.name, count: 0, revenueCents: 0 });
      g.count++;
      g.revenueCents += s.cents;
    }
  }
  return r;
}
