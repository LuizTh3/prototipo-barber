/**
 * Assinaturas das barbearias (área do super admin). Planejamento: docs/PLATAFORMA-ADMIN.md.
 * Tudo aqui é cálculo puro: a situação da loja sai de `paidUntil` + tolerância + status manual.
 */
import { z } from 'zod';
import { addDays } from './calendar';

// ---------- Planos (P38) ----------

export type PlanId = 'trial' | 'monthly' | 'semiannual' | 'annual' | 'courtesy';

/** `days: null` = sem vencimento. Preço é o de tabela; cada loja pode ter o seu (billing.priceCents). */
export const PLANS: Record<PlanId, { label: string; priceCents: number; days: number | null }> = {
  trial: { label: 'Teste', priceCents: 0, days: 14 },
  monthly: { label: 'Mensal', priceCents: 3500, days: 30 },
  semiannual: { label: 'Semestral', priceCents: 18000, days: 180 },
  annual: { label: 'Anual', priceCents: 33600, days: 365 },
  courtesy: { label: 'Cortesia', priceCents: 0, days: null },
};
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
/** Planos pagos (os que geram cobrança e débito). */
export const PAID_PLANS: PlanId[] = ['monthly', 'semiannual', 'annual'];

export const DEFAULT_GRACE_DAYS = 5; // P37
export const DEFAULT_TRIAL_DAYS = 14; // P42
export const DUE_SOON_DAYS = 7;

// ---------- Formas de pagamento (P41) ----------

export type BillingMethod = 'pix' | 'cash' | 'card' | 'transfer' | 'boleto' | 'other';
export const BILLING_METHODS: Record<BillingMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  card: 'Cartão',
  transfer: 'Transferência',
  boleto: 'Boleto',
  other: 'Outro',
};

// ---------- Documentos ----------

/** billing/{tenantId}: só o super admin lê e grava. */
export interface BillingInfo {
  contact: { name?: string; phone?: string; email?: string; document?: string; city?: string; address?: string };
  /** Valor combinado com a loja por período do plano. */
  priceCents: number;
  /** Ajuste manual do débito (positivo soma, negativo abate). */
  balanceAdjustCents?: number;
  notes?: string;
  /** Data e valor do último pagamento (para a lista não precisar ler o histórico). */
  lastPayment?: { date: string; amountCents: number; method: BillingMethod };
  updatedAt?: string;
}

export type BillingEventType = 'create' | 'payment' | 'extend' | 'plan_change' | 'suspend' | 'reactivate' | 'close' | 'reversal';

export const BILLING_EVENT_LABELS: Record<BillingEventType, string> = {
  create: 'Loja criada',
  payment: 'Pagamento',
  extend: 'Dias adicionados',
  plan_change: 'Plano alterado',
  suspend: 'Suspensa',
  reactivate: 'Reativada',
  close: 'Encerrada',
  reversal: 'Estorno',
};

/** billing/{tenantId}/events/{id}: histórico. Não se apaga; erro se corrige com estorno. */
export interface BillingEvent {
  type: BillingEventType;
  at: string; // ISO
  by: string; // e-mail de quem registrou
  date?: string; // data do pagamento (YYYY-MM-DD)
  amountCents?: number;
  method?: BillingMethod;
  days?: number;
  /** "Ativa até" antes e depois do evento. */
  fromDate?: string | null;
  toDate?: string | null;
  plan?: PlanId;
  note?: string;
  /** Em um pagamento estornado: id do evento de estorno. */
  reversedBy?: string;
  /** Em um estorno: id do pagamento estornado. */
  reverses?: string;
}

// ---------- Situação ----------

export type Situation = 'trial' | 'ok' | 'due_soon' | 'overdue' | 'blocked' | 'suspended' | 'closed';

export const SITUATIONS: Record<Situation, { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'muted' }> = {
  trial: { label: 'Teste', tone: 'info' },
  ok: { label: 'Em dia', tone: 'success' },
  due_soon: { label: 'Vence em breve', tone: 'warning' },
  overdue: { label: 'Em atraso', tone: 'danger' },
  blocked: { label: 'Bloqueada', tone: 'danger' },
  suspended: { label: 'Suspensa', tone: 'muted' },
  closed: { label: 'Encerrada', tone: 'muted' },
};

