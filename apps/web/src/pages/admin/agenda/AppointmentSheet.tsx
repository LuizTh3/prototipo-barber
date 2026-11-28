import {
  capitalize,
  formatBRL,
  formatPhoneBR,
  fromMinutes,
  PAYMENT_LABELS,
  STATUS_LABELS,
  type PaymentMethod,
} from '@barber/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Ban, Check, CheckCheck, Clock, Contact, MessageCircle, Phone, Scissors, User, UserX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Spinner, TextField } from '@/components/common';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import {
  cancelAppointment,
  completeAppointment,
  confirmAppointment,
  markNoShow,
  type AppointmentDoc,
} from '@/data/agenda';
import { parseBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const SOURCE_LABEL = { online: 'Agendado online', walk_in: 'Encaixe', block: 'Bloqueio' } as const;

interface Props {
  appointment: AppointmentDoc | null;
  tenantId: string;
  onClose: () => void;
}

/** Detalhes de um atendimento e as ações possíveis (confirmar, concluir, faltou, cancelar). */
export function AppointmentSheet({ appointment: a, tenantId, onClose }: Props) {
  const [mode, setMode] = useState<'view' | 'pay'>('view');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => setMode('view'), [a?.id]);

  if (!a) return <Dialog open={false} />;

  const open = a.status === 'scheduled' || a.status === 'confirmed';
  const isBlock = a.source === 'block';
  const dateLabel = new Date(`${a.date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'UTC',
  });

  async function run(label: string, action: () => Promise<void>, success: string) {
    setBusy(label);
    try {
      await action();
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast.success(success);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const whatsapp = a.clientSnapshot.phone ? `https://wa.me/${a.clientSnapshot.phone.replace(/\D/g, '')}` : null;

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <DialogTitle className="truncate">{a.clientSnapshot.name}</DialogTitle>
              {!isBlock && <Badge variant={open ? 'default' : 'secondary'}>{STATUS_LABELS[a.status]}</Badge>}
            </div>
            <DialogDescription>{SOURCE_LABEL[a.source]}</DialogDescription>
          </DialogHeader>

          <AnimatePresence mode="wait" initial={false}>
            {mode === 'view' ? (
              <motion.div
                key="view"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                className="grid gap-3 text-sm"
              >
                <p className="flex items-center gap-2">
                  <Clock className="size-4 text-primary" /> {capitalize(dateLabel)}, {fromMinutes(a.startMin)}–{fromMinutes(a.endMin)}
                </p>
                <p className="flex items-center gap-2">
                  <User className="size-4 text-primary" /> {a.professionalName}
                </p>
                {!isBlock && (
                  <p className="flex items-center gap-2">
                    <Scissors className="size-4 text-primary" /> {a.services.map((s) => s.name).join(' + ')} ·{' '}
                    {formatBRL(a.totalCents)}
                  </p>
                )}
                {a.clientSnapshot.phone && (
                  <p className="flex items-center gap-2">
                    <Phone className="size-4 text-primary" /> {formatPhoneBR(a.clientSnapshot.phone)}
                    {whatsapp && (
                      <a href={whatsapp} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-primary hover:underline">
                        <MessageCircle className="size-3.5" /> WhatsApp
                      </a>
                    )}
                  </p>
                )}
                {a.clientId && (
                  <Button variant="link" className="h-auto justify-self-start p-0" render={<Link to={`/admin/clientes?id=${a.clientId}`} />}>
                    <Contact /> Ver ficha do cliente
                  </Button>
                )}
                {a.notes && <p className="rounded-lg bg-muted p-2 text-muted-foreground">{a.notes}</p>}
                {a.status === 'completed' && a.paymentMethod && (
                  <p className="rounded-lg bg-positive-bg p-2">
                    Pago {formatBRL(a.paidCents ?? 0)} no {PAYMENT_LABELS[a.paymentMethod]}
                    {(a.discountCents ?? 0) > 0 && ` (desconto de ${formatBRL(a.discountCents!)})`}
                  </p>
                )}

                {open && (
                  <>
                    <Separator />
                    {isBlock ? (
                      <Button variant="outline" onClick={() => setConfirmCancel(true)}>
                        <Ban /> Desbloquear horário
                      </Button>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <Button className="col-span-2" size="lg" onClick={() => setMode('pay')}>
                          <CheckCheck /> Concluir atendimento
                        </Button>
                        {a.status === 'scheduled' && (
                          <Button
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() => run('confirm', () => confirmAppointment(tenantId, a), 'Presença confirmada')}
                          >
                            {busy === 'confirm' ? <Spinner /> : <Check />} Confirmar
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          disabled={busy !== null}
                          onClick={() => run('noshow', () => markNoShow(tenantId, a), 'Falta registrada')}
                        >
                          {busy === 'noshow' ? <Spinner /> : <UserX />} Faltou
                        </Button>
                        <Button variant="destructive" className={cn(a.status === 'confirmed' && 'col-span-1')} onClick={() => setConfirmCancel(true)}>
                          <Ban /> Cancelar
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            ) : (
              <motion.div key="pay" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
                <PaymentForm
                  totalCents={a.totalCents}
                  busy={busy === 'pay'}
                  onBack={() => setMode('view')}
                  onConfirm={(method, discount) =>
                    run('pay', () => completeAppointment(tenantId, a, method, discount), 'Atendimento concluído').then(() =>
                      setMode('view'),
                    )
                  }
                />
              </motion.div>
            )}
          </AnimatePresence>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{isBlock ? 'Desbloquear este horário?' : 'Cancelar este agendamento?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {isBlock
                ? 'O horário volta a ficar disponível para agendamento.'
                : 'O horário volta a ficar livre. Avise o cliente, se for o caso.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant={isBlock ? 'default' : 'destructive'}
              onClick={() =>
                run('cancel', () => cancelAppointment(tenantId, a), isBlock ? 'Horário desbloqueado' : 'Agendamento cancelado').then(
                  () => {
                    setConfirmCancel(false);
                    onClose();
                  },
                )
              }
            >
              {busy === 'cancel' && <Spinner />} {isBlock ? 'Desbloquear' : 'Cancelar agendamento'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

const METHODS: PaymentMethod[] = ['pix', 'cash', 'credit', 'debit'];

function PaymentForm({
  totalCents,
  busy,
  onBack,
  onConfirm,
}: {
  totalCents: number;
  busy: boolean;
  onBack: () => void;
  onConfirm: (method: PaymentMethod, discountCents: number) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [discount, setDiscount] = useState('');
  const discountCents = discount ? parseBRL(discount) : 0;
  const invalid = discountCents === null || discountCents > totalCents;
  const paid = totalCents - (discountCents ?? 0);

  return (
    <div className="grid gap-4">
      <div>
        <p className="mb-2 text-sm font-medium">Forma de pagamento</p>
        <div className="grid grid-cols-4 gap-2">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={cn(
                'relative rounded-lg border px-2 py-2 text-sm transition-colors',
                method === m ? 'border-primary text-primary-foreground' : 'hover:border-primary/40',
              )}
            >
              {method === m && (
                <motion.span layoutId="pay-method" className="absolute inset-0 rounded-lg bg-primary" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />
              )}
              <span className="relative">{PAYMENT_LABELS[m]}</span>
            </button>
          ))}
        </div>
      </div>
      <TextField
        label="Desconto (R$)"
        name="discount"
        inputMode="decimal"
        placeholder="0,00"
        value={discount}
        onChange={(e) => setDiscount(e.target.value)}
        error={invalid ? 'Desconto inválido' : undefined}
      />
      <div className="flex items-baseline justify-between rounded-lg bg-muted p-3">
        <span className="text-sm text-muted-foreground">Total a receber</span>
        <motion.span key={paid} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="font-heading text-2xl font-semibold">
          {formatBRL(invalid ? totalCents : paid)}
        </motion.span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onBack}>
          Voltar
        </Button>
        <Button disabled={invalid || busy} onClick={() => onConfirm(method, discountCents ?? 0)}>
          {busy && <Spinner />} Confirmar pagamento
        </Button>
      </div>
    </div>
  );
}
