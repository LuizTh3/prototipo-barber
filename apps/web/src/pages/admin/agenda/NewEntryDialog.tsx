import {
  blockSchema,
  DEFAULT_BOOKING_RULES,
  formatBRL,
  fromMinutes,
  maskPhoneBR,
  toMinutes,
  walkInSchema,
  type Professional,
  type Service,
  type Tenant,
} from '@barber/shared';
import { Check } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FormField, NativeSelect, Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { createBlock, createWalkIn } from '@/data/agenda';
import { cn } from '@/lib/utils';

export interface NewEntryDraft {
  kind: 'walk_in' | 'block';
  date: string;
  professionalId?: string;
  start?: string;
}

interface Props {
  draft: NewEntryDraft | null;
  onClose: () => void;
  tenant: Tenant & { id: string };
  professionals: (Professional & { id: string })[];
  services: (Service & { id: string })[];
}

/** Novo encaixe (cliente sem agendamento) ou bloqueio de horário. */
export function NewEntryDialog({ draft, onClose, tenant, professionals, services }: Props) {
  const [kind, setKind] = useState<'walk_in' | 'block'>('walk_in');
  const [proId, setProId] = useState('');
  const [date, setDate] = useState('');
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setKind(draft.kind);
    setProId(draft.professionalId ?? professionals[0]?.id ?? '');
    setDate(draft.date);
    setStart(draft.start ?? '09:00');
    setEnd(fromMinutes(Math.min(toMinutes(draft.start ?? '09:00') + 60, 23 * 60 + 45)));
    setServiceIds([]);
    setName('');
    setPhone('');
    setNotes('');
  }, [draft, professionals]);

  const pro = professionals.find((p) => p.id === proId);
  const offered = services.filter((s) => !pro || pro.serviceIds.includes(s.id));
  const chosen = services.filter((s) => serviceIds.includes(s.id));
  const duration = chosen.reduce((s, x) => s + x.durationMin, 0);
  const rules = { ...DEFAULT_BOOKING_RULES, ...tenant.bookingRules };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pro) return toast.error('Escolha o barbeiro');
    const common = { tenantId: tenant.id, timezone: tenant.timezone, stepMin: rules.slotStepMin, professional: pro, date, start };
    setBusy(true);
    try {
      if (kind === 'walk_in') {
        const parsed = walkInSchema.safeParse({ professionalId: proId, serviceIds, date, start, name, phone, notes: notes || undefined });
        if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
        await createWalkIn({ ...common, services: chosen, name: parsed.data.name, phone: parsed.data.phone, notes: parsed.data.notes });
        toast.success('Encaixe registrado');
      } else {
        const parsed = blockSchema.safeParse({ professionalId: proId, date, start, end, reason: notes || undefined });
        if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
        await createBlock({ ...common, end, reason: parsed.data.reason });
        toast.success('Horário bloqueado');
      }
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={draft !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={onSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{kind === 'walk_in' ? 'Novo encaixe' : 'Bloquear horário'}</DialogTitle>
          </DialogHeader>

          <Tabs value={kind} onValueChange={(v) => setKind(v as 'walk_in' | 'block')}>
            <TabsList className="w-full">
              <TabsTrigger value="walk_in">Encaixe</TabsTrigger>
              <TabsTrigger value="block">Bloqueio</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Barbeiro" htmlFor="pro" className="col-span-2">
              <NativeSelect id="pro" value={proId} onChange={(e) => setProId(e.target.value)}>
                {professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <TextField label="Data" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <TextField label="Início" name="start" type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} />
            {kind === 'block' && (
              <TextField label="Fim" name="end" type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} />
            )}
          </div>

          {kind === 'walk_in' ? (
            <>
              <FormField label="Serviços">
                <div className="grid gap-2 sm:grid-cols-2">
                  {offered.map((s) => {
                    const on = serviceIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setServiceIds((ids) => (on ? ids.filter((x) => x !== s.id) : [...ids, s.id]))}
                        className={cn(
                          'flex items-center gap-2 rounded-lg border p-2 text-left text-sm transition-colors',
                          on ? 'border-primary bg-accent' : 'hover:border-primary/40',
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-4 items-center justify-center rounded border',
                            on && 'border-primary bg-primary text-primary-foreground',
                          )}
                        >
                          {on && <Check className="size-3" />}
                        </span>
                        <span className="flex-1 truncate">{s.name}</span>
                        <span className="text-xs text-muted-foreground">{s.durationMin} min</span>
                      </button>
                    );
                  })}
                </div>
              </FormField>
              {chosen.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {fromMinutes(toMinutes(start))}–{fromMinutes(toMinutes(start) + duration)} ·{' '}
                  {formatBRL(chosen.reduce((s, x) => s + x.priceCents, 0))}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Nome do cliente" name="name" value={name} onChange={(e) => setName(e.target.value)} />
                <TextField
                  label="Telefone (opcional)"
                  name="phone"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(maskPhoneBR(e.target.value))}
                />
              </div>
              <TextField label="Observação (opcional)" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </>
          ) : (
            <TextField
              label="Motivo (opcional)"
              name="reason"
              placeholder="Almoço, saída antecipada, curso..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy || (kind === 'walk_in' && chosen.length === 0)}>
              {busy && <Spinner />} {kind === 'walk_in' ? 'Registrar encaixe' : 'Bloquear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
