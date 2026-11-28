import { describe, expect, it } from 'vitest';
import { buildReport, splitPaidByService, type ReportAppointment } from './reports';

const base = {
  professionalId: 'ze',
  professionalName: 'Zé',
  clientSnapshot: { name: 'Ana', phone: '' },
  startMin: 600,
  source: 'online' as const,
};
const corte = { id: 'corte', name: 'Corte', priceCents: 4500, durationMin: 30 };
const barba = { id: 'barba', name: 'Barba', priceCents: 3000, durationMin: 20 };

const appts: ReportAppointment[] = [
  // corte + barba, R$ 75 com R$ 15 de desconto -> pago R$ 60, comissão gravada 40%
  { ...base, id: 'a', date: '2026-11-01', services: [corte, barba], totalCents: 7500, status: 'completed', paidCents: 6000, discountCents: 1500, paymentMethod: 'pix', commissionPct: 40 },
  // corte, sem % gravado -> usa o atual (50%)
  { ...base, id: 'b', date: '2026-11-01', professionalId: 'jo', professionalName: 'João', services: [corte], totalCents: 4500, status: 'completed', paidCents: 4500, paymentMethod: 'cash' },
  { ...base, id: 'c', date: '2026-11-02', services: [corte], totalCents: 4500, status: 'no_show' },
  { ...base, id: 'd', date: '2026-11-02', services: [corte], totalCents: 4500, status: 'canceled' },
  { ...base, id: 'e', date: '2026-11-02', services: [], totalCents: 0, status: 'scheduled', source: 'block' },
];

const all = { statuses: ['completed', 'no_show', 'canceled'] as const };
const pct = (id: string) => (id === 'jo' ? 50 : 30);

describe('splitPaidByService', () => {
  it('rateia proporcional e fecha os centavos', () => {
    const s = splitPaidByService({ services: [corte, barba], totalCents: 7500 }, 6000);
    expect(s.map((x) => x.cents)).toEqual([3600, 2400]);
    expect(s.reduce((t, x) => t + x.cents, 0)).toBe(6000);
  });
  it('não perde centavo em divisão quebrada', () => {
    const s = splitPaidByService({ services: [corte, corte, corte], totalCents: 13500 }, 1000);
    expect(s.reduce((t, x) => t + x.cents, 0)).toBe(1000);
  });
});

describe('buildReport', () => {
  it('soma faturamento, comissão e contagens', () => {
    const r = buildReport(appts, { statuses: [...all.statuses] }, pct);
    expect(r.revenueCents).toBe(10500);
    expect(r.count).toBe(2);
    expect(r.noShows).toBe(1);
    expect(r.canceled).toBe(1);
    expect(r.discountCents).toBe(1500);
    expect(r.commissionCents).toBe(2400 + 2250); // 40% de 60 + 50% de 45 (atual)
    expect(r.byPayment.pix?.revenueCents).toBe(6000);
    expect(r.byService.corte).toEqual({ name: 'Corte', count: 2, revenueCents: 3600 + 4500 });
    expect(r.byProfessional.ze?.noShows).toBe(1);
    expect(r.rows.find((x) => x.id === 'e')).toBeUndefined(); // bloqueios não entram
  });

  it('filtro por serviço usa só a parte do serviço', () => {
    const r = buildReport(appts, { statuses: ['completed'], serviceId: 'barba' }, pct);
    expect(r.count).toBe(1);
    expect(r.revenueCents).toBe(2400);
    expect(Object.keys(r.byService)).toEqual(['barba']);
  });

  it('filtro por barbeiro e forma de pagamento', () => {
    expect(buildReport(appts, { statuses: ['completed'], professionalId: 'jo' }, pct).revenueCents).toBe(4500);
    expect(buildReport(appts, { statuses: ['completed'], paymentMethod: 'pix' }, pct).count).toBe(1);
  });
});
