import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * Gráficos leves em HTML/SVG (sem biblioteca), seguindo o guia de dataviz:
 * série única na cor primária do tema (contraste >= 3:1 validado nos 4 temas),
 * barras finas com topo arredondado de 4px apoiadas na linha de base,
 * espaço de 2px entre barras, grade discreta, tooltip ao passar o mouse
 * e tabela equivalente para acessibilidade.
 */

interface BarDatum {
  key: string;
  label: string; // rótulo do eixo (curto)
  value: number;
  tooltip: ReactNode;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Colunas verticais (ex.: faturamento por dia). */
export function ColumnChart({
  data,
  formatValue,
  height = 200,
  title,
  minScale = 1,
}: {
  data: BarDatum[];
  formatValue: (v: number) => string;
  height?: number;
  title: string;
  /** Topo mínimo do eixo (evita escala de centavos quando tudo é zero). */
  minScale?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), minScale));
  const ticks = [0, max / 2, max];
  const showEvery = data.length > 16 ? Math.ceil(data.length / 10) : 1;
  const active = data.find((d) => d.key === hover);

  return (
    <figure className="relative" aria-label={title}>
      <div className="flex gap-2">
        {/* Eixo Y */}
        <div className="relative w-14 shrink-0 text-right text-[11px] text-muted-foreground" style={{ height }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: height - (t / max) * height }}>
              {formatValue(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {/* Grade */}
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-border/60" style={{ top: height - (t / max) * height }} />
          ))}
          {/* Barras */}
          <div className="relative flex items-end gap-[2px]" style={{ height }} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => {
              const h = d.value > 0 ? Math.max((d.value / max) * height, 2) : 0;
              return (
                <div
                  key={d.key}
                  className="group relative flex h-full flex-1 items-end justify-center"
                  onMouseEnter={() => setHover(d.key)}
                  onFocus={() => setHover(d.key)}
                  tabIndex={0}
                  aria-label={`${d.label}: ${formatValue(d.value)}`}
                >
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: h }}
                    transition={{ type: 'spring', stiffness: 260, damping: 30, delay: Math.min(i, 30) * 0.012 }}
                    className={cn(
                      'w-full max-w-10 rounded-t-[4px] bg-primary transition-opacity',
                      hover && hover !== d.key && 'opacity-40',
                    )}
                  />
                </div>
              );
            })}
          </div>
          {/* Eixo X */}
          <div className="mt-1 flex gap-[2px] text-[11px] text-muted-foreground">
            {data.map((d, i) => (
              <span key={d.key} className="flex-1 truncate text-center">
                {i % showEvery === 0 ? d.label : ''}
              </span>
            ))}
          </div>
          {/* Tooltip */}
          {active && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
              style={{
                left: `${((data.indexOf(active) + 0.5) / data.length) * 100}%`,
                transform: 'translateX(-50%)',
              }}
            >
              {active.tooltip}
            </motion.div>
          )}
        </div>
      </div>
      {/* Tabela equivalente (leitores de tela) */}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th>{d.label}</th>
              <td>{formatValue(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Lista com barras horizontais (rankings): o rótulo e o valor ficam em texto, a barra mostra a proporção. */
export function BarList({
  items,
  formatValue,
  empty = 'Sem dados no período.',
}: {
  items: { key: string; label: string; value: number; detail?: string }[];
  formatValue: (v: number) => string;
  empty?: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="grid gap-2.5">
      {items.map((it, i) => (
        <li key={it.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            <span className="shrink-0 font-medium tabular-nums">{formatValue(it.value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${(it.value / max) * 100}%` }}
              transition={{ type: 'spring', stiffness: 200, damping: 28, delay: i * 0.04 }}
              className="h-full rounded-full bg-primary"
            />
          </div>
          {it.detail && <p className="text-xs text-muted-foreground">{it.detail}</p>}
        </li>
      ))}
    </ul>
  );
}
