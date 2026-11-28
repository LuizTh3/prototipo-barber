import { describe, expect, it } from 'vitest';
import {
  confirmationVars,
  DEFAULT_CONFIRMATION_TEMPLATE,
  renderTemplate,
  unknownVariables,
  whatsappLink,
} from './messages';

const appt = {
  clientSnapshot: { name: 'Carlos Silva', phone: '+5511987654321' },
  date: '2026-11-28',
  startMin: 600,
  services: [
    { id: 'c', name: 'Corte', priceCents: 4500, durationMin: 30 },
    { id: 'b', name: 'Barba', priceCents: 3000, durationMin: 20 },
  ],
  totalCents: 7500,
  professionalName: 'Zé',
};

describe('mensagens', () => {
  it('preenche o modelo padrão com serviços, data e link', () => {
    const msg = renderTemplate(DEFAULT_CONFIRMATION_TEMPLATE, confirmationVars(appt, { name: 'Barbearia do Elias' }, 'https://x/l'));
    expect(msg).toContain('Olá, Carlos!');
    expect(msg).toContain('Barbearia do Elias');
    expect(msg).toContain('sábado, 28 de novembro, às 10:00');
    expect(msg).toContain('Corte + Barba');
    expect(msg).toMatch(/R\$\s?75,00/);
    expect(msg).toContain('https://x/l');
    expect(msg).not.toMatch(/\{\w+\}/);
  });

  it('mantém variáveis desconhecidas e as aponta', () => {
    expect(renderTemplate('Oi {cliente} {xpto}', { cliente: 'Ana' })).toBe('Oi Ana {xpto}');
    expect(unknownVariables('Oi {cliente} {xpto} {xpto}')).toEqual(['xpto']);
  });

  it('link do WhatsApp com texto codificado', () => {
    expect(whatsappLink('+55 (11) 98765-4321', 'Olá & até')).toBe('https://wa.me/5511987654321?text=Ol%C3%A1%20%26%20at%C3%A9');
  });
});
