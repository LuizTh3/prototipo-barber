import { nowInTz, timeOffSchema, type TimeOff } from '@barber/shared';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { EmptyState, FormField, listItemMotion, NativeSelect, PageHeader, Spinner, TextField } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { professionals, timeOffs, useTenant } from '@/data/tenantData';

const fmt = (d: string) => d.split('-').reverse().join('/');

export default function TimeOffPage() {
  const { data: tenant } = useTenant();
  const { data, isLoading } = timeOffs.useList();
  const { data: pros } = professionals.useList();
  const remove = timeOffs.useRemove();
  const [open, setOpen] = useState(false);

  const today = nowInTz(tenant?.timezone ?? 'America/Sao_Paulo').date;
  const upcoming = (data ?? []).filter((t) => t.endDate >= today);
  const proName = (id: string | null) => (id === null ? null : (pros?.find((p) => p.id === id)?.name ?? 'Barbeiro removido'));

  return (
    <>
      <PageHeader
        title="Folgas e feriados"
        description="Dias em que a loja inteira, ou um barbeiro, não atende. Esses dias somem da agenda online."
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus /> Nova folga
          </Button>
        }
      />

      {isLoading ? (
        <Skeleton className="h-20 rounded-xl" />
      ) : !upcoming.length ? (
        <EmptyState icon={<CalendarOff />} title="Nenhuma folga programada" description="Cadastre feriados, férias ou dias de folga." />
      ) : (
        <div className="grid gap-3">
          <AnimatePresence initial={false}>
            {upcoming.map((t) => (
              <motion.div key={t.id} layout {...listItemMotion}>
                <Card size="sm">
                  <CardContent className="flex items-center gap-3">
                    <div className="flex-1">
                      <p className="font-medium">
                        {t.startDate === t.endDate ? fmt(t.startDate) : `${fmt(t.startDate)} a ${fmt(t.endDate)}`}
                      </p>
                      <p className="text-xs text-muted-foreground">{t.reason || 'Sem motivo informado'}</p>
                    </div>
                    {proName(t.professionalId) ? (
                      <Badge variant="secondary">{proName(t.professionalId)}</Badge>
                    ) : (
                      <Badge>Loja inteira</Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Excluir"
                      onClick={() => remove.mutate(t.id, { onSuccess: () => toast.success('Folga removida') })}
                    >
                      <Trash2 />
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          {open && <TimeOffForm today={today} pros={pros ?? []} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function TimeOffForm({ today, pros, onDone }: { today: string; pros: { id: string; name: string }[]; onDone: () => void }) {
  const save = timeOffs.useSave();
  const [form, setForm] = useState({ who: '', startDate: today, endDate: today, reason: '' });
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = timeOffSchema.safeParse({
      professionalId: form.who || null,
      startDate: form.startDate,
      endDate: form.endDate,
      reason: form.reason || undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    save.mutate(
      { data: parsed.data as TimeOff },
      {
        onSuccess: () => {
          toast.success('Folga cadastrada');
          onDone();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Nova folga</DialogTitle>
      </DialogHeader>
      <FormField label="Quem" htmlFor="who">
        <NativeSelect id="who" value={form.who} onChange={(e) => setForm((f) => ({ ...f, who: e.target.value }))}>
          <option value="">Loja inteira (feriado, reforma...)</option>
          {pros.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="De"
          name="startDate"
          type="date"
          min={today}
          value={form.startDate}
          onChange={(e) =>
            setForm((f) => ({ ...f, startDate: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate }))
          }
        />
        <TextField
          label="Até"
          name="endDate"
          type="date"
          min={form.startDate}
          value={form.endDate}
          onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
        />
      </div>
      <TextField
        label="Motivo (opcional)"
        name="reason"
        placeholder="Feriado, férias..."
        value={form.reason}
        onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Spinner />} Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}
