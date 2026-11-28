import { addDays, formatBRL, fromMinutes, STATUS_LABELS } from '@barber/shared';
import { ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { Card, CardContent } from '@/components/ui/card';
import type { AppointmentDoc } from '@/data/agenda';
import { cn } from '@/lib/utils';
import { statusDot } from './appearance';

interface Props {
  start: string;
  today: string;
  appointments: AppointmentDoc[];
  onSelect: (a: AppointmentDoc) => void;
  onOpenDay: (date: string) => void;
}

/** Semana em lista: um cartão por dia, com os atendimentos em ordem. */
export function WeekList({ start, today, appointments, onSelect, onOpenDay }: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {days.map((d, i) => {
        const items = appointments.filter((a) => a.date === d).sort((a, b) => a.startMin - b.startMin);
        const clients = items.filter((a) => a.source !== 'block' && a.status !== 'canceled');
        const label = new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', {
          weekday: 'long',
          day: '2-digit',
          month: '2-digit',
          timeZone: 'UTC',
        });
        return (
          <motion.div key={d} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
            <Card size="sm" className={cn(d === today && 'ring-2 ring-primary/40')}>
              <CardContent>
                <button type="button" onClick={() => onOpenDay(d)} className="mb-2 flex w-full items-center justify-between">
                  <span className="font-medium first-letter:uppercase">{label}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    {clients.length} atendimento(s) · {formatBRL(clients.reduce((s, a) => s + (a.paidCents ?? a.totalCents), 0))}
                    <ChevronRight className="size-3.5" />
                  </span>
                </button>
                {items.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nada agendado.</p>
                ) : (
                  <ul className="grid gap-1">
                    {items.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(a)}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-muted',
                            a.status === 'canceled' && 'line-through opacity-60',
                          )}
                        >
                          <span className={cn('size-2 shrink-0 rounded-full', statusDot[a.status])} title={STATUS_LABELS[a.status]} />
                          <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{fromMinutes(a.startMin)}</span>
                          <span className="truncate">{a.clientSnapshot.name}</span>
                          <span className="ml-auto truncate text-xs text-muted-foreground">{a.professionalName}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </motion.div>
        );
      })}
    </div>
  );
}
