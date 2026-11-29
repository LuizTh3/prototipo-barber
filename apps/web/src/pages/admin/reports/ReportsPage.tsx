import {
  buildReport,
  formatBRL,
  fromMinutes,
  nowInTz,
  PAYMENT_LABELS,
  STATUS_LABELS,
  type AppointmentStatus,
  type PaymentMethod,
  tenantTimezone,
  type Report,
} from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText, FileType, Play, ReceiptText } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { BarList, ColumnChart } from '@/components/charts';
import { EmptyState, FormField, NativeSelect, PageHeader, Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fetchAppointments } from '@/data/agenda';
import { daysIn, PERIOD_LABELS, periodRange, type PeriodKey, type Range } from '@/data/stats';
import { professionals, services, useTenant } from '@/data/tenantData';
import { cn } from '@/lib/utils';

const br = (d: string) => d.split('-').reverse().join('/');
const STATUS_OPTIONS: AppointmentStatus[] = ['completed', 'no_show', 'canceled', 'scheduled', 'confirmed'];
const MAX_DAYS = 366;

interface Applied {
  range: Range;
  professionalId: string;
  serviceId: string;
  paymentMethod: string;
  statuses: AppointmentStatus[];
}

export default function ReportsPage() {
  const { data: tenant } = useTenant();
  const pros = professionals.useList();
  const svc = services.useList();
  const today = nowInTz(tenantTimezone(tenant)).date;

  // Rascunho dos filtros (só vale ao clicar em "Gerar": cada geração lê os atendimentos do período)
  const [preset, setPreset] = useState<PeriodKey | 'custom'>('month');
  const [custom, setCustom] = useState<Range>(() => periodRange('month', today));
  const [professionalId, setProfessionalId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [statuses, setStatuses] = useState<AppointmentStatus[]>(['completed', 'no_show', 'canceled']);
  const [applied, setApplied] = useState<Applied | null>(null);

  const draftRange = preset === 'custom' ? custom : periodRange(preset, today);
  const rangeInvalid = draftRange.start > draftRange.end || daysIn(draftRange).length > MAX_DAYS;

  const appts = useQuery({
    queryKey: ['report-appointments', tenant?.id, applied?.range.start, applied?.range.end],
    enabled: Boolean(tenant && applied),
    staleTime: 60_000,
    queryFn: () => fetchAppointments(tenant!.id, applied!.range.start, applied!.range.end),
  });

  const report: Report | null = useMemo(() => {
    if (!appts.data || !applied) return null;
    return buildReport(
      appts.data,
      {
        professionalId: applied.professionalId || undefined,
        serviceId: applied.serviceId || undefined,
        paymentMethod: (applied.paymentMethod || undefined) as PaymentMethod | undefined,
        statuses: applied.statuses,
      },
      (id) => pros.data?.find((p) => p.id === id)?.commissionPct ?? 0,
    );
  }, [appts.data, applied, pros.data]);

  const meta = applied && {
    shopName: tenant?.name ?? 'Barbearia',
    periodLabel: `${br(applied.range.start)} a ${br(applied.range.end)}`,
    filtersLabel: [
      `Barbeiro: ${pros.data?.find((p) => p.id === applied.professionalId)?.name ?? 'todos'}`,
      `Serviço: ${svc.data?.find((s) => s.id === applied.serviceId)?.name ?? 'todos'}`,
      `Pagamento: ${applied.paymentMethod ? PAYMENT_LABELS[applied.paymentMethod as PaymentMethod] : 'todos'}`,
    ].join(' · '),
    fileBase: `relatorio-${applied.range.start}-a-${applied.range.end}`,
  };

  async function doExport(kind: 'csv' | 'xlsx' | 'pdf') {
    if (!report || !meta) return;
    try {
      const m = await import('@/lib/exportReport');
      if (kind === 'csv') m.exportCsv(report, meta);
      if (kind === 'xlsx') await m.exportXlsx(report, meta);
      if (kind === 'pdf') await m.exportPdf(report, meta);
    } catch (e) {
      toast.error(`Não foi possível exportar: ${(e as Error).message}`);
    }
  }

  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Financeiro e de serviços por período, com exportação."
        action={
          report && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" />}>
                <Download /> Exportar
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void doExport('xlsx')}>
                  <FileSpreadsheet /> Excel (.xlsx)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void doExport('pdf')}>
                  <FileType /> PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void doExport('csv')}>
                  <FileText /> CSV (atendimentos)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

      {/* Filtros, numa linha só acima dos resultados */}
      <Card className="mb-6">
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label="Período" htmlFor="preset">
              <NativeSelect id="preset" value={preset} onChange={(e) => setPreset(e.target.value as PeriodKey | 'custom')}>
                {(['month', 'lastMonth', '7d', '30d', 'today'] as PeriodKey[]).map((k) => (
                  <option key={k} value={k}>
                    {PERIOD_LABELS[k]}
                  </option>
                ))}
                <option value="custom">Personalizado</option>
              </NativeSelect>
            </FormField>
            {preset === 'custom' ? (
              <div className="grid grid-cols-2 gap-2 sm:col-span-1 lg:col-span-1">
                <FormField label="De" htmlFor="from">
                  <Input id="from" type="date" value={custom.start} onChange={(e) => setCustom((c) => ({ ...c, start: e.target.value }))} />
                </FormField>
                <FormField label="Até" htmlFor="to">
                  <Input id="to" type="date" value={custom.end} max={today} onChange={(e) => setCustom((c) => ({ ...c, end: e.target.value }))} />
                </FormField>
              </div>
            ) : (
              <FormField label="Datas">
                <p className="flex h-8 items-center text-sm text-muted-foreground">
                  {br(draftRange.start)} a {br(draftRange.end)}
                </p>
              </FormField>
            )}
            <FormField label="Barbeiro" htmlFor="pro">
              <NativeSelect id="pro" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)}>
                <option value="">Todos</option>
                {pros.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Serviço" htmlFor="svc">
              <NativeSelect id="svc" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                <option value="">Todos</option>
                {svc.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Forma de pagamento" htmlFor="pay">
              <NativeSelect id="pay" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="">Todas</option>
                {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_LABELS[m]}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm font-medium">Incluir:</span>
            {STATUS_OPTIONS.map((st) => (
              <label key={st} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={statuses.includes(st)}
                  onCheckedChange={(v) => setStatuses((s) => (v ? [...s, st] : s.filter((x) => x !== st)))}
                />
                {STATUS_LABELS[st]}
              </label>
            ))}
            <Button
              className="ml-auto"
              disabled={rangeInvalid || statuses.length === 0 || appts.isFetching}
              onClick={() => setApplied({ range: draftRange, professionalId, serviceId, paymentMethod, statuses })}
            >
              {appts.isFetching ? <Spinner /> : <Play />} Gerar relatório
            </Button>
          </div>
          {rangeInvalid && <p className="text-xs text-destructive">Período inválido (máximo de {MAX_DAYS} dias).</p>}
        </CardContent>
      </Card>

      {!applied ? (
        <EmptyState icon={<ReceiptText />} title="Escolha os filtros e clique em “Gerar relatório”" description="Os valores consideram só atendimentos concluídos; faltas e cancelamentos aparecem nas contagens." />
      ) : appts.isLoading || !report ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : appts.error ? (
        <p className="text-sm text-destructive">{(appts.error as Error).message}</p>
      ) : (
        <ReportView report={report} range={applied.range} filteredByService={Boolean(applied.serviceId)} />
      )}
    </>
  );
}

