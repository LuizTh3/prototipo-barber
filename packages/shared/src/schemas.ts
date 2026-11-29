import { z } from 'zod';
import { THEME_NAMES, WEEKDAYS, type Weekday } from './types';
import { toMinutes } from './time';
import { normalizePhoneBR } from './phone';
import { DEFAULT_TIMEZONE, timezoneSchema } from './timezones';
import { billingContactSchema, DEFAULT_TRIAL_DAYS, PLAN_IDS, type PlanId } from './billing';

export const slugSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use letras minúsculas, números e hífen');

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato AAAA-MM-DD');

/** Super admin cria uma loja e vincula o dono (que já precisa ter conta). */
export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  ownerEmail: z.string().email(),
  timezone: timezoneSchema.default(DEFAULT_TIMEZONE),
  phone: z.string().max(20).optional(),
  plan: z.enum(PLAN_IDS as [PlanId, ...PlanId[]]).default('trial'),
  /** Dias ativos a partir de hoje (0 = sem vencimento, para cortesia). */
  activeDays: z.number().int().min(0).max(3650).default(DEFAULT_TRIAL_DAYS),
  /** Valor combinado por período (centavos). Sem valor = preço de tabela. */
  priceCents: z.number().int().min(0).optional(),
  contact: billingContactSchema.optional(),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

/** Dono da loja define o papel de um membro da equipe (que já precisa ter conta). */
export const setRoleSchema = z.object({
  email: z.string().email(),
  role: z.enum(['owner', 'barber']),
});
export type SetRoleInput = z.infer<typeof setRoleSchema>;

export const signUploadSchema = z
  .object({
    kind: z.enum(['logo', 'services', 'professionals']),
    /** ID do serviço ou barbeiro: vira o nome do arquivo, e a foto nova substitui a antiga. */
    entityId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,40}$/)
      .optional(),
  })
  .refine((v) => v.kind === 'logo' || v.entityId, { message: 'Informe o entityId', path: ['entityId'] });
export type SignUploadInput = z.infer<typeof signUploadSchema>;

// ---------- Cadastros (Fase 1a) ----------

export const serviceSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(80),
  description: z.string().trim().max(300).optional(),
  durationMin: z.number().int().min(5, 'Mínimo 5 min').max(480, 'Máximo 8 h'),
  priceCents: z.number().int().min(0, 'Preço inválido'),
  category: z.string().trim().max(40).optional(),
  active: z.boolean(),
  order: z.number().int().min(0),
  imageUrl: z.string().url().optional(),
});
export type ServiceInput = z.infer<typeof serviceSchema>;

const timeRangeSchema = z
  .object({ start: timeSchema, end: timeSchema })
  .refine((r) => toMinutes(r.start) < toMinutes(r.end), 'O fim precisa ser depois do início');

/** Intervalos do dia em ordem e sem sobreposição. */
const dayRangesSchema = z
  .array(timeRangeSchema)
  .max(6)
  .refine((ranges) => {
    const sorted = [...ranges].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    return sorted.every((r, i) => i === 0 || toMinutes(sorted[i - 1]!.end) <= toMinutes(r.start));
  }, 'Os intervalos do dia não podem se sobrepor');

export const weeklySchema = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [d, dayRangesSchema.optional()])) as Record<
    Weekday,
    z.ZodOptional<typeof dayRangesSchema>
  >,
);

export const professionalSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(60),
  photoUrl: z.string().url().optional(),
  active: z.boolean(),
  serviceIds: z.array(z.string()).max(100),
  commissionPct: z.number().min(0).max(100),
  weekly: weeklySchema,
  order: z.number().int().min(0),
});
export type ProfessionalInput = z.infer<typeof professionalSchema>;

export const timeOffSchema = z
  .object({
    professionalId: z.string().nullable(),
    startDate: dateSchema,
    endDate: dateSchema,
    reason: z.string().trim().max(100).optional(),
  })
  .refine((t) => t.startDate <= t.endDate, { message: 'A data final precisa ser igual ou depois da inicial', path: ['endDate'] });
export type TimeOffInput = z.infer<typeof timeOffSchema>;

export const bookingRulesSchema = z.object({
  slotStepMin: z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30)]),
  minAdvanceMin: z.number().int().min(0).max(7 * 24 * 60),
  maxAdvanceDays: z.number().int().min(1).max(180),
  cancelUntilMin: z.number().int().min(0).max(7 * 24 * 60),
  maxUpcomingPerPhone: z.number().int().min(1).max(10),
});

export const tenantProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(160).optional(),
  theme: z.enum(THEME_NAMES),
  bookingRules: bookingRulesSchema,
  messageTemplates: z.object({ confirmation: z.string().max(1000, 'Mensagem muito longa (máx. 1000)') }).optional(),
});
export type TenantProfileInput = z.infer<typeof tenantProfileSchema>;

// ---------- Agendamento público (Fase 1b) ----------

export const phoneSchema = z
  .string()
  .transform((v, ctx) => {
    const n = normalizePhoneBR(v);
    if (!n) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Telefone inválido. Use DDD + número.' });
    return n ?? '';
  });

export const createBookingSchema = z.object({
  serviceIds: z.array(z.string().min(1)).min(1, 'Escolha um serviço').max(5),
  professionalId: z.string().min(1),
  date: dateSchema,
  start: timeSchema,
  name: z.string().trim().min(2, 'Informe seu nome').max(60),
  phone: phoneSchema,
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;

export const cancelBookingSchema = z.object({ token: z.string().min(16).max(128) });

export const clientLookupSchema = z.object({ phone: phoneSchema });

// ---------- Agenda interna (Fase 1c) ----------

/** Encaixe pelo painel: telefone opcional (cliente de balcão). */
export const walkInSchema = z.object({
  professionalId: z.string().min(1),
  serviceIds: z.array(z.string().min(1)).min(1, 'Escolha um serviço'),
  date: dateSchema,
  start: timeSchema,
  name: z.string().trim().min(2, 'Informe o nome do cliente').max(60),
  phone: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.replace(/\D/g, '')) return '';
      const n = normalizePhoneBR(v);
      if (!n) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Telefone inválido' });
      return n ?? '';
    }),
  notes: z.string().trim().max(200).optional(),
});
export type WalkInInput = z.input<typeof walkInSchema>;

/** Bloqueio de horário (almoço estendido, saída antecipada...). */
export const blockSchema = z
  .object({
    professionalId: z.string().min(1),
    date: dateSchema,
    start: timeSchema,
    end: timeSchema,
    reason: z.string().trim().max(60).optional(),
  })
  .refine((b) => toMinutes(b.start) < toMinutes(b.end), { message: 'O fim precisa ser depois do início', path: ['end'] });

export const clientSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(60),
  phone: phoneSchema,
  notes: z.string().trim().max(500, 'Máximo de 500 caracteres').optional(),
});
export type ClientInput = z.input<typeof clientSchema>;

export const completeSchema = z.object({
  paymentMethod: z.enum(['pix', 'cash', 'credit', 'debit']),
  discountCents: z.number().int().min(0),
});
