/** "09:30" -> 570 */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) {
    throw new Error(`Horário inválido: ${hhmm}`);
  }
  return h * 60 + m;
}

/** 570 -> "09:30" */
export function fromMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 570 -> "0930" (usado nos IDs das travas) */
export function slotKey(min: number): string {
  return fromMinutes(min).replace(':', '');
}

/** "domingo, 29 de novembro" -> "Domingo, 29 de novembro" */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Formata centavos em BRL: 4500 -> "R$ 45,00" */
export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
