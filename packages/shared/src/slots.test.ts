import { describe, expect, it } from 'vitest';
import { availableStarts, lockId, occupiedSlotKeys } from './slots';
import { fromMinutes, toMinutes } from './time';

describe('occupiedSlotKeys', () => {
  it('ocupa blocos inteiros do passo', () => {
    expect(occupiedSlotKeys(toMinutes('14:00'), 30, 15)).toEqual(['1400', '1415']);
  });
  it('arredonda bloco parcial para cima', () => {
    expect(occupiedSlotKeys(toMinutes('14:00'), 40, 15)).toEqual(['1400', '1415', '1430']);
  });
  it('rejeita início fora da grade', () => {
    expect(() => occupiedSlotKeys(toMinutes('14:05'), 30, 15)).toThrow();
  });
});

describe('availableStarts', () => {
  const work = [
    { start: '09:00', end: '10:00' },
    { start: '13:00', end: '14:00' },
  ];

  it('lista inícios que cabem no expediente', () => {
    const r = availableStarts(work, [], 30, 15).map(fromMinutes);
    expect(r).toEqual(['09:00', '09:15', '09:30', '13:00', '13:15', '13:30']);
  });

  it('remove horários que colidem com blocos ocupados', () => {
    const r = availableStarts(work, ['0915'], 30, 15).map(fromMinutes);
    expect(r).toEqual(['09:30', '13:00', '13:15', '13:30']);
  });

  it('respeita antecedência mínima', () => {
    const r = availableStarts(work, [], 30, 15, toMinutes('09:20')).map(fromMinutes);
    expect(r).toEqual(['09:30', '13:00', '13:15', '13:30']);
  });
});

describe('lockId', () => {
  it('monta o ID da trava', () => {
    expect(lockId('p1', '2026-11-28', '1400')).toBe('p1_2026-11-28_1400');
  });
});
