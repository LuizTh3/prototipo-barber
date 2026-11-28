import { describe, expect, it } from 'vitest';
import { debtCents, extendPaidUntil, monthlyEquivalentCents, situationOf } from './billing';

const today = '2026-11-28';
const active = (plan: 'trial' | 'monthly' | 'courtesy' | 'annual', paidUntil: string | null, graceDays?: number) =>
  ({ status: 'active' as const, plan, paidUntil, graceDays });

describe('situação da loja', () => {
  it('em dia, vence em breve e no último dia', () => {
    expect(situationOf(active('monthly', '2026-12-20'), today)).toBe('ok');
    expect(situationOf(active('monthly', '2026-12-05'), today)).toBe('due_soon');
    expect(situationOf(active('monthly', today), today)).toBe('due_soon');
  });
  it('em atraso dentro da tolerância, bloqueada depois', () => {
    expect(situationOf(active('monthly', '2026-11-23'), today)).toBe('overdue'); // 5 dias
    expect(situationOf(active('monthly', '2026-11-22'), today)).toBe('blocked'); // 6 dias
    expect(situationOf(active('monthly', '2026-11-18', 15), today)).toBe('overdue'); // tolerância própria
  });
  it('teste, cortesia e sem vencimento', () => {
    expect(situationOf(active('trial', '2026-12-01'), today)).toBe('trial');
    expect(situationOf(active('trial', '2026-11-01'), today)).toBe('blocked');
    expect(situationOf(active('courtesy', null), today)).toBe('ok');
    expect(situationOf({ status: 'active', plan: 'free' }, today)).toBe('ok');
  });
  it('status manual vence o cálculo', () => {
    expect(situationOf({ status: 'suspended', plan: 'monthly', paidUntil: '2027-01-01' }, today)).toBe('suspended');
    expect(situationOf({ status: 'closed', plan: 'monthly', paidUntil: '2026-01-01' }, today)).toBe('closed');
  });
});

describe('débito e datas', () => {
  it('conta períodos vencidos com o valor da loja', () => {
    expect(debtCents(active('monthly', '2026-11-27'), { priceCents: 3000 }, today)).toBe(3000);
    expect(debtCents(active('monthly', '2026-09-28'), { priceCents: 3000 }, today)).toBe(9000); // 61 dias: 3 períodos já começaram
    expect(debtCents(active('monthly', '2026-12-10'), { priceCents: 3000, balanceAdjustCents: 500 }, today)).toBe(500);
    expect(debtCents(active('trial', '2026-11-01'), { priceCents: 0 }, today)).toBe(0);
  });
  it('estende a partir do vencimento, mesmo atrasado', () => {
    expect(extendPaidUntil('2026-11-20', 30, today)).toBe('2026-12-20');
    expect(extendPaidUntil(null, 30, today)).toBe('2026-12-28');
  });
  it('receita mensal equivalente', () => {
    expect(monthlyEquivalentCents('monthly', 3500)).toBe(3500);
    expect(monthlyEquivalentCents('annual', 36500)).toBe(3000);
    expect(monthlyEquivalentCents('courtesy', 0)).toBe(0);
  });
});
