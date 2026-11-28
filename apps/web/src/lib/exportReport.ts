import { formatBRL, fromMinutes, PAYMENT_LABELS, STATUS_LABELS, type PaymentMethod, type Report } from '@barber/shared';

/**
 * Exportação de relatórios. As bibliotecas de Excel e PDF são carregadas só quando
 * alguém exporta (import dinâmico), para não pesar no painel.
 */

export interface ExportMeta {
  shopName: string;
  periodLabel: string; // "01/11/2026 a 30/11/2026"
  filtersLabel: string; // "Barbeiro: Zé · Serviço: todos"
  fileBase: string; // "relatorio-2026-11-01-a-2026-11-30"
}

const br = (d: string) => d.split('-').reverse().join('/');
const money = (c: number) => c / 100;

function tables(r: Report) {
  const summary = [
    ['Faturamento', formatBRL(r.revenueCents)],
    ['Atendimentos concluídos', String(r.count)],
    ['Ticket médio', r.count ? formatBRL(Math.round(r.revenueCents / r.count)) : '—'],
    ['Descontos concedidos', formatBRL(r.discountCents)],
    ['Comissões', formatBRL(r.commissionCents)],
    ['Faltas', String(r.noShows)],
    ['Cancelados', String(r.canceled)],
  ];
  const professionals = Object.values(r.byProfessional)
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .map((p) => [p.name, p.count, p.revenueCents, p.commissionCents, p.noShows] as const);
  const services = Object.values(r.byService)
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .map((s) => [s.name, s.count, s.revenueCents] as const);
  const payments = (Object.entries(r.byPayment) as [PaymentMethod, { count: number; revenueCents: number }][])
    .sort((a, b) => b[1].revenueCents - a[1].revenueCents)
    .map(([m, v]) => [PAYMENT_LABELS[m], v.count, v.revenueCents] as const);
  const days = Object.entries(r.byDay)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => [br(d), v.count, v.revenueCents] as const);
  return { summary, professionals, services, payments, days };
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV dos atendimentos (separador ";" e vírgula decimal: abre direto no Excel em português). */
export function exportCsv(r: Report, meta: ExportMeta) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = (c: number) => (c / 100).toFixed(2).replace('.', ',');
  const header = ['Data', 'Hora', 'Cliente', 'Barbeiro', 'Serviços', 'Situação', 'Pagamento', 'Tabela', 'Desconto', 'Valor', 'Comissão'];
  const lines = r.rows.map((x) =>
    [
      br(x.date),
      fromMinutes(x.startMin),
      x.client,
      x.professional,
      x.services,
      STATUS_LABELS[x.status],
      x.paymentMethod ? PAYMENT_LABELS[x.paymentMethod] : '',
      num(x.listCents),
      num(x.discountCents),
      num(x.revenueCents),
      num(x.commissionCents),
    ]
      .map(esc)
      .join(';'),
  );
  // BOM para o Excel reconhecer UTF-8 (acentos)
  download(new Blob(['﻿' + [header.join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${meta.fileBase}.csv`);
}

/** Excel com uma aba por visão (resumo, barbeiros, serviços, pagamentos, dias, atendimentos). */
export async function exportXlsx(r: Report, meta: ExportMeta) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const t = tables(r);
  const BRL = '"R$" #,##0.00';
  const head = (...cols: string[]) => cols.map((value) => ({ value, fontWeight: 'bold' as const }));
  const cur = (c: number) => ({ value: money(c), type: Number, format: BRL });

  await writeExcelFile([
    {
      sheet: 'Resumo',
      data: [
        [{ value: meta.shopName, fontWeight: 'bold' as const }],
        [{ value: `Período: ${meta.periodLabel}` }],
        [{ value: meta.filtersLabel }],
        [],
        ...t.summary.map(([k, v]) => [{ value: k }, { value: v }]),
      ],
      columns: [{ width: 28 }, { width: 18 }],
    },
    {
      sheet: 'Barbeiros',
      data: [
        head('Barbeiro', 'Atendimentos', 'Faturamento', 'Comissão', 'Faltas'),
        ...t.professionals.map(([n, c, rev, com, ns]) => [{ value: n }, { value: c }, cur(rev), cur(com), { value: ns }]),
      ],
      columns: [{ width: 24 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 10 }],
    },
    {
      sheet: 'Serviços',
      data: [head('Serviço', 'Quantidade', 'Faturamento'), ...t.services.map(([n, c, rev]) => [{ value: n }, { value: c }, cur(rev)])],
      columns: [{ width: 28 }, { width: 14 }, { width: 16 }],
    },
    {
      sheet: 'Pagamentos',
      data: [head('Forma', 'Atendimentos', 'Valor'), ...t.payments.map(([n, c, rev]) => [{ value: n }, { value: c }, cur(rev)])],
      columns: [{ width: 16 }, { width: 14 }, { width: 16 }],
    },
    {
      sheet: 'Por dia',
      data: [head('Dia', 'Atendimentos', 'Faturamento'), ...t.days.map(([d, c, rev]) => [{ value: d }, { value: c }, cur(rev)])],
      columns: [{ width: 12 }, { width: 14 }, { width: 16 }],
    },
    {
      sheet: 'Atendimentos',
      data: [
        head('Data', 'Hora', 'Cliente', 'Barbeiro', 'Serviços', 'Situação', 'Pagamento', 'Tabela', 'Desconto', 'Valor', 'Comissão'),
        ...r.rows.map((x) => [
          { value: br(x.date) },
          { value: fromMinutes(x.startMin) },
          { value: x.client },
          { value: x.professional },
          { value: x.services },
          { value: STATUS_LABELS[x.status] },
          { value: x.paymentMethod ? PAYMENT_LABELS[x.paymentMethod] : '' },
          cur(x.listCents),
          cur(x.discountCents),
          cur(x.revenueCents),
          cur(x.commissionCents),
        ]),
      ],
      columns: [{ width: 11 }, { width: 7 }, { width: 22 }, { width: 16 }, { width: 26 }, { width: 13 }, { width: 11 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }],
    },
  ]).toFile(`${meta.fileBase}.xlsx`);
}

/** PDF para imprimir ou mandar ao contador. */
export async function exportPdf(r: Report, meta: ExportMeta) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const t = tables(r);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const accent: [number, number, number] = [60, 54, 48];
  const startY = () => ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90) + 24;
  const section = (title: string, head: string[], body: (string | number)[][]) => {
    doc.setFontSize(11);
    doc.text(title, 40, startY());
    autoTable(doc, {
      startY: startY() + 6,
      head: [head],
      body,
      theme: 'striped',
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fillColor: accent },
      margin: { left: 40, right: 40 },
    });
  };

  doc.setFontSize(16);
  doc.text(meta.shopName, 40, 48);
  doc.setFontSize(10);
  doc.text(`Relatório de ${meta.periodLabel}`, 40, 66);
  doc.text(meta.filtersLabel, 40, 80);

  autoTable(doc, { startY: 92, body: t.summary, theme: 'plain', styles: { fontSize: 10 }, margin: { left: 40 }, tableWidth: 280 });
  section('Por barbeiro', ['Barbeiro', 'Atend.', 'Faturamento', 'Comissão', 'Faltas'],
    t.professionals.map(([n, c, rev, com, ns]) => [n, c, formatBRL(rev), formatBRL(com), ns]));
  section('Por serviço', ['Serviço', 'Qtd.', 'Faturamento'], t.services.map(([n, c, rev]) => [n, c, formatBRL(rev)]));
  section('Por forma de pagamento', ['Forma', 'Atend.', 'Valor'], t.payments.map(([n, c, rev]) => [n, c, formatBRL(rev)]));
  section(
    'Atendimentos',
    ['Data', 'Hora', 'Cliente', 'Barbeiro', 'Serviços', 'Situação', 'Valor'],
    r.rows.map((x) => [br(x.date), fromMinutes(x.startMin), x.client, x.professional, x.services, STATUS_LABELS[x.status], formatBRL(x.revenueCents)]),
  );

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')} · página ${i} de ${pages}`, 40, doc.internal.pageSize.getHeight() - 20);
  }
  doc.save(`${meta.fileBase}.pdf`);
}