export interface SubscriptionState {
  status: 'active' | 'suspended' | 'closed';
  plan?: PlanId | 'free';
  paidUntil?: string | null;
  graceDays?: number;
}

/** Dias entre duas datas YYYY-MM-DD (b − a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Dias até o vencimento (negativo = vencido). null = sem vencimento. */
export function daysLeft(s: SubscriptionState, today: string): number | null {
  return s.paidUntil ? diffDays(today, s.paidUntil) : null;
}

export function situationOf(s: SubscriptionState, today: string): Situation {
  if (s.status === 'closed') return 'closed';
  if (s.status === 'suspended') return 'suspended';
  const left = daysLeft(s, today);
  if (left === null || s.plan === 'courtesy') return 'ok';
  if (left < 0) return -left > (s.graceDays ?? DEFAULT_GRACE_DAYS) ? 'blocked' : 'overdue';
  if (s.plan === 'trial') return 'trial';
  return left <= DUE_SOON_DAYS ? 'due_soon' : 'ok';
}

/** A loja pode receber agendamentos online? (Situações que bloqueiam: P37.) */
export const isOperational = (sit: Situation) => !['blocked', 'suspended', 'closed'].includes(sit);

/** Prioridade na lista "Precisa de atenção" (menor = mais urgente). */
export const SITUATION_ORDER: Record<Situation, number> = {
  blocked: 0,
  overdue: 1,
  due_soon: 2,
  trial: 3,
  suspended: 4,
  ok: 5,
  closed: 6,
};

/**
 * Débito (P39): períodos vencidos × valor da loja, mais o ajuste manual.
 * Teste e cortesia vencidos não geram débito (só bloqueiam).
 */
export function debtCents(s: SubscriptionState, billing: Pick<BillingInfo, 'priceCents' | 'balanceAdjustCents'> | undefined, today: string): number {
  const adjust = billing?.balanceAdjustCents ?? 0;
  const plan = s.plan && s.plan !== 'free' ? PLANS[s.plan] : null;
  const left = daysLeft(s, today);
  if (s.status === 'closed' || !plan?.days || !PAID_PLANS.includes(s.plan as PlanId) || left === null || left >= 0) {
    return Math.max(0, adjust);
  }
  const periods = Math.ceil(-left / plan.days);
  return Math.max(0, periods * (billing?.priceCents ?? plan.priceCents) + adjust);
}

/**
 * Nova data "ativa até" ao estender. Conta a partir do vencimento atual, mesmo que já tenha passado,
 * para quem atrasou não ganhar dias (P39). Sem vencimento, conta a partir de hoje.
 */
export function extendPaidUntil(paidUntil: string | null | undefined, days: number, today: string): string {
  return addDays(paidUntil ?? today, days);
}

/** Receita mensal equivalente de uma loja (para o total do topo). */
export function monthlyEquivalentCents(plan: PlanId | 'free' | undefined, priceCents: number | undefined): number {
  const p = plan && plan !== 'free' ? PLANS[plan] : null;
  if (!p?.days || !PAID_PLANS.includes(plan as PlanId)) return 0;
  return Math.round(((priceCents ?? p.priceCents) * 30) / p.days);
}

// ---------- Validação dos formulários ----------

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');

export const billingContactSchema = z.object({
  name: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.union([z.string().trim().email('E-mail inválido'), z.literal('')]).optional(),
  document: z.string().trim().max(20).optional(),
  city: z.string().trim().max(60).optional(),
  address: z.string().trim().max(160).optional(),
});

export const paymentSchema = z.object({
  date: dateStr,
  amountCents: z.number().int().min(1, 'Informe o valor'),
  method: z.enum(Object.keys(BILLING_METHODS) as [BillingMethod, ...BillingMethod[]]),
  periods: z.number().int().min(0).max(24),
  note: z.string().trim().max(300).optional(),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const extendSchema = z.object({
  days: z.number().int().min(-365, 'Máximo 365 dias').max(3650, 'Máximo 10 anos').refine((d) => d !== 0, 'Informe os dias'),
  note: z.string().trim().max(300).optional(),
});
