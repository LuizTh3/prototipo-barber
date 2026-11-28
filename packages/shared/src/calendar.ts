import { WEEKDAYS, type Professional, type TimeOff, type TimeRange, type Weekday } from './types';
import { availableStarts } from './slots';

/** Partes de data/hora de um instante em um fuso. */
function partsInTz(instant: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const p = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** Data de hoje (YYYY-MM-DD) e minutos do dia no fuso da loja. */
export function nowInTz(timeZone: string, now = new Date()) {
  return partsInTz(now, timeZone);
}

/** Converte data + minutos locais da loja para o instante UTC. */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  // offset = diferença entre o "relógio local" do guess e o guess em UTC
  const offsetOf = (t: number) => {
    const p = partsInTz(new Date(t), timeZone);
    const [py, pm, pd] = p.date.split('-').map(Number) as [number, number, number];
    return Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - t;
  };
  const first = guess - offsetOf(guess);
  return new Date(guess - offsetOf(first)); // segunda passada cobre mudança de horário de verão
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** O profissional (ou a loja toda) está de folga nesta data? */
export function isDayOff(timeOffs: TimeOff[], professionalId: string, date: string): boolean {
  return timeOffs.some(
    (t) => (t.professionalId === null || t.professionalId === professionalId) && t.startDate <= date && date <= t.endDate,
  );
}

/** Expediente do profissional numa data, já considerando folgas. */
export function workRangesOn(
  pro: Pick<Professional, 'weekly'> & { id: string },
  date: string,
  timeOffs: TimeOff[],
): TimeRange[] {
  if (isDayOff(timeOffs, pro.id, date)) return [];
  return pro.weekly[weekdayOf(date)] ?? [];
}

export interface DayAvailabilityInput {
  date: string;
  professionals: (Pick<Professional, 'weekly' | 'serviceIds' | 'active'> & { id: string })[];
  timeOffs: TimeOff[];
  serviceIds: string[];
  durationMin: number;
  stepMin: number;
  /** Blocos ocupados por profissional nesta data. */
  busyByPro: Record<string, string[]>;
  /** Minuto mínimo do dia (antecedência). Use -1 se a data inteira já passou. */
  notBeforeMin: number;
}

/**
 * Horários livres de um dia: para cada horário de início, os profissionais
 * que fazem todos os serviços escolhidos e estão livres.
 */
export function dayAvailability(input: DayAvailabilityInput): Map<number, string[]> {
  const result = new Map<number, string[]>();
  if (input.notBeforeMin < 0) return result;
  const capable = input.professionals.filter(
    (p) => p.active && input.serviceIds.every((s) => p.serviceIds.includes(s)),
  );
  for (const pro of capable) {
    const ranges = workRangesOn(pro, input.date, input.timeOffs);
    const starts = availableStarts(ranges, input.busyByPro[pro.id] ?? [], input.durationMin, input.stepMin, input.notBeforeMin);
    for (const s of starts) result.set(s, [...(result.get(s) ?? []), pro.id]);
  }
  return new Map([...result.entries()].sort((a, b) => a[0] - b[0]));
}

/**
 * Minuto mínimo para agendar numa data, considerando a antecedência mínima.
 * -1 = a data inteira já está fora do prazo.
 */
export function notBeforeMinute(date: string, timeZone: string, minAdvanceMin: number, now = new Date()): number {
  const limit = partsInTz(new Date(now.getTime() + minAdvanceMin * 60_000), timeZone);
  if (date < limit.date) return -1;
  if (date > limit.date) return 0;
  return limit.minutes;
}
