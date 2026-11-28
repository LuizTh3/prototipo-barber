import {
  confirmationVars,
  DEFAULT_CONFIRMATION_TEMPLATE,
  renderTemplate,
  whatsappLink,
  type Tenant,
} from '@barber/shared';
import { doc, updateDoc } from 'firebase/firestore';
import type { AppointmentDoc } from '@/data/agenda';
import { api } from '@/lib/api';
import { db } from '@/lib/db';

/**
 * Abre o WhatsApp com a mensagem de confirmação pronta (o barbeiro só toca em "enviar").
 * 1) a aba é aberta JÁ no clique (senão o navegador bloqueia o pop-up);
 * 2) o Worker gera um link exclusivo para o cliente confirmar/remarcar/cancelar;
 * 3) o modelo da loja é preenchido com os dados do atendimento;
 * 4) o envio fica registrado no atendimento (confirmationSentAt).
 */
export async function sendConfirmation(tenant: Tenant & { id: string }, a: AppointmentDoc) {
  if (!a.clientSnapshot.phone) throw new Error('Este atendimento não tem telefone.');
  const win = window.open('', '_blank');
  try {
    const { path } = await api<{ path: string }>(`/team/appointments/${a.id}/link`, { method: 'POST' });
    const link = `${window.location.origin}${path}`;
    const template = tenant.messageTemplates?.confirmation || DEFAULT_CONFIRMATION_TEMPLATE;
    const text = renderTemplate(template, confirmationVars(a, { name: tenant.name, address: tenant.address }, link));
    const url = whatsappLink(a.clientSnapshot.phone, text);
    if (win) win.location.href = url;
    else window.location.href = url;
    await updateDoc(doc(db, 'tenants', tenant.id, 'appointments', a.id), { confirmationSentAt: new Date().toISOString() });
  } catch (e) {
    win?.close();
    throw e;
  }
}
