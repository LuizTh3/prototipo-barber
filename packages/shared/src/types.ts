/** Papéis dentro de uma barbearia (gravados como custom claim `role`). */
export type Role = 'owner' | 'barber';

/** Custom claims do Firebase Auth. `superAdmin` é o dono da plataforma. */
export interface AuthClaims {
  tenantId?: string;
  role?: Role;
  superAdmin?: boolean;
}

export type TenantStatus = 'active' | 'suspended';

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

/** Temas visuais disponíveis (apps/web/src/temas.css). */
export type ThemeName = 'cobre' | 'verde';
export const THEMES: { value: ThemeName; label: string; swatch: string }[] = [
  { value: 'cobre', label: 'Cobre', swatch: '#A8582A' },
  { value: 'verde', label: 'Verde-garrafa', swatch: '#1F5C4A' },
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
  plan: 'free';
  status: TenantStatus;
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

export interface Appointment {
  professionalId: string;
  professionalName: string;
  clientId: string;
  clientSnapshot: { name: string; phone: string };
  services: AppointmentService[];
  date: string; // YYYY-MM-DD local
  startMin: number; // minutos do dia, local
  endMin: number;
  start: string; // ISO UTC
  end: string;
  slotKeys: string[];
  status: AppointmentStatus;
  totalCents: number;
  source: 'online' | 'walk_in' | 'admin';
}

export const DEFAULT_BOOKING_RULES: BookingRules = {
  slotStepMin: 15,
  minAdvanceMin: 60,
  maxAdvanceDays: 30,
  cancelUntilMin: 120,
  maxUpcomingPerPhone: 2,
};

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/** Expediente padrão sugerido ao cadastrar um barbeiro. */
export const DEFAULT_WEEKLY: WeeklySchedule = {
  tue: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  wed: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  thu: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  fri: [{ start: '09:00', end: '12:00' }, { start: '13:00', end: '19:00' }],
  sat: [{ start: '08:00', end: '14:00' }],
};
