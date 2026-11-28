import {
  BILLING_METHODS,
  createTenantSchema,
  DEFAULT_TRIAL_DAYS,
  extendPaidUntil,
  formatBRL,
  normalizePhoneBR,
  PAID_PLANS,
  PLAN_IDS,
  PLANS,
  SITUATIONS,
  whatsappLink,
  type BillingMethod,
  type PlanId,
  type Situation,
  type TenantStatus,
} from '@barber/shared';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FormField, NativeSelect, Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useExtend, useRegisterPayment, useSetStatus, type TenantRow } from '@/data/platform';
import { api } from '@/lib/api';
import { centsToInput, parseBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';

// ---------- Formatação ----------

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '—';

export function daysText(days: number | null): string {
  if (days === null) return 'sem vencimento';
  if (days === 0) return 'vence hoje';
  if (days > 0) return days === 1 ? 'falta 1 dia' : `faltam ${days} dias`;
  return days === -1 ? 'venceu ontem' : `venceu há ${-days} dias`;
}

const TONES = {
  info: 'bg-primary/10 text-primary',
  success: 'bg-positive-bg text-positive',
  warning: 'bg-attention-bg text-attention',
  danger: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
} as const;

export function SituationBadge({ situation, className }: { situation: Situation; className?: string }) {
  const s = SITUATIONS[situation];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[s.tone], className)}>
      <span className="size-1.5 rounded-full bg-current" />
      {s.label}
    </span>
  );
}

// ---------- Cobrança pelo WhatsApp (P43: clique, sem envio automático) ----------

export function chargeMessage(row: TenantRow): string {
  const who = row.billing.contact.name?.split(' ')[0] ?? 'tudo bem';
  const value = row.debtCents > 0 ? formatBRL(row.debtCents) : formatBRL(row.billing.priceCents);
  const when =
    row.daysLeft === null
      ? ''
      : row.daysLeft >= 0
        ? `vence em ${fmtDate(row.paidUntil)}`
        : `venceu em ${fmtDate(row.paidUntil)}`;
  return [
    `Olá, ${who}! Aqui é do Na Régua Norte ✂️`,
    '',
    `A assinatura da *${row.name}* ${when}.`,
    `Valor: *${value}*.`,
    '',
    'Pode pagar por Pix e me mandar o comprovante por aqui. Obrigado!',
  ].join('\n');
}

export function contactPhone(row: TenantRow): string | null {
  return normalizePhoneBR(row.billing.contact.phone ?? row.phone ?? '');
}

export function openCharge(row: TenantRow) {
  const phone = contactPhone(row);
  if (!phone) return toast.error('Cadastre o WhatsApp do responsável na aba Contato.');
  window.open(whatsappLink(phone, chargeMessage(row)), '_blank', 'noopener');
}

// ---------- Diálogos ----------

type DialogProps = { row: TenantRow | null; onClose: () => void };

