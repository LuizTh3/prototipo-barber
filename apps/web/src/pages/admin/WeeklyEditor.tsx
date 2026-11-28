import { WEEKDAYS, WEEKDAY_LABELS, type TimeRange, type WeeklySchedule } from '@barber/shared';
import { Copy, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

/** Editor do expediente semanal: dias ligados/desligados e intervalos por dia. */
export function WeeklyEditor({ value, onChange }: { value: WeeklySchedule; onChange: (v: WeeklySchedule) => void }) {
  const setDay = (day: (typeof WEEKDAYS)[number], ranges: TimeRange[] | undefined) => {
    const next = { ...value };
    if (ranges?.length) next[day] = ranges;
    else delete next[day];
    onChange(next);
  };

  const copyToAll = (ranges: TimeRange[]) => {
    const next: WeeklySchedule = {};
    for (const d of WEEKDAYS) if (value[d]?.length) next[d] = ranges.map((r) => ({ ...r }));
    onChange(next);
  };

  return (
    <div className="grid gap-2">
      {[...WEEKDAYS.slice(1), WEEKDAYS[0]!].map((day) => {
        const ranges = value[day] ?? [];
        const on = ranges.length > 0;
        return (
          <div key={day} className="grid grid-cols-[110px_1fr] items-start gap-3 rounded-lg border p-2.5">
            <label className="flex h-8 items-center gap-2 text-sm font-medium">
              <Switch
                checked={on}
                onCheckedChange={(v) => setDay(day, v ? [{ start: '09:00', end: '18:00' }] : undefined)}
              />
              {WEEKDAY_LABELS[day].slice(0, 3)}
            </label>
            {on ? (
              <div className="grid gap-2">
                <AnimatePresence initial={false}>
                  {ranges.map((r, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="flex items-center gap-2"
                    >
                      <Input
                        type="time"
                        step={300}
                        className="w-28"
                        value={r.start}
                        onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))}
                      />
                      <span className="text-muted-foreground">até</span>
                      <Input
                        type="time"
                        step={300}
                        className="w-28"
                        value={r.end}
                        onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remover intervalo"
                        onClick={() => setDay(day, ranges.filter((_, j) => j !== i))}
                      >
                        <X />
                      </Button>
                    </motion.div>
                  ))}
                </AnimatePresence>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setDay(day, [...ranges, { start: ranges.at(-1)?.end ?? '13:00', end: '18:00' }])}
                  >
                    <Plus /> Intervalo
                  </Button>
                  <Button type="button" variant="ghost" size="xs" onClick={() => copyToAll(ranges)}>
                    <Copy /> Copiar para os dias ativos
                  </Button>
                </div>
              </div>
            ) : (
              <p className="flex h-8 items-center text-sm text-muted-foreground">Não atende</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
