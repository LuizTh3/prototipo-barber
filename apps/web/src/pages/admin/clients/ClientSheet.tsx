import { formatBRL, formatPhoneBR, fromMinutes, STATUS_LABELS } from '@barber/shared';
import { MessageCircle, ShieldAlert, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/auth/AuthProvider';
import { FormField, Spinner, TextField } from '@/components/common';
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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useClient, useClientHistory, useEraseClient, useUpdateClient } from '@/data/clients';
import { cn } from '@/lib/utils';
import { statusDot } from '../agenda/appearance';

const shortDate = (d: string) => d.split('-').reverse().join('/');

/** Ficha do cliente: dados, observações, números e histórico de atendimentos. */
export function ClientSheet({ clientId, onClose }: { clientId: string | null; onClose: () => void }) {
  const { claims } = useAuth();
  const client = useClient(clientId);
  const history = useClientHistory(clientId);
  const update = useUpdateClient();
  const erase = useEraseClient();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  useEffect(() => {
    if (client.data) {
      setName(client.data.name);
      setNotes(client.data.notes ?? '');
    }
  }, [client.data]);

  const items = history.data ?? [];
  const completed = items.filter((a) => a.status === 'completed');
  const spent = completed.reduce((s, a) => s + (a.paidCents ?? 0), 0);
  const noShows = items.filter((a) => a.status === 'no_show').length;
  const favorite = (() => {
    const count = new Map<string, number>();
    completed.forEach((a) => a.services.forEach((s) => count.set(s.name, (count.get(s.name) ?? 0) + 1)));
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  })();
  const dirty = client.data && (name.trim() !== client.data.name || notes.trim() !== (client.data.notes ?? ''));

  function save() {
    if (!clientId || name.trim().length < 2) return toast.error('Informe o nome');
    update.mutate(
      { id: clientId, name: name.trim(), notes: notes.trim() },
      { onSuccess: () => toast.success('Ficha atualizada'), onError: (e) => toast.error(e.message) },
    );
  }

  const stats = [
    { label: 'Visitas', value: String(completed.length) },
    { label: 'Gasto total', value: formatBRL(spent) },
    { label: 'Ticket médio', value: completed.length ? formatBRL(Math.round(spent / completed.length)) : '—' },
    { label: 'Faltas', value: String(noShows) },
  ];

  return (
    <>
      <Dialog open={clientId !== null} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {client.isLoading ? (
            <Skeleton className="h-64" />
          ) : !client.data ? (
            <p className="text-sm text-muted-foreground">Cliente não encontrado.</p>
          ) : (
            <div className="grid gap-4">
              <DialogHeader>
                <DialogTitle>{client.data.name}</DialogTitle>
                <DialogDescription className="flex items-center gap-2">
                  {formatPhoneBR(client.data.phone)}
                  <a
                    href={`https://wa.me/${client.data.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <MessageCircle className="size-3.5" /> WhatsApp
                  </a>
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-4 gap-2">
                {stats.map((s, i) => (
                  <motion.div
                    key={s.label}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="rounded-lg bg-muted p-2 text-center"
                  >
                    <p className="text-[11px] text-muted-foreground">{s.label}</p>
                    <p className="font-heading font-semibold">{history.isLoading ? '…' : s.value}</p>
                  </motion.div>
                ))}
              </div>
              {favorite && <p className="text-sm text-muted-foreground">Serviço preferido: {favorite}</p>}

              <TextField label="Nome" name="name" value={name} onChange={(e) => setName(e.target.value)} />
              <FormField label="Observações" htmlFor="notes" hint="Preferências, alergias, estilo de corte...">
                <Textarea id="notes" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </FormField>
              {dirty && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                  <Button onClick={save} disabled={update.isPending}>
                    {update.isPending && <Spinner />} Salvar alterações
                  </Button>
                </motion.div>
              )}

              <Separator />

              <div>
                <p className="mb-2 text-sm font-medium">Histórico</p>
                {history.isLoading ? (
                  <Skeleton className="h-20" />
                ) : items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum atendimento ainda.</p>
                ) : (
                  <ul className="grid gap-1">
                    {items.map((a) => (
                      <li key={a.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
                        <span className={cn('size-2 shrink-0 rounded-full', statusDot[a.status])} title={STATUS_LABELS[a.status]} />
                        <span className="w-32 shrink-0 tabular-nums whitespace-nowrap text-muted-foreground">
                          {shortDate(a.date)} {fromMinutes(a.startMin)}
                        </span>
                        <span className={cn('min-w-0 flex-1 truncate', a.status === 'canceled' && 'line-through opacity-60')}>
                          {a.services.map((s) => s.name).join(' + ')} · {a.professionalName}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {a.status === 'completed' ? formatBRL(a.paidCents ?? 0) : STATUS_LABELS[a.status]}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {claims.role === 'owner' && (
                <>
                  <Separator />
                  <Button variant="ghost" className="justify-self-start text-destructive" onClick={() => setConfirmErase(true)}>
                    <Trash2 /> Excluir dados do cliente (LGPD)
                  </Button>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmErase} onOpenChange={setConfirmErase}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-destructive" /> Excluir os dados de {client.data?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              O cadastro e as observações são apagados, e o nome e o telefone saem de todo o histórico ({items.length}{' '}
              atendimento(s), que passam a aparecer como “Cliente removido”). Os valores continuam no faturamento.{' '}
              <strong>Não dá para desfazer.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={erase.isPending || history.isLoading}
              onClick={() =>
                clientId &&
                erase.mutate(
                  { id: clientId, history: items },
                  {
                    onSuccess: () => {
                      toast.success('Dados do cliente excluídos');
                      setConfirmErase(false);
                      onClose();
                    },
                    onError: (e) => toast.error(e.message),
                  },
                )
              }
            >
              {erase.isPending && <Spinner />} Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
