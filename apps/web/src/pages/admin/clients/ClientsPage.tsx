import { clientSchema, formatPhoneBR, maskPhoneBR } from '@barber/shared';
import { Contact, Plus, Search, UserX } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { EmptyState, listItemMotion, PageHeader, Spinner, TextField } from '@/components/common';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ClientExistsError, useClients, useCreateClient, type ClientDoc } from '@/data/clients';
import { ClientSheet } from './ClientSheet';

type Sort = 'recent' | 'name' | 'visits';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

/** Busca sem acento e sem diferenciar maiúsculas; telefone por dígitos. */
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function lastVisitLabel(c: ClientDoc) {
  if (!c.lastVisitAt) return 'Ainda sem visitas';
  return `Última visita ${c.lastVisitAt.toDate().toLocaleDateString('pt-BR')}`;
}

export default function ClientsPage() {
  const { data, isLoading } = useClients();
  const [params, setParams] = useSearchParams();
  const openId = params.get('id');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const term = norm(q.trim());
    const digits = q.replace(/\D/g, '');
    const filtered = (data ?? []).filter(
      (c) => !term || norm(c.name).includes(term) || (digits.length >= 3 && c.id.includes(digits)),
    );
    const byRecent = (c: ClientDoc) => c.lastVisitAt?.toMillis() ?? c.updatedAt?.toMillis() ?? 0;
    return filtered.sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'pt-BR')
        : sort === 'visits'
          ? (b.visits ?? 0) - (a.visits ?? 0)
          : byRecent(b) - byRecent(a),
    );
  }, [data, q, sort]);

  const open = (id: string | null) => setParams(id ? { id } : {}, { replace: true });

  return (
    <>
      <PageHeader
        title="Clientes"
        description={data ? `${data.length} cliente(s) cadastrado(s)` : 'Quem já agendou ou foi atendido.'}
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Novo cliente
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou telefone" className="pl-8" />
        </div>
        <Tabs value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <TabsList>
            <TabsTrigger value="recent">Recentes</TabsTrigger>
            <TabsTrigger value="name">A–Z</TabsTrigger>
            <TabsTrigger value="visits">Mais visitas</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState
          icon={<Contact />}
          title="Nenhum cliente ainda"
          description="Os clientes aparecem aqui quando agendam pela página pública ou num encaixe com telefone."
        />
      ) : list.length === 0 ? (
        <EmptyState icon={<UserX />} title="Nenhum cliente encontrado" description={`Nada para “${q}”.`} />
      ) : (
        <div className="grid gap-2">
          <AnimatePresence initial={false}>
            {list.map((c) => (
              <motion.button
                key={c.id}
                type="button"
                layout
                {...listItemMotion}
                onClick={() => open(c.id)}
                className="flex w-full min-w-0 items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/40"
              >
                <Avatar className="size-10 shrink-0">
                  <AvatarFallback className="bg-primary/10 text-primary">{initials(c.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatPhoneBR(c.phone)} · {lastVisitLabel(c)}
                  </p>
                </div>
                {/* No celular os selos empilham para não empurrar a linha para fora da tela */}
                {((c.upcoming?.length ?? 0) > 0 || (c.noShows ?? 0) > 0) && (
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    {(c.upcoming?.length ?? 0) > 0 && <Badge>Agendado</Badge>}
                    {(c.noShows ?? 0) > 0 && <Badge variant="outline">{c.noShows} falta(s)</Badge>}
                  </div>
                )}
                <span className="hidden w-20 text-right text-sm text-muted-foreground sm:block">{c.visits ?? 0} visita(s)</span>
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      )}

      <ClientSheet clientId={openId} onClose={() => open(null)} />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          {creating && (
            <NewClientForm
              onDone={(id) => {
                setCreating(false);
                if (id) open(id);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewClientForm({ onDone }: { onDone: (id?: string) => void }) {
  const create = useCreateClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = clientSchema.safeParse({ name, phone, notes: notes || undefined });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    create.mutate(parsed.data, {
      onSuccess: (id) => {
        toast.success('Cliente cadastrado');
        onDone(id);
      },
      onError: (err) => {
        if (err instanceof ClientExistsError) {
          toast.info('Este telefone já está cadastrado. Abrindo a ficha.');
          onDone(err.clientId);
        } else setError(err.message);
      },
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Novo cliente</DialogTitle>
      </DialogHeader>
      <TextField label="Nome" name="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <TextField
        label="Celular"
        name="phone"
        inputMode="tel"
        placeholder="(11) 98765-4321"
        value={phone}
        onChange={(e) => setPhone(maskPhoneBR(e.target.value))}
      />
      <TextField label="Observações (opcional)" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone()}>
          Cancelar
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending && <Spinner />} Cadastrar
        </Button>
      </DialogFooter>
    </form>
  );
}
