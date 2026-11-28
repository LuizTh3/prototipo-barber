import { formatBRL, formatPhoneBR, SITUATION_ORDER, SITUATIONS, type Situation, type TenantStatus } from '@barber/shared';
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  ExternalLink,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Receipt,
  Search,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { planLabel, useTenantsAdmin, type TenantRow } from '@/data/platform';
import { cn } from '@/lib/utils';
import {
  daysText,
  ExtendDialog,
  fmtDate,
  NewTenantDialog,
  openCharge,
  PaymentDialog,
  SituationBadge,
  StatusDialog,
} from './shared';

type Filter = 'attention' | 'all' | Situation;
const ATTENTION: Situation[] = ['blocked', 'overdue', 'due_soon'];
const FILTERS: Situation[] = ['overdue', 'blocked', 'due_soon', 'trial', 'ok', 'suspended', 'closed'];

/** Área do super admin: gestão das barbearias e das assinaturas. */
export default function PlatformPage() {
  const { data, isLoading, error } = useTenantsAdmin();
  const [filter, setFilter] = useState<Filter>('attention');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<TenantRow | null>(null);
  const [extending, setExtending] = useState<TenantRow | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ row: TenantRow; status: TenantStatus } | null>(null);

  const rows = useMemo(() => data ?? [], [data]);
  const count = (s: Situation) => rows.filter((r) => r.situation === s).length;
  const attentionCount = rows.filter((r) => ATTENTION.includes(r.situation)).length;

  const visible = useMemo(() => {
    const q = search
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    const qDigits = q.replace(/\D/g, '');
    return rows
      .filter((r) =>
        filter === 'all' ? r.situation !== 'closed' : filter === 'attention' ? ATTENTION.includes(r.situation) : r.situation === filter,
      )
      .filter((r) => {
        if (!q) return true;
        const text = [r.name, r.slug, r.billing.contact.name, r.billing.contact.email, r.billing.contact.city]
          .join(' ')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '');
        const phones = `${r.billing.contact.phone ?? ''}${r.phone ?? ''}`.replace(/\D/g, '');
        return text.includes(q) || (qDigits.length >= 3 && phones.includes(qDigits));
      })
      .sort(
        (a, b) =>
          SITUATION_ORDER[a.situation] - SITUATION_ORDER[b.situation] ||
          (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999) ||
          a.name.localeCompare(b.name),
      );
  }, [rows, filter, search]);

  // Totais do topo
  const active = rows.filter((r) => r.status === 'active' && r.situation !== 'blocked');
  const monthStart = rows[0]?.today.slice(0, 7);
  const kpis = {
    active: active.filter((r) => r.situation !== 'trial').length,
    trial: count('trial'),
    mrr: rows.reduce((s, r) => s + r.monthlyCents, 0),
    debt: rows.reduce((s, r) => s + r.debtCents, 0),
    debtors: rows.filter((r) => r.debtCents > 0).length,
    dueSoon: count('due_soon'),
    received: rows
      .filter((r) => monthStart && r.billing.lastPayment?.date.startsWith(monthStart))
      .reduce((s, r) => s + (r.billing.lastPayment?.amountCents ?? 0), 0),
  };

  return (
    <>
      <PageHeader
        title="Barbearias"
        description="Assinaturas, vencimentos e cobrança."
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus /> Nova barbearia
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi icon={<Store />} label="Lojas ativas" value={String(kpis.active)} hint={kpis.trial ? `+${kpis.trial} em teste` : 'nenhuma em teste'} />
        <Kpi icon={<TrendingUp />} label="Receita mensal" value={formatBRL(kpis.mrr)} hint="estimada pelos planos" />
        <Kpi
          icon={<AlertTriangle />}
          label="Em aberto"
          value={formatBRL(kpis.debt)}
          hint={kpis.debtors ? `${kpis.debtors} loja(s)` : 'ninguém devendo'}
          tone={kpis.debt ? 'danger' : undefined}
          onClick={() => setFilter('attention')}
        />
        <Kpi
          icon={<CalendarClock />}
          label="Vencem em 7 dias"
          value={String(kpis.dueSoon)}
          hint="loja(s)"
          tone={kpis.dueSoon ? 'warning' : undefined}
          onClick={() => setFilter('due_soon')}
        />
        <Kpi icon={<Wallet />} label="Recebido no mês" value={formatBRL(kpis.received)} hint="últimos pagamentos" className="col-span-2 lg:col-span-1" />
      </div>

      <div className="mb-4 grid gap-3">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <Chip on={filter === 'attention'} onClick={() => setFilter('attention')} count={attentionCount}>
            Precisa de atenção
          </Chip>
          <Chip on={filter === 'all'} onClick={() => setFilter('all')} count={rows.filter((r) => r.situation !== 'closed').length}>
            Todas
          </Chip>
          {FILTERS.map((s) => (
            <Chip key={s} on={filter === s} onClick={() => setFilter(s)} count={count(s)}>
              {SITUATIONS[s].label}
            </Chip>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Buscar por nome, endereço, responsável, cidade ou telefone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error.message}</p>
      ) : isLoading ? (
        <div className="grid gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Store />}
          title={filter === 'attention' && !search ? 'Tudo em dia' : 'Nenhuma barbearia aqui'}
          description={filter === 'attention' && !search ? 'Nenhuma loja vencida ou perto de vencer.' : 'Mude o filtro ou a busca.'}
          action={
            filter !== 'all' ? (
              <Button variant="outline" onClick={() => setFilter('all')}>
                Ver todas
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="py-0">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.3fr_1.1fr_0.9fr_auto] gap-3 border-b px-4 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Barbearia</span>
            <span>Plano</span>
            <span>Ativa até</span>
            <span>Situação</span>
            <span className="text-right">Em aberto</span>
            <span className="w-[4.5rem]" />
          </div>
          <ul className="divide-y">
            {visible.map((r, i) => (
              <motion.li
                key={r.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 12) * 0.02 }}
              >
                <TenantLine
                  row={r}
                  onPay={() => setPaying(r)}
                  onExtend={() => setExtending(r)}
                  onStatus={(status) => setStatusTarget({ row: r, status })}
                />
              </motion.li>
            ))}
          </ul>
        </Card>
      )}

      <NewTenantDialog open={creating} onClose={() => setCreating(false)} />
      <PaymentDialog row={paying} onClose={() => setPaying(null)} />
      <ExtendDialog row={extending} onClose={() => setExtending(null)} />
      <StatusDialog target={statusTarget} onClose={() => setStatusTarget(null)} />
    </>
  );
}

