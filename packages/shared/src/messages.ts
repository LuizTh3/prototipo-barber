import { formatBRL, fromMinutes } from './time';
import type { Appointment } from './types';

/** Variáveis aceitas nos modelos de mensagem, com a descrição mostrada no editor. */
export const MESSAGE_VARIABLES = {
  cliente: 'Primeiro nome do cliente',
  barbearia: 'Nome da barbearia',
  data: 'Data por extenso (ex.: sábado, 29 de novembro)',
  hora: 'Horário de início (ex.: 10:00)',
  servicos: 'Serviços (ex.: Corte + Barba)',
  valor: 'Valor total',
  barbeiro: 'Nome do barbeiro',
  endereco: 'Endereço da barbearia',
  link: 'Link para o cliente confirmar, remarcar ou cancelar',
} as const;

export type MessageVariable = keyof typeof MESSAGE_VARIABLES;

export const DEFAULT_CONFIRMATION_TEMPLATE = [
  'Olá, {cliente}! Aqui é da {barbearia} 💈',
  '',
  'Seu horário está marcado para *{data}, às {hora}*, com {barbeiro}.',
  'Serviços: {servicos} ({valor})',
  '',
  'Confirme sua presença por este link: {link}',
  '',
  'Se precisar remarcar ou cancelar, use o mesmo link. Até lá!',
].join('\n');

export const MESSAGE_TEMPLATE_MAX = 1000;

/** Substitui {variavel} pelos valores; variáveis desconhecidas ficam como estão. */
export function renderTemplate(template: string, vars: Partial<Record<MessageVariable, string>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? (vars[key as MessageVariable] ?? '') : whole));
}

/** Variáveis do modelo que não existem (para avisar no editor). */
export function unknownVariables(template: string): string[] {
  return [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].filter((k) => !(k in MESSAGE_VARIABLES));
}

export function confirmationVars(
  a: Pick<Appointment, 'clientSnapshot' | 'date' | 'startMin' | 'services' | 'totalCents' | 'professionalName'>,
  shop: { name: string; address?: string },
  link: string,
): Record<MessageVariable, string> {
  const date = new Date(`${a.date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'UTC',
  });
  return {
    cliente: a.clientSnapshot.name.trim().split(/\s+/)[0] ?? '',
    barbearia: shop.name,
    data: date,
    hora: fromMinutes(a.startMin),
    servicos: a.services.map((s) => s.name).join(' + '),
    valor: formatBRL(a.totalCents),
    barbeiro: a.professionalName,
    endereco: shop.address ?? '',
    link,
  };
}

/** Link "clique para conversar" do WhatsApp, com a mensagem já escrita. Grátis, sem API. */
export function whatsappLink(phoneE164: string, text: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
