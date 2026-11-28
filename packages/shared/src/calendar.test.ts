import { describe, expect, it } from 'vitest';
import { addDays, dayAvailability, isDayOff, notBeforeMinute, weekdayOf, zonedToUtc } from './calendar';
import { formatPhoneBR, maskPhoneBR, normalizePhoneBR } from './phone';
import { createTenantSchema, professionalSchema, timeOffSchema } from './schemas';
import { DEFAULT_TIMEZONE, TIMEZONES } from './timezones';
import { fromMinutes } from './time';

const TZ = 'America/Sao_Paulo';

describe('datas e fuso', () => {
  it('weekdayOf', () => {
    expect(weekdayOf('2026-11-27')).toBe('fri');
    expect(weekdayOf('2026-11-29')).toBe('sun');
  });
  it('addDays vira o mês', () => expect(addDays('2026-11-30', 1)).toBe('2026-12-01'));
  it('zonedToUtc: 14:00 em São Paulo (UTC-3) = 17:00Z', () => {
    expect(zonedToUtc('2026-11-28', 14 * 60, TZ).toISOString()).toBe('2026-11-28T17:00:00.000Z');
  });
  it('zonedToUtc: 14:00 no Acre (UTC-5) = 19:00Z', () => {
    expect(zonedToUtc('2026-11-28', 14 * 60, 'America/Rio_Branco').toISOString()).toBe('2026-11-28T19:00:00.000Z');
  });
  it('loja nova nasce no fuso do Acre; fuso fora da lista é recusado', () => {
    const base = { name: 'Loja', slug: 'loja', ownerEmail: 'dono@exemplo.com' };
    expect(createTenantSchema.parse(base).timezone).toBe('America/Rio_Branco');
    expect(DEFAULT_TIMEZONE in TIMEZONES).toBe(true);
    expect(createTenantSchema.safeParse({ ...base, timezone: 'Europe/Lisbon' }).success).toBe(false);
  });
  it('todo fuso da lista é reconhecido pelo Intl', () => {
    for (const tz of Object.keys(TIMEZONES)) expect(() => new Intl.DateTimeFormat('pt-BR', { timeZone: tz })).not.toThrow();
  });
  it('notBeforeMinute respeita antecedência', () => {
    const now = new Date('2026-11-28T13:10:00Z'); // 10:10 em SP
    expect(notBeforeMinute('2026-11-28', TZ, 60, now)).toBe(11 * 60 + 10);
    expect(notBeforeMinute('2026-11-29', TZ, 60, now)).toBe(0);
    expect(notBeforeMinute('2026-11-27', TZ, 60, now)).toBe(-1);
  });
});

describe('folgas e disponibilidade', () => {
  const timeOffs = [
    { professionalId: 'p1', startDate: '2026-12-01', endDate: '2026-12-03' },
    { professionalId: null, startDate: '2026-12-25', endDate: '2026-12-25' },
  ];
  it('isDayOff por profissional e loja inteira', () => {
    expect(isDayOff(timeOffs, 'p1', '2026-12-02')).toBe(true);
    expect(isDayOff(timeOffs, 'p2', '2026-12-02')).toBe(false);
    expect(isDayOff(timeOffs, 'p2', '2026-12-25')).toBe(true);
  });

  const weekly = { sat: [{ start: '09:00', end: '10:00' }] };
  const pros = [
    { id: 'p1', active: true, serviceIds: ['corte', 'barba'], weekly },
    { id: 'p2', active: true, serviceIds: ['corte'], weekly },
    { id: 'p3', active: false, serviceIds: ['corte'], weekly },
  ];

  it('une horários e lista só barbeiros livres e capazes', () => {
    const r = dayAvailability({
      date: '2026-11-28', // sábado
      professionals: pros,
      timeOffs: [],
      serviceIds: ['corte'],
      durationMin: 30,
      stepMin: 15,
      busyByPro: { p1: ['0900'] },
      notBeforeMin: 0,
    });
    expect([...r.entries()].map(([m, ids]) => [fromMinutes(m), ids])).toEqual([
      ['09:00', ['p2']],
      ['09:15', ['p1', 'p2']],
      ['09:30', ['p1', 'p2']],
    ]);
  });

  it('serviço que só um faz filtra os barbeiros', () => {
    const r = dayAvailability({
      date: '2026-11-28',
      professionals: pros,
      timeOffs: [],
      serviceIds: ['corte', 'barba'],
      durationMin: 60,
      stepMin: 15,
      busyByPro: {},
      notBeforeMin: 0,
    });
    expect([...r.entries()]).toEqual([[540, ['p1']]]);
  });
});

describe('telefone', () => {
  it('normaliza formatos comuns', () => {
    expect(normalizePhoneBR('(11) 98765-4321')).toBe('+5511987654321');
    expect(normalizePhoneBR('+55 11 98765 4321')).toBe('+5511987654321');
    expect(normalizePhoneBR('1132654321')).toBe('+551132654321');
    expect(normalizePhoneBR('12345')).toBeNull();
    expect(normalizePhoneBR('11 88765-4321')).toBeNull();
  });
  it('formata e mascara', () => {
    expect(formatPhoneBR('+5511987654321')).toBe('(11) 98765-4321');
    expect(maskPhoneBR('119876')).toBe('(11) 9876');
    expect(maskPhoneBR('11987654321')).toBe('(11) 98765-4321');
  });
});

describe('schemas', () => {
  it('rejeita intervalos sobrepostos no expediente', () => {
    const base = { name: 'Zé', active: true, serviceIds: [], commissionPct: 40, order: 0 };
    expect(
      professionalSchema.safeParse({
        ...base,
        weekly: { mon: [{ start: '09:00', end: '12:00' }, { start: '11:00', end: '13:00' }] },
      }).success,
    ).toBe(false);
    expect(
      professionalSchema.safeParse({
        ...base,
        weekly: { mon: [{ start: '13:00', end: '18:00' }, { start: '09:00', end: '12:00' }] },
      }).success,
    ).toBe(true);
  });
  it('folga com fim antes do início é inválida', () => {
    expect(timeOffSchema.safeParse({ professionalId: null, startDate: '2026-12-05', endDate: '2026-12-01' }).success).toBe(false);
  });
});