function TenantLine({
  row: r,
  onPay,
  onExtend,
  onStatus,
}: {
  row: TenantRow;
  onPay: () => void;
  onExtend: () => void;
  onStatus: (s: TenantStatus) => void;
}) {
  const navigate = useNavigate();
  const contact = r.billing.contact;
  const late = r.daysLeft !== null && r.daysLeft < 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors hover:bg-muted/40 md:grid-cols-[minmax(0,2.2fr)_1fr_1.3fr_1.1fr_0.9fr_auto]">
      <Link to={`/plataforma/lojas/${r.id}`} className="min-w-0 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <p className="truncate font-medium hover:text-primary">{r.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {contact.name ?? 'Sem responsável'}
          {(contact.phone || r.phone) && ` · ${formatPhoneBR(contact.phone ?? r.phone ?? '')}`}
          {contact.city && ` · ${contact.city}`}
        </p>
      </Link>

      {/* No celular: situação ao lado do nome */}
      <div className="md:hidden">
        <SituationBadge situation={r.situation} />
      </div>

      <p className="col-span-2 text-xs text-muted-foreground md:col-span-1 md:text-sm md:text-foreground">
        <span className="md:hidden">{planLabel(r.plan)} · </span>
        <span className="hidden md:inline">{planLabel(r.plan)}</span>
        <span className="md:hidden">
          {fmtDate(r.paidUntil)} ({daysText(r.daysLeft)})
          {r.debtCents > 0 && <strong className="text-destructive"> · {formatBRL(r.debtCents)}</strong>}
        </span>
      </p>
      <p className="hidden text-sm md:block">
        {fmtDate(r.paidUntil)}
        <span className={cn('block text-xs', late ? 'text-destructive' : 'text-muted-foreground')}>{daysText(r.daysLeft)}</span>
      </p>
      <div className="hidden md:block">
        <SituationBadge situation={r.situation} />
      </div>
      <p className={cn('hidden text-right text-sm md:block', r.debtCents ? 'font-medium text-destructive' : 'text-muted-foreground')}>
        {r.debtCents ? formatBRL(r.debtCents) : '—'}
      </p>

      <div className="col-span-2 flex justify-end gap-1 md:col-span-1">
        <Button variant="ghost" size="icon-sm" aria-label={`Cobrar ${r.name} pelo WhatsApp`} title="Cobrar pelo WhatsApp" onClick={() => openCharge(r)}>
          <MessageCircle />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Ações de ${r.name}`} />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem onClick={onPay}>
              <Receipt /> Registrar pagamento
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onExtend}>
              <CalendarPlus /> Adicionar dias
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate(`/plataforma/lojas/${r.id}`)}>
              <Store /> Ver detalhes
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.open(`/b/${r.slug}`, '_blank', 'noopener')}>
              <ExternalLink /> Abrir página pública
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {r.status === 'active' ? (
              <DropdownMenuItem variant="destructive" onClick={() => onStatus('suspended')}>
                <Pause /> Suspender
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => onStatus('active')}>
                <Play /> Reativar
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  hint,
  tone,
  onClick,
  className,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
  tone?: 'danger' | 'warning';
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <CardContent className="grid gap-1">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
        {icon} {label}
      </span>
      <span className={cn('font-heading text-xl font-semibold', tone === 'danger' && 'text-destructive', tone === 'warning' && 'text-attention')}>
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </CardContent>
  );
  return (
    <Card
      size="sm"
      className={cn(onClick && 'cursor-pointer transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none', className)}
      {...(onClick && {
        onClick,
        role: 'button',
        tabIndex: 0,
        onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick()),
      })}
    >
      {body}
    </Card>
  );
}

function Chip({ on, onClick, count, children }: { on: boolean; onClick: () => void; count: number; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors',
        on ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary/40',
      )}
    >
      {children}
      <span className={cn('rounded-full px-1.5 text-xs', on ? 'bg-white/20' : 'bg-muted text-muted-foreground')}>{count}</span>
    </button>
  );
}
