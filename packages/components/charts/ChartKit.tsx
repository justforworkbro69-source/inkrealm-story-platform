/**
 * INKREALM chart kit — one visual language for Admin, Studio and Reader
 * analytics. Every chart renders through recharts (already a workspace
 * dependency) and carries:
 *   - a title, subtitle, unit and time-range label,
 *   - hover tooltips with formatted values,
 *   - a screen-reader-friendly data table alternative in a <details> block.
 *
 * Colours default to the INKREALM readable palette; pass `colors` to override.
 * Text uses `currentColor` so each dashboard's theme stays in control.
 */
import type { ReactNode } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

export const INKREALM_CHART_PALETTE = ['#8b5cf6', '#38bdf8', '#34d399', '#f59e0b', '#fb7185', '#a3e635', '#f472b6', '#22d3ee'];

const TOOLTIP_STYLE = {
  background: '#161327',
  border: '1px solid #4c3f7a',
  borderRadius: 10,
  color: '#f4f0ff',
  fontSize: 12,
} as const;

export type ChartSeries = { key: string; label: string; color?: string; unit?: string };

const formatValue = (value: unknown, unit?: string) => {
  const numeric = Number(value ?? 0);
  const label = Number.isFinite(numeric) ? numeric.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value ?? '');
  return unit ? `${label} ${unit}` : label;
};

/** Locale-stable number formatting shared by charts and tiles. */
export function formatChartNumber(value: number, maximumFractionDigits = 0) {
  return Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits }) : '0';
}

/** Accessible tabular alternative for a chart. */
export function ChartDataTable({ columns, rows, caption }: { columns: { key: string; label: string; unit?: string }[]; rows: Record<string, unknown>[]; caption: string }) {
  return (
    <details className="mt-3 rounded-lg border border-current/15 p-2 text-xs">
      <summary className="cursor-pointer select-none font-bold opacity-80">View data table ({rows.length} rows)</summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map(column => (
                <th key={column.key} scope="col" className="sticky top-0 bg-transparent px-2 py-1 font-bold opacity-80">
                  {column.label}{column.unit ? ` (${column.unit})` : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-current/10">
                {columns.map(column => (
                  <td key={column.key} className="px-2 py-1 tabular-nums">{String(row[column.key] ?? '—')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Frame around every chart: title, legend dots, unit, range label and data alternative. */
export function ChartCard({
  title,
  subtitle,
  unit,
  rangeLabel,
  children,
  table,
  note,
  accent,
}: {
  title: string;
  subtitle?: string;
  unit?: string;
  rangeLabel?: string;
  children: ReactNode;
  table?: { columns: { key: string; label: string; unit?: string }[]; rows: Record<string, unknown>[] };
  note?: string;
  accent?: string;
}) {
  return (
    <section className="rounded-2xl border border-current/15 bg-current/[.03] p-4" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-black">
            {accent && <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: accent }} />}
            {title}
          </h3>
          {subtitle && <p className="mt-1 text-[13px] opacity-70">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider">
          {unit && <span className="rounded-full border border-current/20 px-2 py-0.5 opacity-75">{unit}</span>}
          {rangeLabel && <span className="rounded-full border border-current/20 px-2 py-0.5 opacity-75">{rangeLabel}</span>}
        </div>
      </div>
      {children}
      {note && <p className="mt-2 text-[13px] leading-4 opacity-65">{note}</p>}
      {table && table.rows.length > 0 && <ChartDataTable columns={table.columns} rows={table.rows} caption={`${title} data table`} />}
    </section>
  );
}

/** Consistent loading state for any chart surface. */
export function ChartLoadingState({ label = 'Loading chart data…', height = 220 }: { label?: string; height?: number }) {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: height }} className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-current/20 p-4 text-xs opacity-70">
      <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-current/25 border-t-current" />
      {label}
    </div>
  );
}

/** Consistent empty state shown when a chart's filters return no rows. */
export function ChartEmptyState({ title, detail, height = 180 }: { title: string; detail?: string; height?: number }) {
  return (
    <div role="status" style={{ minHeight: height }} className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-current/20 p-4 text-center text-xs opacity-75">
      <strong className="text-sm">{title}</strong>
      {detail && <p className="max-w-sm leading-4 opacity-80">{detail}</p>}
    </div>
  );
}

/** Consistent error state for a failed chart query. */
export function ChartErrorState({ message, onRetry, height = 180 }: { message: string; onRetry?: () => void; height?: number }) {
  return (
    <div role="alert" style={{ minHeight: height }} className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/5 p-4 text-center text-xs text-rose-300">
      <strong className="text-sm">This chart could not be loaded</strong>
      <p className="max-w-sm leading-4 opacity-90">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="rounded-lg border border-current/30 px-2.5 py-1 font-bold">Try again</button>}
    </div>
  );
}

/** Small legend rendered above chart bodies. */
export function ChartLegend({ series }: { series: ChartSeries[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]" aria-label="Chart legend">
      {series.map((item, index) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: item.color ?? INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length] }} />
          {item.label}{item.unit ? ` (${item.unit})` : ''}
        </li>
      ))}
    </ul>
  );
}

