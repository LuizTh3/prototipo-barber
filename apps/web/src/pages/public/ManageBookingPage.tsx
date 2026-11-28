import { capitalize, formatBRL, fromMinutes } from '@barber/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarX, CheckCheck, Clock, MapPin, Scissors, User } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FullPageSpinner, Spinner } from '@/components/common';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';
import { useTenantTheme } from '@/lib/theme';
import { forgetBooking, usePublicProfile, type BookingDetails } from './publicApi';

const STATUS: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  scheduled: { label: 'Agendado', variant: 'default' },
  confirmed: { label: 'Confirmado', variant: 'default' },
  completed: { label: 'Concluído', variant: 'secondary' },
  canceled: { label: 'Cancelado', variant: 'destructive' },
  no_show: { label: 'Não compareceu', variant: 'outline' },
};

export default function ManageBookingPage() {
  const { slug = '', appointmentId = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const profile = usePublicProfile(slug);
  const [confirm, setConfirm] = useState<'cancel' | 'reschedule' | null>(null);

  const details = useQuery({
    queryKey: ['booking', appointmentId, token],
    enabled: Boolean(profile.data),
    retry: false,
    queryFn: () =>
      api<BookingDetails>(`/public/t/${profile.data!.tenantId}/bookings/${appointmentId}?token=${encodeURIComponent(token)}`),
  });

  const cancel = useMutation({
    mutationFn: () =>
      api(`/public/t/${profile.data!.tenantId}/bookings/${appointmentId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    onSuccess: async () => {
      forgetBooking(slug, appointmentId);
      if (confirm === 'reschedule') {
        toast.success('Horário liberado. Escolha um novo.');
        navigate(`/b/${slug}`);
      } else {
        toast.success('Agendamento cancelado');
        setConfirm(null);
        await details.refetch();
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const confirmPresence = useMutation({
    mutationFn: () =>
      api(`/public/t/${profile.data!.tenantId}/bookings/${appointmentId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    onSuccess: async () => {
      await details.refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  if (profile.isLoading || details.isLoading) return <FullPageSpinner />;
  if (details.error || !details.data) {
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <p className="text-muted-foreground">{details.error?.message ?? 'Agendamento não encontrado.'}</p>
        <Button className="mt-4" variant="outline" render={<Link to={`/b/${slug}`} />}>
          Ir para a barbearia
        </Button>
      </main>
    );
  }

  return (
    <BookingView
      a={details.data}
      slug={slug}
      confirm={confirm}
      setConfirm={setConfirm}
      cancel={cancel}
      confirmPresence={confirmPresence}
    />
  );
}

function BookingView({
  a,
  slug,
  confirm,
  setConfirm,
  cancel,
  confirmPresence,
}: {
  a: BookingDetails;
  slug: string;
  confirm: 'cancel' | 'reschedule' | null;
  setConfirm: (c: 'cancel' | 'reschedule' | null) => void;
  cancel: { mutate: () => void; isPending: boolean };
  confirmPresence: { mutate: () => void; isPending: boolean; isSuccess: boolean };
}) {
  useTenantTheme(a.tenant.theme);
  const status = STATUS[a.status] ?? STATUS.scheduled!;
  const dateLabel = new Date(`${a.date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'UTC',
  });

  return (
    <main className="flex min-h-screen items-start justify-center bg-muted/30 p-4 pt-10">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{a.tenant.name}</CardTitle>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <Clock className="size-4 text-primary" /> {capitalize(dateLabel)}, {fromMinutes(a.startMin)}–{fromMinutes(a.endMin)}
            </p>
            <p className="flex items-center gap-2">
              <Scissors className="size-4 text-primary" /> {a.services.map((s) => s.name).join(' + ')} · {formatBRL(a.totalCents)}
            </p>
            <p className="flex items-center gap-2">
              <User className="size-4 text-primary" /> com {a.professionalName}
            </p>
            {a.tenant.address && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="size-4" /> {a.tenant.address}
              </p>
            )}

            {a.canConfirm && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-3 grid gap-2">
                <Button size="lg" onClick={() => confirmPresence.mutate()} disabled={confirmPresence.isPending}>
                  {confirmPresence.isPending ? <Spinner /> : <CheckCheck />} Confirmar presença
                </Button>
              </motion.div>
            )}
            {a.status === 'confirmed' && (
              <motion.p
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-positive-bg p-3 font-medium text-positive"
              >
                <CheckCheck className="size-5" /> Presença confirmada. Até lá!
              </motion.p>
            )}

            {a.canCancel ? (
              <div className="mt-3 grid gap-2">
                <Button variant="outline" onClick={() => setConfirm('reschedule')}>
                  Remarcar
                </Button>
                <Button variant="destructive" onClick={() => setConfirm('cancel')}>
                  <CalendarX /> Cancelar agendamento
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Cancelamento online até{' '}
                  {new Date(a.cancelDeadline).toLocaleString('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                    timeZone: a.tenant.timezone, // horário da barbearia, não do aparelho
                  })}
                  .
                </p>
              </div>
            ) : (
              (a.status === 'scheduled' || a.status === 'confirmed') && (
                <p className="mt-3 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                  O prazo para cancelar online já passou. Fale com a barbearia{a.tenant.phone && ` pelo ${a.tenant.phone}`}.
                </p>
              )
            )}

            <Button variant="ghost" className="mt-2" render={<Link to={`/b/${slug}`} />}>
              Voltar para a barbearia
            </Button>
          </CardContent>
        </Card>
      </motion.div>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === 'reschedule' ? 'Remarcar este horário?' : 'Cancelar este agendamento?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'reschedule'
                ? 'O horário atual será liberado e você escolhe um novo em seguida.'
                : 'O horário será liberado para outra pessoa.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction variant={confirm === 'cancel' ? 'destructive' : 'default'} onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              {cancel.isPending && <Spinner />} {confirm === 'reschedule' ? 'Remarcar' : 'Cancelar agendamento'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
