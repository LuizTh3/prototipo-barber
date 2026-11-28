import { z } from 'zod';

/**
 * Fusos horários aceitos para uma barbearia (nomes IANA).
 *
 * Para liberar um fuso novo, basta acrescentar uma linha aqui e o mesmo nome na
 * lista `validTimezone` de firebase/firestore.rules. Todo o cálculo de agenda
 * (calendar.ts) já recebe o fuso como parâmetro.
 *
 * Referência dos fusos do Brasil: Fernando de Noronha (UTC−2), Brasília (UTC−3),
 * Amazonas/MT/MS/RO/RR (UTC−4) e Acre (UTC−5). Nenhum tem horário de verão desde 2019.
 */
export const TIMEZONES = {
  'America/Rio_Branco': { label: 'Acre (UTC−5)' },
  'America/Sao_Paulo': { label: 'Brasília (UTC−3)' },
} as const satisfies Record<string, { label: string }>;

export type TimezoneId = keyof typeof TIMEZONES;

/** Fuso de toda barbearia nova (e de quem não tem fuso gravado). */
export const DEFAULT_TIMEZONE: TimezoneId = 'America/Rio_Branco';

export const timezoneSchema = z.enum(Object.keys(TIMEZONES) as [TimezoneId, ...TimezoneId[]], {
  message: 'Fuso horário não suportado',
});

/** Fuso da loja, com o padrão quando o campo está vazio. */
export const tenantTimezone = (tenant: { timezone?: string } | null | undefined): string =>
  tenant?.timezone || DEFAULT_TIMEZONE;
