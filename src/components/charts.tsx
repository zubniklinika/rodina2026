import { useEffect, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money } from '../lib/format';
import { Dot } from '../ui';

function readVars() {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return {
    income: v('--ds-chart-income') || '#0a7cff',
    expense: v('--ds-chart-expense') || '#ff9500',
    line: v('--ds-chart-line') || '#0a7cff',
    grid: v('--ds-chart-grid') || 'rgba(0,0,0,.1)',
    axis: v('--ds-chart-axis') || '#8e8e93',
    surface: v('--ds-surface') || '#fff',
  };
}

/** Barvy grafů z CSS tokenů; reaguje na přepnutí světlého/tmavého režimu. */
export function useChartColors() {
  const [c, setC] = useState(readVars);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setC(readVars());
    mq.addEventListener('change', update);
    const obs = new MutationObserver(update);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { mq.removeEventListener('change', update); obs.disconnect(); };
  }, []);
  return c;
}

const compact = (v: number) => money(v, 'CZK', { compact: true });

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-[10px] bg-surface px-3 py-2 text-[13px] shadow-sheet">
      <div className="mb-1 font-semibold">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-secondary">{r.color && <Dot color={r.color} />}{r.label}</span>
          <span className="tabular font-medium">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export interface IncomeExpensePoint { label: string; fullLabel: string; income: number; expense: number }

export function IncomeExpenseChart({ data, height = 220 }: { data: IncomeExpensePoint[]; height?: number }) {
  const c = useChartColors();
  return (
    <div>
      <div className="mb-2 flex gap-4 text-[13px] text-secondary">
        <span className="flex items-center gap-1.5"><Dot color={c.income} />Příjmy</span>
        <span className="flex items-center gap-1.5"><Dot color={c.expense} />Výdaje</span>
      </div>
      <div style={{ height }} role="img" aria-label="Graf příjmů a výdajů po měsících">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} interval="preserveStartEnd" />
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} width={64} />
            <Tooltip cursor={{ fill: c.grid }} content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as IncomeExpensePoint;
              return <TooltipBox title={p.fullLabel} rows={[
                { label: 'Příjmy', value: money(p.income), color: c.income },
                { label: 'Výdaje', value: money(p.expense), color: c.expense },
                { label: 'Bilance', value: money(p.income - p.expense, 'CZK', { sign: true }) },
              ]} />;
            }} />
            <Bar dataKey="income" name="Příjmy" fill={c.income} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="expense" name="Výdaje" fill={c.expense} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export interface Slice { key: string; name: string; value: number; color: string }

/** Struktura (podíly) – prstencový graf + legenda s hodnotami (zároveň tabulkové zobrazení). */
export function StructureChart({ data, total, centerLabel, maxSlices = 7 }: { data: Slice[]; total?: number; centerLabel?: string; maxSlices?: number }) {
  const c = useChartColors();
  const sorted = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, maxSlices);
  const rest = sorted.slice(maxSlices);
  if (rest.length) top.push({ key: '_other', name: 'Ostatní', value: rest.reduce((s, x) => s + x.value, 0), color: '#8e8e93' });
  const sum = total ?? top.reduce((s, x) => s + x.value, 0);
  if (!top.length) return <p className="py-10 text-center text-[14px] text-tertiary">Žádná data za zvolené období</p>;
  return (
    <div className="@container">
    <div className="flex flex-col items-center gap-5 @md:flex-row @md:items-center">
      <div className="relative h-[180px] w-[180px] shrink-0" role="img" aria-label="Prstencový graf struktury">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={top} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={0} stroke={top.length > 1 ? c.surface : 'none'} strokeWidth={top.length > 1 ? 2 : 0} isAnimationActive={false}>
              {top.map((d) => <Cell key={d.key} fill={d.color} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as Slice;
              return <TooltipBox title={d.name} rows={[{ label: 'Částka', value: money(d.value), color: d.color }, { label: 'Podíl', value: `${((d.value / sum) * 100).toFixed(1)} %` }]} />;
            }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[12px] text-secondary">{centerLabel ?? 'Celkem'}</span>
          <span className="tabular text-[15px] font-semibold">{compact(sum)}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {top.map((d) => (
          <li key={d.key} className="flex items-center gap-2 text-[14px]">
            <Dot color={d.color} />
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            <span className="tabular shrink-0 whitespace-nowrap text-secondary">{((d.value / sum) * 100).toFixed(0)} %</span>
            <span className="tabular shrink-0 whitespace-nowrap text-right font-medium">{money(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}

export function ValueHistoryChart({ data, height = 180 }: { data: { date: string; label: string; value: number }[]; height?: number }) {
  const c = useChartColors();
  if (data.length < 2) return <p className="py-6 text-center text-[14px] text-tertiary">Pro graf vývoje přidejte alespoň dvě ocenění.</p>;
  return (
    <div style={{ height }} role="img" aria-label="Vývoj hodnoty v čase">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="valFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.line} stopOpacity={0.18} />
              <stop offset="100%" stopColor={c.line} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} />
          <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} width={64} domain={['auto', 'auto']} />
          <Tooltip cursor={{ stroke: c.axis, strokeDasharray: '3 3' }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as { label: string; value: number };
            return <TooltipBox title={p.label} rows={[{ label: 'Hodnota', value: money(p.value), color: c.line }]} />;
          }} />
          <Area type="monotone" dataKey="value" stroke={c.line} strokeWidth={2} fill="url(#valFill)" dot={{ r: 4, strokeWidth: 2, stroke: c.surface, fill: c.line }} activeDot={{ r: 5 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface SpendPoint { label: string; fullLabel: string; value: number }

/** Jedna řada (útrata po měsících) – sloupcový graf v barvě výdajů. */
export function SpendingChart({ data, height = 200, label = 'Utraceno' }: { data: SpendPoint[]; height?: number; label?: string }) {
  const c = useChartColors();
  return (
    <div style={{ height }} role="img" aria-label={`${label} po měsících`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barCategoryGap="28%" margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} interval="preserveStartEnd" />
          <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 12 }} width={64} />
          <Tooltip cursor={{ fill: c.grid }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as SpendPoint;
            return <TooltipBox title={p.fullLabel} rows={[{ label, value: money(p.value), color: c.expense }]} />;
          }} />
          <Bar dataKey="value" name={label} fill={c.expense} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
