import { addDays, statsDocId, weekdayOf, WEEKDAYS, type DailyStats, type PaymentMethod } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { collection, documentId, getDocs, limit, query, where } from 'firebase/firestore';
import { useAuth } from '@/auth/AuthProvider';
import { db } from '@/lib/db';

export interface Range {
  start: string; // YYYY-MM-DD
  end: string; // inclusivo
}

export type PeriodKey = 'today' | '7d' | 'month' | 'lastMonth' | '30d';

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: 'Hoje',
  '7d': 'Últimos 7 dias',
  month: 'Este mês',
  lastMonth: 'Mês passado',
  '30d': 'Últimos 30 dias',
};

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => addDays(monthStart(addDays(monthStart(d), 32)), -1);

export function periodRange(key: PeriodKey, today: string): Range {
  switch (key) {
    case 'today':
      return { start: today, end: today };
    case '7d':
      return { start: addDays(today, -6), end: today };
    case '30d':
      return { start: addDays(today, -29), end: today };
    case 'month':
      return { start: monthStart(today), end: today };
    case 'lastMonth': {
      const last = addDays(monthStart(today), -1);
      return { start: monthStart(last), end: last };
    }
  }
}

export function daysIn(r: Range): string[] {
  const out: string[] = [];
  for (let d = r.start; d <= r.end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Período imediatamente anterior, com o mesmo número de dias (para comparar). */
export function previousRange(r: Range): Range {
  const n = daysIn(r).length;
  return { start: addDays(r.start, -n), end: addDays(r.start, -1) };
}

export interface Summary {
  revenueCents: number;
  count: number;
  noShows: number;
  byDay: Record<string, number>;
  byProfessional: Record<string, { count: number; revenueCents: number }>;
  byService: Record<string, { count: number; revenueCents: number }>;
  byPayment: Partial<Record<PaymentMethod, number>>;
  byWeekday: Record<string, number>;
}

function merge<T extends Record<string, { count: number; revenueCents: number }>>(into: T, from?: T) {
  for (const [k, v] of Object.entries(from ?? {})) {
    const cur = into[k] ?? { count: 0, revenueCents: 0 };
    (into as Record<string, { count: number; revenueCents: number }>)[k] = {
      count: cur.count + (v.count ?? 0),
      revenueCents: cur.revenueCents + (v.revenueCents ?? 0),
    };
  }
}

/**
 * Soma dos totais diários de um período. Lê 1 documento por dia com movimento
 * (no máximo ~31 por mês), em vez de todos os atendimentos.
 */
export function useStatsSummary(range: Range | null) {
  const { claims } = useAuth();
  const tenantId = claims.tenantId;
  return useQuery({
    queryKey: ['stats', tenantId, range?.start, range?.end],
    enabled: Boolean(tenantId && range && claims.role === 'owner'),
    staleTime: 60_000,
    queryFn: async (): Promise<Summary> => {
      const snap = await getDocs(
        query(
          collection(db, 'tenants', tenantId!, 'stats'),
          where(documentId(), '>=', statsDocId(range!.start)),
          where(documentId(), '<=', statsDocId(range!.end)),
          limit(400),
        ),
      );
      const s: Summary = {
        revenueCents: 0,
        count: 0,
        noShows: 0,
        byDay: {},
        byProfessional: {},
        byService: {},
        byPayment: {},
        byWeekday: Object.fromEntries(WEEKDAYS.map((w) => [w, 0])),
      };
      for (const d of snap.docs) {
        const v = d.data() as DailyStats;
        const date = d.id.replace('daily_', '');
        s.revenueCents += v.revenueCents ?? 0;
        s.count += v.count ?? 0;
        s.noShows += v.noShows ?? 0;
        s.byDay[date] = v.revenueCents ?? 0;
        s.byWeekday[weekdayOf(date)] = (s.byWeekday[weekdayOf(date)] ?? 0) + (v.revenueCents ?? 0);
        merge(s.byProfessional, v.byProfessional);
        merge(s.byService, v.byService);
        for (const [m, c] of Object.entries(v.byPayment ?? {})) {
          s.byPayment[m as PaymentMethod] = (s.byPayment[m as PaymentMethod] ?? 0) + (c ?? 0);
        }
      }
      return s;
    },
  });
}

/** Variação percentual (null quando não há base de comparação). */
export function deltaPct(cur: number, prev: number): number | null {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
}
