import { z } from 'zod';

export const slugSchema = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use letras minúsculas, números e hífen');

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm');

/** Super admin cria uma loja e vincula o dono (que já precisa ter conta). */
export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  ownerEmail: z.string().email(),
  timezone: z.string().default('America/Sao_Paulo'),
  phone: z.string().max(20).optional(),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

/** Dono da loja define o papel de um membro da equipe (que já precisa ter conta). */
export const setRoleSchema = z.object({
  email: z.string().email(),
  role: z.enum(['owner', 'barber']),
});
export type SetRoleInput = z.infer<typeof setRoleSchema>;

export const signUploadSchema = z.object({
  kind: z.enum(['logo', 'services', 'professionals']),
});
export type SignUploadInput = z.infer<typeof signUploadSchema>;

export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(300).optional(),
  durationMin: z.number().int().min(5).max(480),
  priceCents: z.number().int().min(0),
  category: z.string().max(40).optional(),
  active: z.boolean(),
  order: z.number().int().min(0),
  imageUrl: z.string().url().optional(),
});
