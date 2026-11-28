import {
  formatBRL,
  formatPhoneBR,
  fromMinutes,
  nowInTz,
  PAYMENT_LABELS,
  WEEKDAY_LABELS,
  WEEKDAYS,
  tenantTimezone,
  type PaymentMethod,
} from '@barber/shared';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, Check, Circle } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { BarList, ColumnChart } from '@/components/charts';
import { EmptyState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAppointments, usePendingPast } from '@/data/agenda';
import {
  daysIn,
  deltaPct,
  PERIOD_LABELS,
  periodRange,
  previousRange,
  useStatsSummary,
  type PeriodKey,
} from '@/data/stats';
import { professionals, services, useTenant } from '@/data/tenantData';
import { cn } from '@/lib/utils';
import { statusDot } from './agenda/appearance';

const compactBRL = (cents: number) =>
  cents >= 100_000 ? `R$ ${(cents / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : formatBRL(cents);

function Metric({
  label,
  value,
  delta,
  invert,
  i,
  loading,
}: {
  label: string;
  value: string;
  delta?: number | null;
  invert?: boolean; // para faltas, subir é ruim
  i: number;
  loading?: boolean;
}) {
  const good = delta == null ? null : invert ? delta < 0 : delta > 0;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
      <Card size="sm">
        <CardContent>
          <p className="text-xs text-muted-foreground">{label}</p>
          {loading ? (
            <Skeleton className="mt-1 h-8 w-24" />
          ) : (
            <motion.p key={value} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="mt-1 font-heading text-2xl font-semibold">
              {value}
            </motion.p>
          )}
          {delta != null && delta !== 0 && !loading && (
            <p className={cn('mt-0.5 flex items-center gap-0.5 text-xs', good ? 'text-positive' : 'text-destructive')}>
              {delta > 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
              {Math.abs(delta)}% vs período anterior
            </p>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function OwnerOverview({ today }: { today: string }) {
  const [period, setPeriod] = useState<PeriodKey>('month');
  const range = periodRange(period, today);
  const cur = useStatsSummary(range);
  const prev = useStatsSummary(previousRange(range));
  const pros = professionals.useList();
  const svc = services.useList();
  const s = cur.data;
  const p = prev.data;

  const ticket = s?.count ? Math.round(s.revenueCents / s.count) : 0;
  const prevTicket = p?.count ? Math.round(p.revenueCents / p.count) : 0;
  const noShowRate = s && s.count + s.noShows ? Math.round((s.noShows / (s.count + s.noShows)) * 100) : 0;

  const days = daysIn(range);
  const columns = days.map((d) => {
    const label = d.slice(8, 10);
    const long = new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
    const v = s?.byDay[d] ?? 0;
    return {
      key: d,
      label,
      value: v,
      tooltip: (
        <>
          <p className="font-medium capitalize">{long}</p>
          <p className="text-muted-foreground">{formatBRL(v)}</p>
        </>
      ),
    };
  });

  const proName = (id: string) => pros.data?.find((x) => x.id === id)?.name ?? 'Barbeiro removido';
  const proPct = (id: string) => pros.data?.find((x) => x.id === id)?.commissionPct ?? 0;
  const svcName = (id: string) => svc.data?.find((x) => x.id === id)?.name ?? 'Serviço removido';

  const byPro = Object.entries(s?.byProfessional ?? {})
    .map(([id, v]) => ({
      key: id,
      label: proName(id),
      value: v.revenueCents,
      detail: `${v.count} atend. · comissão ≈ ${formatBRL(Math.round((v.revenueCents * proPct(id)) / 100))}`,
    }))
    .sort((a, b) => b.value - a.value);
  const bySvc = Object.entries(s?.byService ?? {})
    .map(([id, v]) => ({ key: id, label: svcName(id), value: v.count, detail: formatBRL(v.revenueCents) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  const byPay = (Object.entries(s?.byPayment ?? {}) as [PaymentMethod, number][])
    .filter(([, v]) => v > 0)
    .map(([m, v]) => ({ key: m, label: PAYMENT_LABELS[m], value: v }))
    .sort((a, b) => b.value - a.value);
  const byWeekday = [...WEEKDAYS.slice(1), WEEKDAYS[0]!]
    .map((w) => ({ key: w, label: WEEKDAY_LABELS[w], value: s?.byWeekday[w] ?? 0 }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <section className="mb-6 grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">Visão geral</h2>
        <Tabs value={period} onValueChange={(v) => setPeriod(v as PeriodKey)}>
          <TabsList>
            {(['today', '7d', 'month', 'lastMonth'] as PeriodKey[]).map((k) => (
              <TabsTrigger key={k} value={k}>
                {PERIOD_LABELS[k]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric i={0} label="Faturamento" loading={cur.isLoading} value={formatBRL(s?.revenueCents ?? 0)} delta={p && s ? deltaPct(s.revenueCents, p.revenueCents) : null} />
        <Metric i={1} label="Atendimentos" loading={cur.isLoading} value={String(s?.count ?? 0)} delta={p && s ? deltaPct(s.count, p.count) : null} />
        <Metric i={2} label="Ticket médio" loading={cur.isLoading} value={ticket ? formatBRL(ticket) : '—'} delta={deltaPct(ticket, prevTicket)} />
        <Metric i={3} label="Faltas" loading={cur.isLoading} value={`${s?.noShows ?? 0} (${noShowRate}%)`} delta={p && s ? deltaPct(s.noShows, p.noShows) : null} invert />
      </div>

      {period !== 'today' && (
        <Card>
          <CardHeader>
            <CardTitle>Faturamento por dia</CardTitle>
            <CardDescription>{PERIOD_LABELS[period]}</CardDescription>
          </CardHeader>
          <CardContent>
            {cur.isLoading ? <Skeleton className="h-52" /> : <ColumnChart title="Faturamento por dia" data={columns} formatValue={compactBRL} minScale={10_000} />}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Por barbeiro</CardTitle>
            <CardDescription>Faturamento e comissão estimada (valores exatos em Relatórios)</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList items={byPro} formatValue={formatBRL} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Serviços mais feitos</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList items={bySvc} formatValue={(v) => `${v}×`} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Formas de pagamento</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList items={byPay} formatValue={formatBRL} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Dias da semana mais fortes</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList items={byWeekday} formatValue={formatBRL} />
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { claims } = useAuth();
  const { data: tenant } = useTenant();
  const isOwner = claims.role === 'owner';
  const today = nowInTz(tenantTimezone(tenant)).date;
  const svc = services.useList();
  const pros = professionals.useList();
  const todayAppts = useAppointments(today, today);
  const pendingPast = usePendingPast(today);

  const list = (todayAppts.data ?? [])
    .filter((a) => a.source !== 'block' && a.status !== 'canceled')
    .sort((a, b) => a.startMin - b.startMin);

  const steps = [
    { done: svc.data?.some((x) => x.active) ?? false, label: 'Cadastrar serviços', to: '/admin/servicos' },
    { done: pros.data?.some((p) => p.active) ?? false, label: 'Cadastrar barbeiros e horários', to: '/admin/barbeiros' },
    { done: Boolean(tenant?.address || tenant?.phone), label: 'Completar endereço e telefone', to: '/admin/configuracoes' },
  ];
  const setupDone = steps.every((x) => x.done);

  return (
    <>
      <PageHeader title={`Olá${tenant ? `, ${tenant.name}` : ''}`} description="Resumo da sua barbearia." />

      {isOwner && !setupDone && !svc.isLoading && (
        <Card className="mb-6 border-primary/30 bg-accent">
          <CardHeader>
            <CardTitle>Deixe sua página pronta para receber agendamentos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {steps.map((st, i) => (
              <motion.div key={st.to} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }}>
                <Link to={st.to} className="flex items-center gap-2 text-sm hover:underline">
                  {st.done ? <Check className="size-4 text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className={st.done ? 'text-muted-foreground line-through' : ''}>{st.label}</span>
                </Link>
              </motion.div>
            ))}
          </CardContent>
        </Card>
      )}

      {pendingPast.length > 0 && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="mb-6 border-attention/50 bg-attention-bg">
            <CardContent className="flex flex-wrap items-center gap-3">
              <AlertTriangle className="size-5 text-attention" />
              <p className="flex-1 text-sm">
                <strong>{pendingPast.length}</strong> atendimento(s) de dias anteriores sem conclusão nem falta. Eles não entram no
                faturamento até serem resolvidos.
              </p>
              <Button variant="outline" size="sm" render={<Link to={`/admin/agenda?data=${pendingPast[0]!.date}`} />}>
                Resolver <ArrowRight />
              </Button>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {isOwner && <OwnerOverview today={today} />}

      <Card>
        <CardHeader>
          <CardTitle>Agenda de hoje</CardTitle>
          <CardAction>
            <Button variant="ghost" size="sm" render={<Link to="/admin/agenda" />}>
              Abrir agenda <ArrowRight />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {todayAppts.isLoading ? (
            <Skeleton className="h-24" />
          ) : list.length === 0 ? (
            <EmptyState icon={<CalendarClock />} title="Nada agendado para hoje" description="Compartilhe o link da sua página pública com os clientes." />
          ) : (
            <ul className="divide-y">
              {list.map((a, i) => (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 10) * 0.03 }}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
                >
                  <span className={cn('size-2 rounded-full', statusDot[a.status])} />
                  <span className="w-24 text-sm tabular-nums text-muted-foreground">
                    {fromMinutes(a.startMin)}–{fromMinutes(a.endMin)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{a.clientSnapshot.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.clientSnapshot.phone && `${formatPhoneBR(a.clientSnapshot.phone)} · `}
                      {a.services.map((x) => x.name).join(' + ')}
                    </p>
                  </div>
                  <Badge variant="secondary">{a.professionalName}</Badge>
                  <span className="text-sm font-medium">{formatBRL(a.paidCents ?? a.totalCents)}</span>
                </motion.li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