function Stat({ label, value, i }: { label: string; value: string; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
      <Card size="sm">
        <CardContent>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-heading text-xl font-semibold">{value}</p>
        </CardContent>
      </Card>
    </motion.div>
  );
}

function DataTable({ head, rows, align }: { head: string[]; rows: (string | number)[][]; align?: ('left' | 'right')[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Sem dados.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={cn('px-2 py-2 font-medium', align?.[i] === 'right' && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border/50 last:border-0 hover:bg-muted/50">
              {r.map((c, j) => (
                <td key={j} className={cn('px-2 py-2', align?.[j] === 'right' && 'text-right tabular-nums')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportView({ report: r, range, filteredByService }: { report: Report; range: Range; filteredByService: boolean }) {
  const ticket = r.count ? Math.round(r.revenueCents / r.count) : 0;
  const days = daysIn(range);
  const right = (n: number) => Array(n).fill('right') as 'right'[];

  return (
    // minmax(0,1fr): impede que conteúdo largo (abas, tabelas) alargue a página no celular
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat i={0} label="Faturamento" value={formatBRL(r.revenueCents)} />
        <Stat i={1} label="Concluídos" value={String(r.count)} />
        <Stat i={2} label="Ticket médio" value={ticket ? formatBRL(ticket) : '—'} />
        <Stat i={3} label="Descontos" value={formatBRL(r.discountCents)} />
        <Stat i={4} label="Comissões" value={formatBRL(r.commissionCents)} />
        <Stat i={5} label="Faltas / cancelados" value={`${r.noShows} / ${r.canceled}`} />
      </div>
      {filteredByService && (
        <p className="text-xs text-muted-foreground">Com filtro de serviço, os valores são a parte daquele serviço em cada atendimento.</p>
      )}

      <Tabs defaultValue="financeiro" className="min-w-0">
        {/* No celular as abas rolam na horizontal em vez de estourar a largura */}
        <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none]">
          <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          <TabsTrigger value="barbeiros">Barbeiros e comissões</TabsTrigger>
          <TabsTrigger value="servicos">Serviços</TabsTrigger>
          <TabsTrigger value="atendimentos">Atendimentos ({r.rows.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="financeiro" className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 lg:grid-cols-3">
          {days.length > 1 && (
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Faturamento por dia</CardTitle>
              </CardHeader>
              <CardContent>
                <ColumnChart
                  minScale={10_000}
                  title="Faturamento por dia"
                  formatValue={(c) => (c >= 100_000 ? `R$ ${(c / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : formatBRL(c))}
                  data={days.map((d) => ({
                    key: d,
                    label: days.length > 62 ? d.slice(5, 7) + '/' + d.slice(8) : d.slice(8),
                    value: r.byDay[d]?.revenueCents ?? 0,
                    tooltip: (
                      <>
                        <p className="font-medium">{br(d)}</p>
                        <p className="text-muted-foreground">
                          {formatBRL(r.byDay[d]?.revenueCents ?? 0)} · {r.byDay[d]?.count ?? 0} atend.
                        </p>
                      </>
                    ),
                  }))}
                />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Por forma de pagamento</CardTitle>
            </CardHeader>
            <CardContent>
              <BarList
                formatValue={formatBRL}
                items={(Object.entries(r.byPayment) as [PaymentMethod, { count: number; revenueCents: number }][])
                  .map(([m, v]) => ({ key: m, label: PAYMENT_LABELS[m], value: v.revenueCents, detail: `${v.count}×` }))
                  .sort((a, b) => b.value - a.value)}
              />
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Dia a dia</CardTitle>
            </CardHeader>
            <CardContent className="max-h-80 overflow-y-auto">
              <DataTable
                head={['Dia', 'Atendimentos', 'Faturamento']}
                align={['left', ...right(2)]}
                rows={Object.entries(r.byDay)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([d, v]) => [br(d), v.count, formatBRL(v.revenueCents)])}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="barbeiros" className="pt-3">
          <Card>
            <CardHeader>
              <CardTitle>Barbeiros e comissões</CardTitle>
              <CardDescription>Comissão pelo % gravado em cada conclusão (sobre o valor pago).</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                head={['Barbeiro', 'Atendimentos', 'Faturamento', '% do total', 'Comissão', 'Faltas']}
                align={['left', ...right(5)]}
                rows={Object.values(r.byProfessional)
                  .sort((a, b) => b.revenueCents - a.revenueCents)
                  .map((p) => [
                    p.name,
                    p.count,
                    formatBRL(p.revenueCents),
                    r.revenueCents ? `${Math.round((p.revenueCents / r.revenueCents) * 100)}%` : '—',
                    formatBRL(p.commissionCents),
                    p.noShows,
                  ])}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="servicos" className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Mais vendidos</CardTitle>
            </CardHeader>
            <CardContent>
              <BarList
                formatValue={(v) => `${v}×`}
                items={Object.entries(r.byService)
                  .map(([id, s]) => ({ key: id, label: s.name, value: s.count, detail: formatBRL(s.revenueCents) }))
                  .sort((a, b) => b.value - a.value)}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Tabela</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                head={['Serviço', 'Qtd.', 'Faturamento', 'Média']}
                align={['left', ...right(3)]}
                rows={Object.values(r.byService)
                  .sort((a, b) => b.revenueCents - a.revenueCents)
                  .map((s) => [s.name, s.count, formatBRL(s.revenueCents), formatBRL(Math.round(s.revenueCents / s.count))])}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="atendimentos" className="pt-3">
          <Card>
            <CardContent className="max-h-[60vh] overflow-y-auto">
              <DataTable
                head={['Data', 'Hora', 'Cliente', 'Barbeiro', 'Serviços', 'Situação', 'Pagamento', 'Valor', 'Comissão']}
                align={['left', 'left', 'left', 'left', 'left', 'left', 'left', 'right', 'right']}
                rows={r.rows.map((x) => [
                  br(x.date),
                  fromMinutes(x.startMin),
                  x.client,
                  x.professional,
                  x.services,
                  STATUS_LABELS[x.status],
                  x.paymentMethod ? PAYMENT_LABELS[x.paymentMethod] : '—',
                  x.status === 'completed' ? formatBRL(x.revenueCents) : '—',
                  x.status === 'completed' ? formatBRL(x.commissionCents) : '—',
                ])}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