/** Registrar pagamento: estende "ativa até" pelos períodos pagos. */
export function PaymentDialog({ row, onClose }: DialogProps) {
  return (
    <Dialog open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{row && <PaymentForm row={row} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function PaymentForm({ row, onClose }: { row: TenantRow; onClose: () => void }) {
  const save = useRegisterPayment();
  const initialPlan: PlanId = row.plan !== 'free' && PAID_PLANS.includes(row.plan) ? row.plan : 'monthly';
  const [plan, setPlan] = useState<PlanId>(initialPlan);
  const [periods, setPeriods] = useState('1');
  const [amount, setAmount] = useState(centsToInput(row.debtCents || row.billing.priceCents || PLANS[initialPlan].priceCents));
  const [date, setDate] = useState(row.today);
  const [method, setMethod] = useState<BillingMethod>('pix');
  const [note, setNote] = useState('');

  const n = Math.max(0, Number(periods) || 0);
  const days = (PLANS[plan].days ?? 0) * n;
  const to = days ? extendPaidUntil(row.paidUntil, days, row.today) : row.paidUntil;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const amountCents = parseBRL(amount);
    if (!amountCents) return toast.error('Informe o valor recebido');
    save.mutate(
      { row, plan, date, amountCents, method, periods: n, note: note || undefined },
      {
        onSuccess: () => {
          toast.success(`Pagamento registrado. Ativa até ${fmtDate(to)}`);
          onClose();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Registrar pagamento</DialogTitle>
        <DialogDescription>{row.name}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Plano" htmlFor="pay-plan">
          <NativeSelect
            id="pay-plan"
            value={plan}
            onChange={(e) => {
              const p = e.target.value as PlanId;
              setPlan(p);
              if (p !== row.plan) setAmount(centsToInput(PLANS[p].priceCents * n));
            }}
          >
            {PAID_PLANS.map((p) => (
              <option key={p} value={p}>
                {PLANS[p].label} ({PLANS[p].days} dias)
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <TextField label="Períodos pagos" name="periods" type="number" min={0} max={24} value={periods} onChange={(e) => setPeriods(e.target.value)} />
        <TextField label="Valor recebido (R$)" name="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <TextField label="Data do pagamento" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <FormField label="Forma de pagamento" htmlFor="pay-method">
        <NativeSelect id="pay-method" value={method} onChange={(e) => setMethod(e.target.value as BillingMethod)}>
          {Object.entries(BILLING_METHODS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Observação (opcional)" htmlFor="pay-note">
        <Textarea id="pay-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <p className="rounded-lg bg-muted p-3 text-sm">
        Ativa até: <strong>{fmtDate(row.paidUntil)}</strong> → <strong className="text-primary">{fmtDate(to)}</strong>
        {row.daysLeft !== null && row.daysLeft < 0 && n > 0 && (
          <span className="mt-1 block text-xs text-muted-foreground">Conta a partir do vencimento, não de hoje.</span>
        )}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner />} Registrar
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Adicionar dias (cortesia, compensação, negociação) ou corrigir para menos. */
export function ExtendDialog({ row, onClose }: DialogProps) {
  return (
    <Dialog open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{row && <ExtendForm row={row} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function ExtendForm({ row, onClose }: { row: TenantRow; onClose: () => void }) {
  const save = useExtend();
  const [days, setDays] = useState('30');
  const [note, setNote] = useState('');
  const n = Number(days) || 0;
  const to = extendPaidUntil(row.paidUntil, n, row.today);

  function setUntil(date: string) {
    if (!date) return;
    const base = row.paidUntil ?? row.today;
    setDays(String(Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${base}T00:00:00Z`)) / 86_400_000)));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!n) return toast.error('Informe os dias');
    save.mutate(
      { row, days: n, note: note || undefined },
      {
        onSuccess: () => {
          toast.success(`Ativa até ${fmtDate(to)}`);
          onClose();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Adicionar dias</DialogTitle>
        <DialogDescription>{row.name}: quanto tempo a loja fica ativa sem pagamento.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        {[7, 15, 30, 60].map((d) => (
          <Button key={d} type="button" size="sm" variant={n === d ? 'default' : 'outline'} onClick={() => setDays(String(d))}>
            +{d} dias
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Dias" name="days" type="number" value={days} onChange={(e) => setDays(e.target.value)} hint="Negativo corrige para menos." />
        <TextField label="Ou ativa até" name="until" type="date" value={to} onChange={(e) => setUntil(e.target.value)} />
      </div>
      <FormField label="Motivo (opcional)" htmlFor="ext-note">
        <Textarea id="ext-note" rows={2} placeholder="Cortesia, compensação, negociação..." value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <p className="rounded-lg bg-muted p-3 text-sm">
        Ativa até: <strong>{fmtDate(row.paidUntil)}</strong> → <strong className="text-primary">{fmtDate(to)}</strong>
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner />} Confirmar
        </Button>
      </DialogFooter>
    </form>
  );
}

const STATUS_COPY: Record<TenantStatus, { title: string; text: string; action: string }> = {
  suspended: {
    title: 'Suspender',
    text: 'A página pública sai do ar e ninguém agenda online. Nada é apagado; dá para reativar depois.',
    action: 'Suspender',
  },
  closed: {
    title: 'Encerrar',
    text: 'Para clientes que saíram. A loja sai do ar e some da lista padrão. Os dados ficam guardados.',
    action: 'Encerrar',
  },
  active: {
    title: 'Reativar',
    text: 'A loja volta a funcionar. A situação passa a seguir a data "ativa até".',
    action: 'Reativar',
  },
};

export function StatusDialog({ target, onClose }: { target: { row: TenantRow; status: TenantStatus } | null; onClose: () => void }) {
  const save = useSetStatus();
  const [note, setNote] = useState('');
  const copy = target && STATUS_COPY[target.status];
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {target && copy && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(
                { ...target, note: note || undefined },
                {
                  onSuccess: () => {
                    toast.success(`${target.row.name}: ${copy.action.toLowerCase()} feito`);
                    setNote('');
                    onClose();
                  },
                  onError: (err) => toast.error(err.message),
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {copy.title} {target.row.name}?
              </DialogTitle>
              <DialogDescription>{copy.text}</DialogDescription>
            </DialogHeader>
            <FormField label="Motivo (opcional)" htmlFor="st-note">
              <Textarea id="st-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant={target.status === 'active' ? 'default' : 'destructive'} disabled={save.isPending}>
                {save.isPending && <Spinner />} {copy.action}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Nova barbearia: dados da loja, plano, dias iniciais e contato do responsável. */
export function NewTenantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">{open && <NewTenantForm onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function NewTenantForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    name: '',
    slug: '',
    ownerEmail: '',
    phone: '',
    plan: 'trial' as PlanId,
    activeDays: String(DEFAULT_TRIAL_DAYS),
    price: centsToInput(PLANS.monthly.priceCents),
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    city: '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const slugify = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = createTenantSchema.safeParse({
      name: f.name,
      slug: f.slug,
      ownerEmail: f.ownerEmail,
      phone: f.phone || undefined,
      plan: f.plan,
      activeDays: Number(f.activeDays) || 0,
      priceCents: parseBRL(f.price) ?? undefined,
      contact: {
        name: f.contactName || undefined,
        phone: f.contactPhone || undefined,
        email: f.contactEmail || undefined,
        city: f.city || undefined,
      },
    });
    if (!parsed.success) return toast.error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' · '));
    setBusy(true);
    try {
      await api<{ tenantId: string }>('/admin/tenants', { method: 'POST', body: JSON.stringify(parsed.data) });
      toast.success(`Barbearia criada! Página pública: /b/${parsed.data.slug}`);
      void qc.invalidateQueries({ queryKey: ['platform'] });
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <DialogHeader>
        <DialogTitle>Nova barbearia</DialogTitle>
        <DialogDescription>O dono precisa ter criado uma conta no site antes.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Nome"
          name="name"
          required
          value={f.name}
          onChange={(e) => setF((x) => ({ ...x, name: e.target.value, slug: x.slug === slugify(x.name) ? slugify(e.target.value) : x.slug }))}
        />
        <TextField label="Endereço público (slug)" name="slug" placeholder="barbearia-do-ze" required value={f.slug} onChange={set('slug')} />
        <TextField label="E-mail da conta do dono" name="ownerEmail" type="email" required value={f.ownerEmail} onChange={set('ownerEmail')} />
        <TextField label="Telefone da loja" name="phone" value={f.phone} onChange={set('phone')} />
      </div>

      <p className="text-sm font-medium">Assinatura</p>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Plano" htmlFor="nt-plan">
          <NativeSelect
            id="nt-plan"
            value={f.plan}
            onChange={(e) => {
              const plan = e.target.value as PlanId;
              setF((x) => ({ ...x, plan, activeDays: String(PLANS[plan].days ?? 0) }));
            }}
          >
            {PLAN_IDS.map((p) => (
              <option key={p} value={p}>
                {PLANS[p].label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <TextField label="Dias ativos" name="activeDays" type="number" min={0} value={f.activeDays} onChange={set('activeDays')} hint="0 = sem vencimento" />
        <TextField label="Valor (R$)" name="price" inputMode="decimal" value={f.price} onChange={set('price')} hint="Por período" />
      </div>

      <p className="text-sm font-medium">Responsável (cobrança)</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Nome" name="contactName" value={f.contactName} onChange={set('contactName')} />
        <TextField label="WhatsApp" name="contactPhone" value={f.contactPhone} onChange={set('contactPhone')} />
        <TextField label="E-mail" name="contactEmail" type="email" value={f.contactEmail} onChange={set('contactEmail')} />
        <TextField label="Cidade" name="city" value={f.city} onChange={set('city')} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Spinner />} Criar barbearia
        </Button>
      </DialogFooter>
    </form>
  );
}
