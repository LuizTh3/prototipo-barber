import { formatBRL, formatPhoneBR, fromMinutes, nowInTz, statsDocId, type DailyStats } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { CalendarClock, Check, Circle, ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { EmptyState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppointments } from '@/data/agenda';
import { professionals, services, useTenant } from '@/data/tenantData';
import { db } from '@/lib/db';
import { cn } from '@/lib/utils';
import { statusDot } from './agenda/appearance';

function useTodayStats(tenantId: string | undefined, date: string, enabled: boolean) {
  return useQuery({
    queryKey: ['stats', tenantId, date],
    enabled: Boolean(tenantId) && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'tenants', tenantId!, 'stats', statsDocId(date)));
      return (snap.data() as DailyStats | undefined) ?? null;
    },
  });
}

function Metric({ label, value, i }: { label: string; value: string; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
      <Card size="sm">
        <CardContent>
          <p className="text-xs text-muted-foreground">{label}</p>
          <motion.p key={value} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="mt-1 font-heading text-2xl font-semibold">
            {value}
          </motion.p>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default function DashboardPage() {
  const { claims } = useAuth();
  const { data: tenant } = useTenant();
  const isOwner = claims.role === 'owner';
  const today = nowInTz(tenant?.timezone ?? 'America/Sao_Paulo').date;
  const svc = services.useList();
  const pros = professionals.useList();
  const todayAppts = useAppointments(today, today);
  const stats = useTodayStats(tenant?.id, today, isOwner);

  const list = (todayAppts.data ?? [])
    .filter((a) => a.source !== 'block' && a.status !== 'canceled')
    .sort((a, b) => a.startMin - b.startMin);
  const pending = list.filter((a) => a.status === 'scheduled' || a.status === 'confirmed');
  const s = stats.data;

  const steps = [
    { done: svc.data?.some((x) => x.active) ?? false, label: 'Cadastrar serviços', to: '/admin/servicos' },
    { done: pros.data?.some((p) => p.active) ?? false, label: 'Cadastrar barbeiros e horários', to: '/admin/barbeiros' },
    { done: Boolean(tenant?.address || tenant?.phone), label: 'Completar endereço e telefone', to: '/admin/configuracoes' },
  ];
  const setupDone = steps.every((x) => x.done);

  return (
    <>
      <PageHeader title={`Olá${tenant ? `, ${tenant.name}` : ''}`} description="Resumo de hoje." />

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

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {isOwner && <Metric i={0} label="Faturamento hoje" value={formatBRL(s?.revenueCents ?? 0)} />}
        {isOwner && <Metric i={1} label="Atendimentos concluídos" value={String(s?.count ?? 0)} />}
        {isOwner && (
          <Metric i={2} label="Ticket médio" value={s?.count ? formatBRL(Math.round(s.revenueCents / s.count)) : '—'} />
        )}
        <Metric i={3} label="Ainda a atender" value={String(pending.length)} />
      </div>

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
