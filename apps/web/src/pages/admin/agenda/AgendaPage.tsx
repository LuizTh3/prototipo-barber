import { addDays, nowInTz, weekdayOf, WEEKDAYS } from '@barber/shared';
import { CalendarDays, ChevronLeft, ChevronRight, Lock, MessageCircle, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { NativeSelect, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAppointments, type AppointmentDoc } from '@/data/agenda';
import { professionals, services, timeOffs, useTenant } from '@/data/tenantData';
import { AppointmentSheet } from './AppointmentSheet';
import { ConfirmationsDialog } from './ConfirmationsDialog';
import { DayGrid } from './DayGrid';
import { NewEntryDialog, type NewEntryDraft } from './NewEntryDialog';
import { WeekList } from './WeekList';

const longDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: 'UTC' });

/** Segunda-feira da semana da data. */
function weekStart(date: string) {
  const idx = WEEKDAYS.indexOf(weekdayOf(date)); // 0 = domingo
  return addDays(date, idx === 0 ? -6 : 1 - idx);
}

export default function AgendaPage() {
  const { data: tenant } = useTenant();
  const tz = tenant?.timezone ?? 'America/Sao_Paulo';
  const today = nowInTz(tz).date;

  const [view, setView] = useState<'day' | 'week'>('day');
  const [params] = useSearchParams();
  // ?data=AAAA-MM-DD abre a agenda num dia específico (ex.: link "Resolver" do Início)
  const [date, setDate] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(params.get('data') ?? '') ? params.get('data')! : today));
  const [proFilter, setProFilter] = useState('');
  const [showCanceled, setShowCanceled] = useState(false);
  const [selected, setSelected] = useState<AppointmentDoc | null>(null);
  const [draft, setDraft] = useState<NewEntryDraft | null>(null);
  const [confirmationsOpen, setConfirmationsOpen] = useState(false);

  const range = view === 'day' ? { start: date, end: date } : { start: weekStart(date), end: addDays(weekStart(date), 6) };
  const appts = useAppointments(range.start, range.end);
  const pros = professionals.useList();
  const svc = services.useList();
  const offs = timeOffs.useList();

  const visiblePros = useMemo(
    () => (pros.data ?? []).filter((p) => (proFilter ? p.id === proFilter : p.active)),
    [pros.data, proFilter],
  );
  const visibleAppts = useMemo(
    () =>
      (appts.data ?? []).filter(
        (a) => (showCanceled || a.status !== 'canceled') && (!proFilter || a.professionalId === proFilter),
      ),
    [appts.data, showCanceled, proFilter],
  );

  const step = view === 'day' ? 1 : 7;
  // Mantém o painel lateral sincronizado com o tempo real
  const selectedLive = selected ? (appts.data?.find((a) => a.id === selected.id) ?? selected) : null;

  return (
    <>
      <PageHeader
        title="Agenda"
        description={view === 'day' ? longDate(date) : `Semana de ${longDate(range.start)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setConfirmationsOpen(true)}>
              <MessageCircle /> Confirmações
            </Button>
            <Button variant="outline" onClick={() => setDraft({ kind: 'block', date, professionalId: visiblePros[0]?.id })}>
              <Lock /> Bloquear
            </Button>
            <Button onClick={() => setDraft({ kind: 'walk_in', date, professionalId: visiblePros[0]?.id })}>
              <Plus /> Encaixe
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Anterior" onClick={() => setDate(addDays(date, -step))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" onClick={() => setDate(today)} disabled={date === today}>
            Hoje
          </Button>
          <Button variant="outline" size="icon" aria-label="Próximo" onClick={() => setDate(addDays(date, step))}>
            <ChevronRight />
          </Button>
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-40" />
        </div>
        <Tabs value={view} onValueChange={(v) => setView(v as 'day' | 'week')}>
          <TabsList>
            <TabsTrigger value="day">Dia</TabsTrigger>
            <TabsTrigger value="week">Semana</TabsTrigger>
          </TabsList>
        </Tabs>
        <NativeSelect value={proFilter} onChange={(e) => setProFilter(e.target.value)} className="w-44">
          <option value="">Todos os barbeiros</option>
          {(pros.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={showCanceled} onCheckedChange={setShowCanceled} /> Mostrar cancelados
        </label>
      </div>

      {appts.error ? (
        <p className="text-sm text-destructive">{appts.error.message}</p>
      ) : appts.isLoading || pros.isLoading ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : visiblePros.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <CalendarDays className="size-8 text-primary" />
          Cadastre barbeiros (com horários) para usar a agenda.
        </div>
      ) : view === 'day' ? (
        <DayGrid
          date={date}
          professionals={visiblePros}
          appointments={visibleAppts}
          timeOffs={offs.data ?? []}
          onSelect={setSelected}
          onEmptySlot={(professionalId, start) => setDraft({ kind: 'walk_in', date, professionalId, start })}
        />
      ) : (
        <WeekList
          start={range.start}
          today={today}
          appointments={visibleAppts}
          onSelect={setSelected}
          onOpenDay={(d) => {
            setDate(d);
            setView('day');
          }}
        />
      )}

      <AppointmentSheet
        appointment={selectedLive}
        tenantId={tenant?.id ?? ''}
        tenant={tenant}
        commissionPct={pros.data?.find((p) => p.id === selectedLive?.professionalId)?.commissionPct ?? 0}
        onClose={() => setSelected(null)}
      />

      {tenant && (
        <ConfirmationsDialog open={confirmationsOpen} onClose={() => setConfirmationsOpen(false)} tenant={tenant} today={today} />
      )}

      {tenant && (
        <NewEntryDialog
          draft={draft}
          onClose={() => setDraft(null)}
          tenant={tenant}
          professionals={(pros.data ?? []).filter((p) => p.active)}
          services={(svc.data ?? []).filter((s) => s.active)}
        />
      )}
    </>
  );
}
