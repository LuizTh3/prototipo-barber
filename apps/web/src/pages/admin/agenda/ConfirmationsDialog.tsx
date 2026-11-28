import { addDays, formatPhoneBR, fromMinutes, type Tenant } from '@barber/shared';
import { MessageCircle, Send } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppointments, type AppointmentDoc } from '@/data/agenda';
import { sendConfirmation } from '@/lib/confirmation';
import { ConfirmationStatus } from './AppointmentSheet';

/**
 * Envio das confirmações de um dia, um por um (o WhatsApp não permite envio em massa
 * sem a API paga; ver PENDENCIAS P32). Por padrão abre no dia seguinte.
 */
export function ConfirmationsDialog({
  open,
  onClose,
  tenant,
  today,
}: {
  open: boolean;
  onClose: () => void;
  tenant: Tenant & { id: string };
  today: string;
}) {
  const [date, setDate] = useState(addDays(today, 1));
  const appts = useAppointments(open ? date : '', open ? date : '');
  const [busy, setBusy] = useState<string | null>(null);

  const list = (appts.data ?? [])
    .filter((a) => a.source !== 'block' && (a.status === 'scheduled' || a.status === 'confirmed'))
    .sort((a, b) => a.startMin - b.startMin);
  const withPhone = list.filter((a) => a.clientSnapshot.phone);
  const pending = withPhone.filter((a) => a.status === 'scheduled' && !a.confirmationSentAt).length;

  async function send(a: AppointmentDoc) {
    setBusy(a.id);
    try {
      await sendConfirmation(tenant, a);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar confirmações</DialogTitle>
          <DialogDescription>
            Cada botão abre o WhatsApp com a mensagem pronta. Dica: envie na véspera; quem confirmar pelo link fica como
            “Cliente confirmou” na agenda.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-40" />
          {!appts.isLoading && (
            <span className="text-sm text-muted-foreground">
              {withPhone.length} com telefone · {pending} sem mensagem
            </span>
          )}
        </div>

        {appts.isLoading ? (
          <Skeleton className="h-32" />
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum atendimento a confirmar neste dia.</p>
        ) : (
          <ul className="grid gap-2">
            {list.map((a, i) => (
              <motion.li
                key={a.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 12) * 0.03 }}
                className="flex items-center gap-3 rounded-lg border p-2.5"
              >
                <span className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{fromMinutes(a.startMin)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {a.clientSnapshot.name} <span className="font-normal text-muted-foreground">· {a.professionalName}</span>
                  </p>
                  {a.clientSnapshot.phone ? (
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="text-xs text-muted-foreground">{formatPhoneBR(a.clientSnapshot.phone)}</span>
                      <ConfirmationStatus a={a} compact />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Sem telefone</p>
                  )}
                </div>
                {a.clientSnapshot.phone && a.status !== 'confirmed' && (
                  <Button size="sm" variant={a.confirmationSentAt ? 'outline' : 'default'} disabled={busy !== null} onClick={() => void send(a)}>
                    {busy === a.id ? <Spinner /> : a.confirmationSentAt ? <Send /> : <MessageCircle />}
                    {a.confirmationSentAt ? 'Reenviar' : 'Enviar'}
                  </Button>
                )}
              </motion.li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
