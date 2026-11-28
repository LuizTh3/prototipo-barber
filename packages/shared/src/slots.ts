import type { TimeRange } from './types';
import { slotKey, toMinutes } from './time';

/**
 * Blocos de agenda ocupados por um atendimento.
 * Ex.: início 14:00, 30 min, passo 15 -> ["1400", "1415"].
 * Um atendimento que não fecha múltiplo do passo ocupa o bloco parcial inteiro.
 */
export function occupiedSlotKeys(startMin: number, durationMin: number, stepMin: number): string[] {
  if (stepMin <= 0) throw new Error('stepMin deve ser > 0');
  if (startMin % stepMin !== 0) throw new Error('Início fora da grade de horários');
  const keys: string[] = [];
  for (let t = startMin; t < startMin + durationMin; t += stepMin) keys.push(slotKey(t));
  return keys;
}

/**
 * Como occupiedSlotKeys, mas aceita início fora da grade (encaixe/bloqueio pelo painel):
 * ocupa todos os blocos que o intervalo toca.
 */
export function coveringSlotKeys(startMin: number, endMin: number, stepMin: number): string[] {
  const keys: string[] = [];
  for (let t = Math.floor(startMin / stepMin) * stepMin; t < endMin; t += stepMin) keys.push(slotKey(t));
  return keys;
}

/** ID do documento-trava: {professionalId}_{YYYY-MM-DD}_{HHmm} */
export function lockId(professionalId: string, date: string, key: string): string {
  return `${professionalId}_${date}_${key}`;
}

/**
 * Horários de início disponíveis em um dia.
 * @param workRanges expediente do profissional no dia (ex.: 09:00-12:00, 13:00-19:00)
 * @param busyKeys blocos já ocupados (ex.: ["1400","1415"])
 * @param durationMin duração total dos serviços escolhidos
 * @param stepMin passo da grade
 * @param notBeforeMin minuto mínimo do dia (antecedência mínima, usado no dia corrente)
 */
export function availableStarts(
  workRanges: TimeRange[],
  busyKeys: Iterable<string>,
  durationMin: number,
  stepMin: number,
  notBeforeMin = 0,
): number[] {
  const busy = new Set(busyKeys);
  const result: number[] = [];
  for (const range of workRanges) {
    const open = toMinutes(range.start);
    const close = toMinutes(range.end);
    const first = Math.ceil(Math.max(open, notBeforeMin) / stepMin) * stepMin;
    for (let start = first; start + durationMin <= close; start += stepMin) {
      const needed = occupiedSlotKeys(start, durationMin, stepMin);
      if (needed.every((k) => !busy.has(k))) result.push(start);
    }
  }
  return result;
}
