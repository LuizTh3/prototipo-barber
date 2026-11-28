/**
 * Dados da área do super admin: lojas + cobrança (billing/). Planejamento: docs/PLATAFORMA-ADMIN.md.
 * O super admin grava direto no Firestore (as regras só liberam para ele).
 */
import {
  addDays,
  BILLING_METHODS,
  debtCents,
  daysLeft,
  extendPaidUntil,
  monthlyEquivalentCents,
  nowInTz,
  PLANS,
  situationOf,
  tenantTimezone,
  type BillingEvent,
  type BillingInfo,
  type BillingMethod,
  type PlanId,
  type Situation,
  type Tenant,
  type TenantStatus,
} from '@barber/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, orderBy, query, writeBatch } from 'firebase/firestore';
import { useAuth } from '@/auth/AuthProvider';
import { db } from '@/lib/db';

export type TenantRow = Tenant & {
  id: string;
  billing: BillingInfo;
  today: string;
  situation: Situation;
  daysLeft: number | null;
  debtCents: number;
  monthlyCents: number;
};

/** Remove undefined (o Firestore não aceita). */
const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

function toRow(id: string, tenant: Tenant, billing: BillingInfo | undefined): TenantRow {
  const today = nowInTz(tenantTimezone(tenant)).date;
  const plan = tenant.plan && tenant.plan !== 'free' ? tenant.plan : undefined;
  const b: BillingInfo = billing ?? { contact: {}, priceCents: plan ? PLANS[plan].priceCents : 0 };
  return {
    ...tenant,
    id,
    billing: b,
    today,
    situation: situationOf(tenant, today),
    daysLeft: daysLeft(tenant, today),
    debtCents: debtCents(tenant, b, today),
    monthlyCents: tenant.status === 'active' ? monthlyEquivalentCents(tenant.plan, b.priceCents) : 0,
  };
}

export function useTenantsAdmin() {
  return useQuery({
    queryKey: ['platform', 'tenants'],
    staleTime: 60_000,
    queryFn: async () => {
      const [tenants, billing] = await Promise.all([getDocs(collection(db, 'tenants')), getDocs(collection(db, 'billing'))]);
      const byId = new Map(billing.docs.map((d) => [d.id, d.data() as BillingInfo]));
      return tenants.docs.map((d) => toRow(d.id, d.data() as Tenant, byId.get(d.id)));
    },
  });
}

export type EventRow = BillingEvent & { id: string };

export function useTenantAdmin(id: string) {
  return useQuery({
    queryKey: ['platform', 'tenant', id],
    queryFn: async () => {
      const [t, b, ev] = await Promise.all([
        getDoc(doc(db, 'tenants', id)),
        getDoc(doc(db, 'billing', id)),
        getDocs(query(collection(db, 'billing', id, 'events'), orderBy('at', 'desc'))),
      ]);
      if (!t.exists()) throw new Error('Barbearia não encontrada');
      return {
        row: toRow(id, t.data() as Tenant, b.exists() ? (b.data() as BillingInfo) : undefined),
        events: ev.docs.map((d) => ({ id: d.id, ...(d.data() as BillingEvent) })),
      };
    },
  });
}

/** Grava a mudança na loja + cobrança + histórico num lote só (tudo ou nada). */
function usePlatformMutation<V>(build: (v: V, ctx: { by: string; batch: ReturnType<typeof writeBatch> }) => void) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (v: V) => {
      const batch = writeBatch(db);
      build(v, { by: user?.email ?? 'super admin', batch });
      await batch.commit();
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['platform'] }),
  });
}

const eventRef = (tenantId: string) => doc(collection(db, 'billing', tenantId, 'events'));
const now = () => new Date().toISOString();

/** Pagamento: estende "ativa até" por N períodos do plano (P39) e registra no histórico. */
export function useRegisterPayment() {
  return usePlatformMutation<{
    row: TenantRow;
    plan: PlanId;
    date: string;
    amountCents: number;
    method: BillingMethod;
    periods: number;
    note?: string;
  }>(({ row, plan, date, amountCents, method, periods, note }, { by, batch }) => {
    const days = (PLANS[plan].days ?? 0) * periods;
    const toDate = days > 0 ? extendPaidUntil(row.paidUntil, days, row.today) : (row.paidUntil ?? null);
    batch.update(doc(db, 'tenants', row.id), { plan, paidUntil: toDate });
    batch.set(
      doc(db, 'billing', row.id),
      clean({ ...row.billing, lastPayment: { date, amountCents, method }, updatedAt: now() }),
    );
    batch.set(
      eventRef(row.id),
      clean({ type: 'payment', at: now(), by, date, amountCents, method, days, plan, fromDate: row.paidUntil ?? null, toDate, note } satisfies BillingEvent),
    );
  });
}

