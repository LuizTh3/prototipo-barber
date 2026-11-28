import { formatBRL, formatPhoneBR, fromMinutes, nowInTz, type Appointment } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { CalendarClock, Check, Circle } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { EmptyState, PageHeader } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { professionals, services, useTenant } from '@/data/tenantData';
import { db } from '@/lib/db';

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });

function useUpcoming(timezone?: string) {
  const { claims } = useAuth();
  const today = timezone ? nowInTz(timezone).date : '';
  return useQuery({
    queryKey: ['appointments', 'upcoming', claims.tenantId, today],
    enabled: Boolean(timezone && claims.tenantId),
    staleTime: 60_000,
    queryFn: async () => {
      const q = query(
        collection(db, 'tenants', claims.tenantId!, 'appointments'),
        where('date', '>=', today),
        orderBy('date'),
        limit(50),
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Appointment) }))
        .filter((a) => a.status === 'scheduled' || a.status === 'confirmed')
        .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
    },
  });
}

export default function DashboardPage() {
  const { claims } = useAuth();
  const { data: tenant } = useTenant();
  const isOwner = claims.role === 'owner';
  const svc = services.useList();
  const pros = professionals.useList();
  const upcoming = useUpcoming(tenant?.timezone);

  const steps = [
    { done: (svc.data?.some((s) => s.active) ?? false), label: 'Cadastrar serviços', to: '/admin/servicos' },
    { done: (pros.data?.some((p) => p.active) ?? false), label: 'Cadastrar barbeiros e horários', to: '/admin/barbeiros' },
    { done: Boolean(tenant?.address || tenant?.phone), label: 'Completar endereço e telefone', to: '/admin/configuracoes' },
  ];
  const setupDone = steps.every((s) => s.done);

  return (
    <>
      <PageHeader title={`Olá${tenant ? `, ${tenant.name}` : ''}`} description="Resumo da sua barbearia." />

      {isOwner && !setupDone && !svc.isLoading && (
        <Card className="mb-6 border-primary/30 bg-primary/5">
          <CardHeader>
            <CardTitle>Deixe sua página pronta para receber agendamentos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {steps.map((s, i) => (
              <motion.div key={s.to} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }}>
                <Link to={s.to} className="flex items-center gap-2 text-sm hover:underline">
                  {s.done ? <Check className="size-4 text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className={s.done ? 'text-muted-foreground line-through' : ''}>{s.label}</span>
                </Link>
              </motion.div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Próximos agendamentos</CardTitle>
        </CardHeader>
        <CardContent>
          {upcoming.isLoading ? (
            <Skeleton className="h-24" />
          ) : !upcoming.data?.length ? (
            <EmptyState icon={<CalendarClock />} title="Nenhum agendamento futuro" description="Compartilhe o link da sua página pública com os clientes." />
          ) : (
            <ul className="divide-y">
              {upcoming.data.map((a, i) => (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 10) * 0.03 }}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
                >
                  <div className="w-28 text-sm">
                    <p className="font-medium capitalize">{fmtDate(a.date)}</p>
                    <p className="text-muted-foreground">
                      {fromMinutes(a.startMin)}–{fromMinutes(a.endMin)}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{a.clientSnapshot.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatPhoneBR(a.clientSnapshot.phone)} · {a.services.map((s) => s.name).join(' + ')}
                    </p>
                  </div>
                  <Badge variant="secondary">{a.professionalName}</Badge>
                  <span className="text-sm font-medium">{formatBRL(a.totalCents)}</span>
                </motion.li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">A agenda completa (dia/semana, encaixe, conclusão) chega na Fase 1c.</p>
        </CardContent>
      </Card>
    </>
  );
}
