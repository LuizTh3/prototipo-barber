import { fromMinutes, toMinutes, workRangesOn, type Professional, type TimeOff } from '@barber/shared';
import { motion } from 'motion/react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { AppointmentDoc } from '@/data/agenda';
import { cn } from '@/lib/utils';
import { cardClass } from './appearance';

const SLOT = 15; // minutos por linha
const ROW_PX = 22; // altura de cada linha
const PX_PER_MIN = ROW_PX / SLOT;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

interface Props {
  date: string;
  professionals: (Professional & { id: string })[];
  appointments: AppointmentDoc[];
  timeOffs: TimeOff[];
  onSelect: (a: AppointmentDoc) => void;
  onEmptySlot: (professionalId: string, start: string) => void;
}

/** Agenda do dia: uma coluna por barbeiro, faixas de expediente destacadas. */
export function DayGrid({ date, professionals, appointments, timeOffs, onSelect, onEmptySlot }: Props) {
  const ranges = Object.fromEntries(professionals.map((p) => [p.id, workRangesOn(p, date, timeOffs)]));

  // Janela visível: do primeiro início ao último fim (expediente ou agendamentos), em horas cheias.
  const mins = [
    ...Object.values(ranges).flatMap((rs) => rs.flatMap((r) => [toMinutes(r.start), toMinutes(r.end)])),
    ...appointments.flatMap((a) => [a.startMin, a.endMin]),
  ];
  const dayStart = mins.length ? Math.floor(Math.min(...mins) / 60) * 60 : 8 * 60;
  const dayEnd = mins.length ? Math.ceil(Math.max(...mins) / 60) * 60 : 20 * 60;
  const rows = (dayEnd - dayStart) / SLOT;

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div className="grid min-w-fit" style={{ gridTemplateColumns: `56px repeat(${professionals.length}, minmax(160px, 1fr))` }}>
        {/* Cabeçalho */}
        <div className="sticky left-0 z-20 border-b bg-card" />
        {professionals.map((p) => {
          const off = ranges[p.id]!.length === 0;
          return (
            <div key={p.id} className="flex items-center gap-2 border-b border-l px-3 py-2">
              <Avatar className="size-7">
                <AvatarFallback className="bg-primary/10 text-xs text-primary">{initials(p.name)}</AvatarFallback>
              </Avatar>
              <span className="truncate text-sm font-medium">{p.name}</span>
              {off && <span className="ml-auto text-xs text-muted-foreground">folga</span>}
            </div>
          );
        })}

        {/* Régua de horas */}
        <div className="sticky left-0 z-10 bg-card" style={{ height: rows * ROW_PX }}>
          {Array.from({ length: rows / 4 }).map((_, h) => (
            <div
              key={h}
              className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground"
              style={{ top: h * 4 * ROW_PX }}
            >
              {h > 0 && fromMinutes(dayStart + h * 60)}
            </div>
          ))}
        </div>

        {/* Colunas dos barbeiros */}
        {professionals.map((p) => {
          const work = ranges[p.id]!;
          const isWorking = (m: number) => work.some((r) => toMinutes(r.start) <= m && m < toMinutes(r.end));
          const own = appointments.filter((a) => a.professionalId === p.id);
          return (
            <div key={p.id} className="relative border-l" style={{ height: rows * ROW_PX }}>
              {/* Linhas clicáveis (encaixe) */}
              {Array.from({ length: rows }).map((_, i) => {
                const m = dayStart + i * SLOT;
                return (
                  <button
                    key={i}
                    type="button"
                    title={`Encaixe às ${fromMinutes(m)}`}
                    onClick={() => onEmptySlot(p.id, fromMinutes(m))}
                    className={cn(
                      'absolute inset-x-0 border-t transition-colors hover:bg-primary/5',
                      i % 4 === 0 ? 'border-border' : 'border-border/40',
                      !isWorking(m) && 'bg-muted/60',
                    )}
                    style={{ top: i * ROW_PX, height: ROW_PX }}
                  />
                );
              })}

              {/* Agendamentos */}
              {own.map((a, i) => (
                <motion.button
                  key={a.id}
                  type="button"
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(i, 8) * 0.02 }}
                  whileHover={{ scale: 1.01 }}
                  onClick={() => onSelect(a)}
                  className={cn(
                    'absolute inset-x-1 z-10 overflow-hidden rounded-md border px-2 py-1 text-left text-xs shadow-sm',
                    cardClass(a),
                  )}
                  style={{ top: (a.startMin - dayStart) * PX_PER_MIN + 1, height: Math.max((a.endMin - a.startMin) * PX_PER_MIN - 2, 18) }}
                >
                  <p className="truncate font-medium">
                    {fromMinutes(a.startMin)} · {a.clientSnapshot.name}
                  </p>
                  {a.endMin - a.startMin >= 30 && (
                    <p className="truncate opacity-80">{a.services.map((s) => s.name).join(' + ') || a.notes}</p>
                  )}
                </motion.button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