/** Adicionar (ou tirar, com número negativo) dias de uso. */
export function useExtend() {
  return usePlatformMutation<{ row: TenantRow; days: number; note?: string }>(({ row, days, note }, { by, batch }) => {
    const toDate = extendPaidUntil(row.paidUntil, days, row.today);
    batch.update(doc(db, 'tenants', row.id), { paidUntil: toDate });
    batch.set(
      eventRef(row.id),
      clean({ type: 'extend', at: now(), by, days, fromDate: row.paidUntil ?? null, toDate, note } satisfies BillingEvent),
    );
  });
}

/** Suspender, reativar ou encerrar. */
export function useSetStatus() {
  return usePlatformMutation<{ row: TenantRow; status: TenantStatus; note?: string }>(({ row, status, note }, { by, batch }) => {
    batch.update(doc(db, 'tenants', row.id), { status });
    const type = status === 'active' ? 'reactivate' : status === 'suspended' ? 'suspend' : 'close';
    batch.set(eventRef(row.id), clean({ type, at: now(), by, note } satisfies BillingEvent));
  });
}

/** Contato, valor, tolerância, notas e plano. */
export function useSaveSubscription() {
  return usePlatformMutation<{
    row: TenantRow;
    billing: Partial<BillingInfo>;
    /** Sem plano = não mexe no plano (ex.: só salvar o contato). */
    plan?: PlanId;
    graceDays?: number;
  }>(({ row, billing, plan, graceDays }, { by, batch }) => {
    const tenantChanges = clean({ ...(plan && { plan }), ...(graceDays !== undefined && { graceDays }) });
    if (Object.keys(tenantChanges).length) batch.update(doc(db, 'tenants', row.id), tenantChanges);
    batch.set(doc(db, 'billing', row.id), clean({ ...row.billing, ...billing, updatedAt: now() }));
    if (plan && plan !== row.plan) {
      batch.set(eventRef(row.id), clean({ type: 'plan_change', at: now(), by, plan, note: `De ${planLabel(row.plan)} para ${PLANS[plan].label}` } satisfies BillingEvent));
    }
  });
}

/** Estorna um pagamento lançado errado: devolve a data e marca o original (nada é apagado). */
export function useReversePayment() {
  return usePlatformMutation<{ row: TenantRow; payment: EventRow; events: EventRow[]; note?: string }>(
    ({ row, payment, events, note }, { by, batch }) => {
      const days = payment.days ?? 0;
      const toDate = days && row.paidUntil ? addDays(row.paidUntil, -days) : (row.paidUntil ?? null);
      const ref = eventRef(row.id);
      batch.update(doc(db, 'tenants', row.id), { paidUntil: toDate });
      batch.update(doc(db, 'billing', row.id, 'events', payment.id), { reversedBy: ref.id });
      // Último pagamento válido depois do estorno
      const last = events.find((e) => e.type === 'payment' && !e.reversedBy && e.id !== payment.id);
      batch.set(
        doc(db, 'billing', row.id),
        clean({
          ...row.billing,
          lastPayment: last?.date && last.amountCents && last.method ? { date: last.date, amountCents: last.amountCents, method: last.method } : undefined,
          updatedAt: now(),
        }),
      );
      batch.set(
        ref,
        clean({ type: 'reversal', at: now(), by, amountCents: payment.amountCents, days: -days, fromDate: row.paidUntil ?? null, toDate, reverses: payment.id, note } satisfies BillingEvent),
      );
    },
  );
}

export const planLabel = (plan: Tenant['plan'] | undefined) => (plan && plan !== 'free' ? PLANS[plan].label : 'Sem plano');
export const methodLabel = (m: BillingMethod | undefined) => (m ? BILLING_METHODS[m] : '—');
