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
export const WEEKDAYS: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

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
}

export interface Tenant {
  name: string;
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
  uid?: string;
}

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'canceled' | 'no_show';
export type PaymentMethod = 'pix' | 'cash' | 'credit' | 'debit';

export const DEFAULT_BOOKING_RULES: BookingRules = {
  slotStepMin: 15,
  minAdvanceMin: 60,
  maxAdvanceDays: 30,
  cancelUntilMin: 120,
};

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