export function LineTrendChart({
  data,
  xKey,
  series,
  title,
  subtitle,
  unit = 'count',
  rangeLabel,
  height = 280,
  note,
  tickFormat,
}: {
  data: Record<string, unknown>[];
  xKey: string;
  series: ChartSeries[];
  title: string;
  subtitle?: string;
  unit?: string;
  rangeLabel?: string;
  height?: number;
  note?: string;
  tickFormat?: (value: string) => string;
}) {
  const resolved = series.map((item, index) => ({ ...item, color: item.color ?? INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length] }));
  const tableRows = data.map(row => {
    const record: Record<string, unknown> = { [xKey]: String(row[xKey] ?? '') };
    for (const item of resolved) record[item.key] = row[item.key];
    return record;
  });
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      unit={unit}
      rangeLabel={rangeLabel}
      note={note}
      table={{ columns: [{ key: xKey, label: xKey }, ...resolved.map(item => ({ key: item.key, label: item.label, unit: item.unit ?? unit }))], rows: tableRows }}
    >
      <ChartLegend series={resolved} />
      {!data.length && <ChartEmptyState title="No data for this range yet" detail={`Nothing has been recorded for ${resolved.map(item => item.label).join(', ')} in this period.`} height={height} />}
      {data.length > 0 && <div style={{ height }} className="w-full" role="img" aria-label={`${title}. ${resolved.map(item => item.label).join(', ')}, ${unit}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 5" stroke="currentColor" strokeOpacity={0.15} />
            <XAxis dataKey={xKey} tickFormatter={value => (tickFormat ? tickFormat(String(value)) : String(value).slice(5))} stroke="currentColor" strokeOpacity={0.5} fontSize={10} tickLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} stroke="currentColor" strokeOpacity={0.5} fontSize={10} tickLine={false} width={44} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [formatValue(value, unit), String(name)]} labelFormatter={value => String(value)} />
            {resolved.map(item => (
              <Line key={item.key} type="monotone" dataKey={item.key} name={item.label} stroke={item.color} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>}
    </ChartCard>
  );
}

export function BarCompareChart({
  data,
  xKey,
  series,
  title,
  subtitle,
  unit = 'count',
  rangeLabel,
  height = 280,
  horizontal = false,
  note,
  tickFormat,
}: {
  data: Record<string, unknown>[];
  xKey: string;
  series: ChartSeries[];
  title: string;
  subtitle?: string;
  unit?: string;
  rangeLabel?: string;
  height?: number;
  horizontal?: boolean;
  note?: string;
  tickFormat?: (value: string) => string;
}) {
  const resolved = series.map((item, index) => ({ ...item, color: item.color ?? INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length] }));
  const tableRows = data.map(row => {
    const record: Record<string, unknown> = { [xKey]: String(row[xKey] ?? '') };
    for (const item of resolved) record[item.key] = row[item.key];
    return record;
  });
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      unit={unit}
      rangeLabel={rangeLabel}
      note={note}
      table={{ columns: [{ key: xKey, label: xKey }, ...resolved.map(item => ({ key: item.key, label: item.label, unit: item.unit ?? unit }))], rows: tableRows }}
    >
      <ChartLegend series={resolved} />
      {!data.length && <ChartEmptyState title="No data for this range yet" detail={`Nothing has been recorded for ${resolved.map(item => item.label).join(', ')} in this period.`} height={height} />}
      {data.length > 0 && <div style={{ height }} className="w-full" role="img" aria-label={`${title}. Bar chart of ${resolved.map(item => item.label).join(', ')}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 8, right: 14, left: horizontal ? 12 : -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 5" stroke="currentColor" strokeOpacity={0.15} />
            {horizontal ? (
              <>
                <XAxis type="number" allowDecimals={false} stroke="currentColor" strokeOpacity={0.5} fontSize={10} />
                <YAxis type="category" dataKey={xKey} width={120} stroke="currentColor" strokeOpacity={0.5} fontSize={10} tickLine={false} />
              </>
            ) : (
              <>
                <XAxis dataKey={xKey} tickFormatter={value => (tickFormat ? tickFormat(String(value)) : String(value))} stroke="currentColor" strokeOpacity={0.5} fontSize={10} tickLine={false} />
                <YAxis allowDecimals={false} stroke="currentColor" strokeOpacity={0.5} fontSize={10} tickLine={false} width={44} />
              </>
            )}
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [formatValue(value, unit), String(name)]} />
            {resolved.map(item => (
              <Bar key={item.key} dataKey={item.key} name={item.label} fill={item.color} radius={horizontal ? [0, 5, 5, 0] : [5, 5, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>}
    </ChartCard>
  );
}

export function DonutChart({
  data,
  nameKey,
  valueKey,
  title,
  subtitle,
  unit = 'count',
  rangeLabel,
  height = 260,
  centerLabel,
  note,
}: {
  data: { name: string; value: number }[];
  nameKey?: string;
  valueKey?: string;
  title: string;
  subtitle?: string;
  unit?: string;
  rangeLabel?: string;
  height?: number;
  centerLabel?: string;
  note?: string;
}) {
  const total = data.reduce((sum, item) => sum + Number(item.value ?? 0), 0);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      unit={unit}
      rangeLabel={rangeLabel}
      note={note}
      table={{ columns: [{ key: nameKey ?? 'name', label: 'Category' }, { key: valueKey ?? 'value', label: 'Value', unit }], rows: data.map(item => ({ [nameKey ?? 'name']: item.name, [valueKey ?? 'value']: item.value })) }}
    >
      <div className="grid items-center gap-4 sm:grid-cols-[220px_1fr]">
        <div className="relative mx-auto w-full max-w-[220px]" style={{ height }} role="img" aria-label={`${title}. Donut chart of ${data.map(item => item.name).join(', ')}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
                {data.map((entry, index) => (
                  <Cell key={entry.name} fill={INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [`${formatValue(value, unit)}${total ? ` (${((Number(value) / total) * 100).toFixed(1)}%)` : ''}`, String(name)]} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <strong className="text-2xl font-black tabular-nums">{total.toLocaleString()}</strong>
            <span className="max-w-[110px] text-[12px] font-bold uppercase tracking-wider opacity-65">{centerLabel ?? unit}</span>
          </div>
        </div>
        <ul className="space-y-2 text-xs">
          {data.map((item, index) => (
            <li key={item.name} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: INKREALM_CHART_PALETTE[index % INKREALM_CHART_PALETTE.length] }} />
                <span className="truncate">{item.name}</span>
              </span>
              <span className="shrink-0 font-bold tabular-nums">
                {Number(item.value ?? 0).toLocaleString()}
                <span className="ml-1 text-[12px] font-normal opacity-60">{total ? `${((Number(item.value ?? 0) / total) * 100).toFixed(1)}%` : '0%'}</span>
              </span>
            </li>
          ))}
          {!data.length && <li className="text-[13px] opacity-65">No recorded data for this range yet.</li>}
        </ul>
      </div>
    </ChartCard>
  );
}

export function PieShareChart(props: Omit<Parameters<typeof DonutChart>[0], 'centerLabel'>) {
  return <DonutChart {...props} centerLabel={props.unit ?? 'total'} />;
}

/** Compact stat tile used above and beside charts. */
export function StatCard({ label, value, hint, tone = 'default', icon }: { label: string; value: string | number; hint?: string; tone?: 'default' | 'positive' | 'warning' | 'danger' | 'info'; icon?: ReactNode }) {
  const toneRing: Record<string, string> = {
    default: 'border-current/15',
    positive: 'border-emerald-400/40',
    warning: 'border-amber-400/40',
    danger: 'border-rose-400/40',
    info: 'border-sky-400/40',
  };
  const toneText: Record<string, string> = {
    default: '',
    positive: 'text-emerald-400',
    warning: 'text-amber-400',
    danger: 'text-rose-400',
    info: 'text-sky-400',
  };
  return (
    <article className={`rounded-2xl border ${toneRing[tone]} bg-current/[.03] p-4`}>
      <p className="flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wider opacity-65">{icon}{label}</p>
      <p className={`mt-1.5 text-2xl font-black tabular-nums ${toneText[tone]}`}>{typeof value === 'number' ? value.toLocaleString() : value}</p>
      {hint && <p className="mt-1 text-[13px] leading-4 opacity-60">{hint}</p>}
    </article>
  );
}

/** Horizontal progress bar with a label and an accessible meter role. */
export function ProgressMeter({ label, value, max, valueLabel, tone = '#8b5cf6' }: { label: string; value: number; max: number; valueLabel?: string; tone?: string }) {
  const safeMax = Math.max(1, max);
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  return (
    <div className="text-xs">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="truncate font-semibold">{label}</span>
        <span className="shrink-0 tabular-nums opacity-75">{valueLabel ?? `${value.toLocaleString()} / ${max.toLocaleString()}`}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-current/10" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={value} aria-valuetext={valueLabel ?? `${value} of ${max}`}>
        <span className="block h-full rounded-full transition-[width]" style={{ width: `${percent}%`, background: tone }} />
      </div>
    </div>
  );
}

/**
 * Calendar heatmap (GitHub-style) over a list of `{ day: 'YYYY-MM-DD', value }`.
 * Weeks are columns, weekdays are rows; each cell has a title tooltip and the
 * full data is exposed through an accessible table alternative.
 */
export function HeatmapCalendar({ days, title, subtitle, unit = 'sessions', rangeLabel, note, maxValue }: { days: { day: string; value: number }[]; title: string; subtitle?: string; unit?: string; rangeLabel?: string; note?: string; maxValue?: number }) {
  const values = days.map(item => item.value);
  const max = Math.max(1, maxValue ?? Math.max(0, ...values));
  const first = days[0] ? new Date(days[0].day + 'T00:00:00Z') : new Date();
  const startOffset = first.getUTCDay();
  const cells: ({ day: string; value: number } | null)[] = [...Array.from({ length: startOffset }, () => null), ...days];
  const weeks: ({ day: string; value: number; level: number } | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7).map(cell => {
      if (!cell) return null;
      const ratio = cell.value / max;
      const level = cell.value === 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
      return { ...cell, level };
    }));
  }
  const levelColor = (level: number) => (level === 0 ? 'rgba(148,163,184,0.18)' : level === 1 ? '#4c3d8f' : level === 2 ? '#6b52c9' : level === 3 ? '#8b5cf6' : '#c4b5fd');
  const monthLabels = weeks.map((week, index) => {
    const firstDay = week.find(Boolean);
    if (!firstDay) return '';
    const previous = index > 0 ? weeks[index - 1].find(Boolean) : null;
    const currentMonth = new Date(firstDay.day + 'T00:00:00Z').getUTCMonth();
    const previousMonth = previous ? new Date(previous.day + 'T00:00:00Z').getUTCMonth() : -1;
    return currentMonth !== previousMonth ? new Date(firstDay.day + 'T00:00:00Z').toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) : '';
  });
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      unit={unit}
      rangeLabel={rangeLabel}
      note={note}
      table={{ columns: [{ key: 'day', label: 'Day' }, { key: 'value', label: 'Recorded', unit }], rows: days.map(item => ({ day: item.day, value: item.value })) }}
    >
      <div className="overflow-x-auto pb-1" role="img" aria-label={`${title}. Calendar heatmap of ${unit} per day.`}>
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-[3px] pl-7 text-[11px] uppercase opacity-60">
            {monthLabels.map((label, index) => <span key={index} className="w-[13px] shrink-0 overflow-visible whitespace-nowrap">{label}</span>)}
          </div>
          <div className="flex gap-[3px]">
            <div className="flex flex-col justify-between pr-1 text-[11px] opacity-60" aria-hidden>
              <span>Mon</span><span>Wed</span><span>Fri</span>
            </div>
            {weeks.map((week, index) => (
              <div key={index} className="flex flex-col gap-[3px]">
                {Array.from({ length: 7 }, (_, dayIndex) => {
                  const cell = week[dayIndex] ?? null;
                  if (!cell) return <span key={dayIndex} className="h-[13px] w-[13px]" aria-hidden />;
                  return (
                    <span
                      key={dayIndex}
                      className="h-[13px] w-[13px] rounded-[3px]"
                      style={{ background: levelColor(cell.level) }}
                      title={`${cell.day}: ${cell.value} ${unit}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-[12px] opacity-60">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map(level => <span key={level} className="h-[10px] w-[10px] rounded-[2px]" style={{ background: levelColor(level) }} />)}
          <span>More</span>
        </div>
      </div>
    </ChartCard>
  );
}
