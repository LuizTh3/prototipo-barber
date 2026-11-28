import {
  BILLING_EVENT_LABELS,
  billingContactSchema,
  DEFAULT_GRACE_DAYS,
  formatBRL,
  PLAN_IDS,
  PLANS,
  type BillingEventType,
  type PlanId,
  type TenantStatus,
} from '@barber/shared';
import {
  ArrowLeft,
  Ban,
  CalendarPlus,
  CircleDollarSign,
  ExternalLink,
  History,
  MessageCircle,
  Pause,
  Play,
  Receipt,
  RotateCcw,
  Settings2,
  Undo2,
  UserRound,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FormField, NativeSelect, Spinner, TextField } from '@/components/common';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  methodLabel,
  planLabel,
  useReversePayment,
  useSaveSubscription,
  useTenantAdmin,
  type EventRow,
  type TenantRow,
} from '@/data/platform';
import { centsToInput, parseBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { daysText, ExtendDialog, fmtDate, openCharge, PaymentDialog, SituationBadge, StatusDialog } from './shared';

export default function TenantDetailPage() {
  const { id = '' } = useParams();
  const { data, isLoading, error } = useTenantAdmin(id);
  const [paying, setPaying] = useState(false);
  const [extending, setExtending] = useState(false);
  const [status, setStatus] = useState<TenantStatus | null>(null);

  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (isLoading || !data) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  const { row, events } = data;

  return (
    <>
      <Button variant="ghost" size="sm" className="mb-3 -ml-2" render={<Link to="/plataforma" />}>
        <ArrowLeft /> Barbearias
      </Button>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">{row.name}</h1>
            <SituationBadge situation={row.situation} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            /b/{row.slug}
            {events.length > 0 && ` · desde ${fmtDate(events[events.length - 1]!.at.slice(0, 10))}`}
          </p>
        </div>
        <Button variant="outline" size="sm" render={<a href={`/b/${row.slug}`} target="_blank" rel="noopener noreferrer" />}>
          <ExternalLink /> Página pública
        </Button>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Assinatura</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact label="Plano" value={planLabel(row.plan)} hint={row.billing.priceCents ? `${formatBRL(row.billing.priceCents)} / período` : 'sem cobrança'} />
            <Fact
              label="Ativa até"
              value={fmtDate(row.paidUntil)}
              hint={daysText(row.daysLeft)}
              tone={row.daysLeft !== null && row.daysLeft < 0 ? 'danger' : undefined}
            />
            <Fact label="Em aberto" value={row.debtCents ? formatBRL(row.debtCents) : '—'} tone={row.debtCents ? 'danger' : undefined} />
            <Fact
              label="Último pagamento"
              value={row.billing.lastPayment ? formatBRL(row.billing.lastPayment.amountCents) : '—'}
              hint={row.billing.lastPayment ? `${fmtDate(row.billing.lastPayment.date)} · ${methodLabel(row.billing.lastPayment.method)}` : undefined}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ações</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <Button onClick={() => setPaying(true)}>
              <Receipt /> Registrar pagamento
            </Button>
            <Button variant="outline" onClick={() => setExtending(true)}>
              <CalendarPlus /> Adicionar dias
            </Button>
            <Button variant="outline" onClick={() => openCharge(row)}>
              <MessageCircle /> Cobrar no WhatsApp
            </Button>
            {row.status === 'active' ? (
              <Button variant="outline" onClick={() => setStatus('suspended')}>
                <Pause /> Suspender
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setStatus('active')}>
                <Play /> Reativar
              </Button>
            )}
            {row.status !== 'closed' && (
              <Button variant="ghost" className="col-span-2 text-destructive" onClick={() => setStatus('closed')}>
                <Ban /> Encerrar (cliente saiu)
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="historico">
        <TabsList className="mb-4">
          <TabsTrigger value="historico">
            <History /> Histórico
          </TabsTrigger>
          <TabsTrigger value="contato">
            <UserRound /> Contato
          </TabsTrigger>
          <TabsTrigger value="assinatura">
            <Settings2 /> Assinatura e notas
          </TabsTrigger>
        </TabsList>
        <TabsContent value="historico">
          <HistoryTab row={row} events={events} />
        </TabsContent>
        <TabsContent value="contato">
          <ContactTab row={row} />
        </TabsContent>
        <TabsContent value="assinatura">
          <SubscriptionTab row={row} />
        </TabsContent>
      </Tabs>

      <PaymentDialog row={paying ? row : null} onClose={() => setPaying(false)} />
      <ExtendDialog row={extending ? row : null} onClose={() => setExtending(false)} />
      <StatusDialog target={status ? { row, status } : null} onClose={() => setStatus(null)} />
    </>
  );
}

function Fact({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'danger' }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('truncate font-heading text-lg font-semibold', tone === 'danger' && 'text-destructive')}>{value}</p>
      {hint && <p className={cn('text-xs', tone === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>{hint}</p>}
    </div>
  );
}

// ---------- Histórico ----------

const EVENT_ICONS: Record<BillingEventType, ReactNode> = {
  create: <CircleDollarSign />,
  payment: <Receipt />,
  extend: <CalendarPlus />,
  plan_change: <Settings2 />,
  suspend: <Pause />,
  reactivate: <Play />,
  close: <Ban />,
  reversal: <Undo2 />,
};

function HistoryTab({ row, events }: { row: TenantRow; events: EventRow[] }) {
  const reverse = useReversePayment();
  const [reversing, setReversing] = useState<EventRow | null>(null);

  if (events.length === 0) {
    return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum registro ainda.</p>;
  }
  return (
    <Card className="py-0">
      <ul className="divide-y">
        {events.map((e) => (
          <li key={e.id} className={cn('flex items-start gap-3 px-4 py-3', e.reversedBy && 'opacity-55')}>
            <span
              className={cn(
                'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4',
                e.type === 'payment' ? 'bg-positive-bg text-positive' : e.type === 'reversal' || e.type === 'close' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground',
              )}
            >
              {EVENT_ICONS[e.type]}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                {BILLING_EVENT_LABELS[e.type]}
                {e.amountCents ? <span className={cn(e.type === 'reversal' && 'text-destructive')}>{e.type === 'reversal' ? '−' : ''}{formatBRL(e.amountCents)}</span> : null}
                {e.method && <span className="font-normal text-muted-foreground">· {methodLabel(e.method)}</span>}
                {e.reversedBy && <span className="rounded bg-muted px-1.5 text-xs font-normal">estornado</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {e.type === 'create' && e.plan && `${PLANS[e.plan].label}${e.toDate ? `, ativa até ${fmtDate(e.toDate)}` : ', sem vencimento'}`}
                {(e.type === 'payment' || e.type === 'extend' || e.type === 'reversal') &&
                  `Ativa até ${fmtDate(e.fromDate)} → ${fmtDate(e.toDate)}${e.days ? ` (${e.days > 0 ? '+' : ''}${e.days} dias)` : ''}`}
                {e.type === 'payment' && e.date && ` · pago em ${fmtDate(e.date)}`}
                {e.note && (e.type === 'payment' || e.type === 'extend' || e.type === 'create' || e.type === 'reversal' ? ' · ' : '')}
                {e.note}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground/80">
                {new Date(e.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {e.by}
              </p>
            </div>
            {e.type === 'payment' && !e.reversedBy && (
              <Button variant="ghost" size="sm" onClick={() => setReversing(e)}>
                <RotateCcw /> Estornar
              </Button>
            )}
          </li>
        ))}
      </ul>

      <AlertDialog open={reversing !== null} onOpenChange={(o) => !o && setReversing(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Estornar este pagamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {reversing && (
                <>
                  {formatBRL(reversing.amountCents ?? 0)} de {fmtDate(reversing.date)}. A data &quot;ativa até&quot; volta{' '}
                  {reversing.days ?? 0} dias. O lançamento continua no histórico, marcado como estornado.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                reversing &&
                reverse.mutate(
                  { row, payment: reversing, events },
                  {
                    onSuccess: () => {
                      toast.success('Pagamento estornado');
                      setReversing(null);
                    },
                    onError: (err) => toast.error(err.message),
                  },
                )
              }
            >
              Estornar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---------- Contato ----------

function ContactTab({ row }: { row: TenantRow }) {
  const save = useSaveSubscription();
  const c = row.billing.contact;
  const [f, setF] = useState({
    name: c.name ?? '',
    phone: c.phone ?? '',
    email: c.email ?? '',
    document: c.document ?? '',
    city: c.city ?? '',
    address: c.address ?? '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = billingContactSchema.safeParse(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined])));
    if (!parsed.success) return toast.error(parsed.error.issues[0]!.message);
    save.mutate(
      { row, billing: { contact: parsed.data } },
      { onSuccess: () => toast.success('Contato salvo'), onError: (err) => toast.error(err.message) },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Responsável pela loja</CardTitle>
        <CardDescription>Usado para cobrança. O dono da barbearia não vê estes dados.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nome" name="name" value={f.name} onChange={set('name')} />
          <TextField label="WhatsApp" name="phone" value={f.phone} onChange={set('phone')} placeholder="(68) 99999-0000" />
          <TextField label="E-mail" name="email" type="email" value={f.email} onChange={set('email')} />
          <TextField label="CPF/CNPJ (opcional)" name="document" value={f.document} onChange={set('document')} hint="Só se for emitir nota ou boleto (P40)." />
          <TextField label="Cidade" name="city" value={f.city} onChange={set('city')} />
          <TextField label="Endereço de cobrança" name="address" value={f.address} onChange={set('address')} />
          <Button type="submit" disabled={save.isPending} className="justify-self-start sm:col-span-2">
            {save.isPending && <Spinner />} Salvar contato
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

// ---------- Assinatura e notas ----------

function SubscriptionTab({ row }: { row: TenantRow }) {
  const save = useSaveSubscription();
  const [plan, setPlan] = useState<PlanId>(row.plan === 'free' ? 'monthly' : row.plan);
  const [price, setPrice] = useState(centsToInput(row.billing.priceCents));
  const [grace, setGrace] = useState(String(row.graceDays ?? DEFAULT_GRACE_DAYS));
  const [adjust, setAdjust] = useState(row.billing.balanceAdjustCents ? centsToInput(row.billing.balanceAdjustCents) : '');
  const [notes, setNotes] = useState(row.billing.notes ?? '');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const priceCents = parseBRL(price);
    if (priceCents === null) return toast.error('Valor inválido');
    const graceDays = Number(grace);
    if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 90) return toast.error('Tolerância entre 0 e 90 dias');
    const negative = adjust.trim().startsWith('-');
    const adjustAbs = adjust.trim() ? parseBRL(adjust.replace('-', '')) : 0;
    if (adjustAbs === null) return toast.error('Ajuste inválido');
    save.mutate(
      {
        row,
        plan,
        graceDays: graceDays === DEFAULT_GRACE_DAYS && row.graceDays === undefined ? undefined : graceDays,
        billing: { priceCents, notes: notes.trim() || undefined, balanceAdjustCents: adjustAbs ? (negative ? -adjustAbs : adjustAbs) : undefined },
      },
      { onSuccess: () => toast.success('Assinatura salva'), onError: (err) => toast.error(err.message) },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Assinatura</CardTitle>
        <CardDescription>Para mudar a data &quot;ativa até&quot;, use Registrar pagamento ou Adicionar dias (fica no histórico).</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <FormField label="Plano" htmlFor="sub-plan">
            <NativeSelect
              id="sub-plan"
              value={plan}
              onChange={(e) => {
                const p = e.target.value as PlanId;
                setPlan(p);
                setPrice(centsToInput(PLANS[p].priceCents));
              }}
            >
              {PLAN_IDS.map((p) => (
                <option key={p} value={p}>
                  {PLANS[p].label}
                  {PLANS[p].days ? ` (${PLANS[p].days} dias)` : ''}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <TextField label="Valor por período (R$)" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} hint={`Tabela: ${formatBRL(PLANS[plan].priceCents)}`} />
          <TextField
            label="Tolerância após vencer (dias)"
            name="grace"
            type="number"
            min={0}
            max={90}
            value={grace}
            onChange={(e) => setGrace(e.target.value)}
            hint={`Depois disso a loja fica bloqueada. Padrão: ${DEFAULT_GRACE_DAYS}.`}
          />
          <TextField
            label="Ajuste do valor em aberto (R$)"
            name="adjust"
            inputMode="decimal"
            placeholder="0,00"
            value={adjust}
            onChange={(e) => setAdjust(e.target.value)}
            hint="Negativo abate (ex.: -10,00). Soma ao débito calculado."
          />
          <FormField label="Notas internas" htmlFor="sub-notes" className="sm:col-span-2">
            <Textarea id="sub-notes" rows={4} placeholder="Ex.: pediu para pagar todo dia 10; indicado pelo Zé." value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
          <Button type="submit" disabled={save.isPending} className="justify-self-start sm:col-span-2">
            {save.isPending && <Spinner />} Salvar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
