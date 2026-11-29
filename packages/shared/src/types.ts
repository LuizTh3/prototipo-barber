import type { PlanId } from './billing';
/** Papéis dentro de uma barbearia (gravados como custom claim `role`). */
export type Role = 'owner' | 'barber';

/** Custom claims do Firebase Auth. `superAdmin` é o dono da plataforma. */
export interface AuthClaims {
  tenantId?: string;
  role?: Role;
  superAdmin?: boolean;
}

/** Status manual. Vencimento e bloqueio por falta de pagamento são calculados (billing.ts). */
export type TenantStatus = 'active' | 'suspended' | 'closed';

export type Weekday = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
/** Índice = Date.getUTCDay() */
export const WEEKDAYS: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  sun: 'Domingo',
  mon: 'Segunda',
  tue: 'Terça',
  wed: 'Quarta',
  thu: 'Quinta',
  fri: 'Sexta',
  sat: 'Sábado',
};

/** Intervalo no formato "HH:mm" (horário local da loja). */
export interface TimeRange {
  start: string;
  end: string;
}

export type WeeklySchedule = Partial<Record<Weekday, TimeRange[]>>;

export interface BookingRules {
  slotStepMin: number;
  minAdvanceMin: number;
  maxAdvanceDays: number;
  cancelUntilMin: number;
  /** Máximo de agendamentos futuros por telefone (anti abuso). */
  maxUpcomingPerPhone: number;
}

/**
 * Temas visuais disponíveis (apps/web/src/temas.css).
 * Tema novo: blocos no temas.css + uma linha aqui + o nome na lista de `theme` do firestore.rules.
 */
export const THEME_NAMES = ['cobre', 'verde', 'rose', 'azul'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];
export const THEMES: { value: ThemeName; label: string; swatch: string; hint: string }[] = [
  { value: 'cobre', label: 'Cobre', swatch: '#A8582A', hint: 'Clássico de barbearia' },
  { value: 'verde', label: 'Verde-garrafa', swatch: '#1F5C4A', hint: 'Sóbrio e elegante' },
  { value: 'rose', label: 'Rosé', swatch: '#A8456A', hint: 'Salões de beleza e estética' },
  { value: 'azul', label: 'Azul-petróleo', swatch: '#1E5A7E', hint: 'Neutro, combina com tudo' },
];

export interface Tenant {
  name: string;
  /** Tema da barbearia: vale para o painel e a página pública. */
  theme?: ThemeName;
  slug: string;
  timezone: string;
  phone?: string;
  address?: string;
  logoUrl?: string;
  /** 'free' = lojas antigas, antes das assinaturas. */
  plan: PlanId | 'free';
  status: TenantStatus;
  /** Ativa até (YYYY-MM-DD, fuso da loja). Sem valor = sem vencimento. Só o super admin altera. */
  paidUntil?: string | null;
  /** Tolerância própria após o vencimento (padrão: DEFAULT_GRACE_DAYS). */
  graceDays?: number;
  /** Modelos de mensagem personalizados (vazio = padrão). */
  messageTemplates?: { confirmation?: string };
  bookingRules: BookingRules;
  ownerUid: string;
}

export interface Service {
  name: string;
  description?: string;
  durationMin: number;
  priceCents: number;
  category?: string;
  active: boolean;
  order: number;
  imageUrl?: string;
}

export interface Professional {
  name: string;
  photoUrl?: string;
  active: boolean;
  serviceIds: string[];
  commissionPct: number;
  /** Expediente semanal (horário local da loja). */
  weekly: WeeklySchedule;
  /** Conta vinculada (opcional): permite ao barbeiro ver a própria agenda. */
  uid?: string;
  order: number;
}

/** Folga/bloqueio por dias inteiros. professionalId null = loja inteira. */
export interface TimeOff {
  professionalId: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusivo)
  reason?: string;
}

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'canceled' | 'no_show';
export type PaymentMethod = 'pix' | 'cash' | 'credit' | 'debit';

export interface AppointmentService {
  id: string;
  name: string;
  priceCents: number;
  durationMin: number;
}

/**
 * online = cliente pela página pública; walk_in = encaixe pelo painel;
 * block = bloqueio de horário (sem cliente; ocupa a agenda do barbeiro).
 */
export type AppointmentSource = 'online' | 'walk_in' | 'block';

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  credit: 'Crédito',
  debit: 'Débito',
};

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  completed: 'Concluído',
  canceled: 'Cancelado',
  no_show: 'Faltou',
};

export interface Appointment {
  professionalId: string;
  professionalName: string;
  /** Telefone só com dígitos ("5511987654321"); vazio quando não informado. */
  clientId: string;
  clientSnapshot: { name: string; phone: string };
  services: AppointmentService[];
  date: string; // YYYY-MM-DD local
  startMin: number; // minutos do dia, local
  endMin: number;
  start: string; // ISO UTC (no Firestore: Timestamp)
  end: string;
  slotKeys: string[];
  status: AppointmentStatus;
  totalCents: number;
  source: AppointmentSource;
  notes?: string;
  // Preenchidos ao concluir:
  discountCents?: number;
  paidCents?: number;
  paymentMethod?: PaymentMethod;
  /** % de comissão do barbeiro no momento da conclusão (não muda se o cadastro mudar depois). */
  commissionPct?: number;
  canceledBy?: 'client' | 'staff';
  /** Quem confirmou a presença (o próprio cliente pelo link, ou a equipe). */
  confirmedBy?: 'client' | 'staff';
  /** Última vez que a equipe abriu o WhatsApp com a mensagem de confirmação. */
  confirmationSentAt?: string;
  /** Estornos feitos pelo dono (auditoria). */
  reversals?: { by: string; at: string; paidCents: number; paymentMethod?: PaymentMethod }[];
}

/** Cliente da barbearia (tenants/{t}/clients/{telefone só dígitos}). */
export interface Client {
  name: string;
  phone: string; // E.164
  notes?: string;
  visits?: number;
  noShows?: number;
  /** Agendamentos futuros (para o limite por telefone). */
  upcoming?: { id: string; start: string }[];
}

/** Totais do dia (tenants/{t}/stats/daily_{YYYY-MM-DD}), alimentados ao concluir/registrar falta. */
export interface DailyStats {
  revenueCents: number;
  count: number;
  noShows: number;
  byProfessional?: Record<string, { count: number; revenueCents: number }>;
  byService?: Record<string, { count: number; revenueCents: number }>;
  byPayment?: Partial<Record<PaymentMethod, number>>;
  lastAppointmentId: string;
}

export const statsDocId = (date: string) => `daily_${date}`;

export const DEFAULT_BOOKING_RULES: BookingRules = {
  slotStepMin: 15,
  minAdvanceMin: 60,
  maxAdvanceDays: 30,
  cancelUntilMin: 120,
  maxUpcomingPerPhone: 2,
};

/** Expediente padrão sugerido ao cadastrar um barbeiro. */
export const DEFAULT_WEEKLY: WeeklySchedule = {
  tue: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  wed: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  thu: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  fri: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  sat: [{ start: '08:00', end: '14:00' }],
};
