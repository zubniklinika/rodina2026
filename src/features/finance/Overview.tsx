import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../../db/db';
import { groupByCategory, monthlyBuckets, monthlyEquivalent, sumBy } from '../../lib/finance';
import { MONTHS, MONTHS_SHORT, money } from '../../lib/format';
import { useCategoryMap } from '../../lib/hooks';
import { Card, Segmented, SectionTitle, Select, Stat } from '../../ui';
import { IncomeExpenseChart, StructureChart, type Slice } from '../../components/charts';
import type { Transaction } from '../../db/types';

export function FinanceOverview() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(now.getMonth());
  const [structure, setStructure] = useState<'expense' | 'income'>('expense');
  const cats = useCategoryMap('finance');

  const data = useLiveQuery(async () => {
    const [txs, recurring, accounts, liabilities, assets] = await Promise.all([
      db.transactions.filter((t) => !t.archived).toArray(),
      db.recurring.filter((r) => !r.archived && !!r.active).toArray(),
      db.accounts.filter((a) => !a.archived).toArray(),
      db.liabilities.filter((l) => !l.archived).toArray(),
      db.assets.filter((a) => !a.archived).toArray(),
    ]);
    return { txs, recurring, accounts, liabilities, assets };
  }, []);

  const years = useMemo(() => {
    const ys = new Set<number>([now.getFullYear()]);
    data?.txs.forEach((t) => ys.add(Number(t.date.slice(0, 4))));
    return [...ys].sort((a, b) => b - a);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null;

  const prefix = period === 'month' ? `${year}-${String(month + 1).padStart(2, '0')}` : `${year}`;
  const inPeriod = data.txs.filter((t) => t.date.startsWith(prefix));
  const income = sumBy(inPeriod, 'income');
  const expense = sumBy(inPeriod, 'expense');

  const yearBuckets = monthlyBuckets(data.txs, 12, new Date(year, 11, 1));
  const last12 = monthlyBuckets(data.txs, 12, year === now.getFullYear() ? now : new Date(year, 11, 1));
  const chartData = last12.map((b) => ({ label: MONTHS_SHORT[b.month], fullLabel: `${MONTHS[b.month]} ${b.year}`, income: b.income, expense: b.expense }));

  const slices: Slice[] = [...groupByCategory(inPeriod.filter((t: Transaction) => t.direction === structure)).entries()].map(([k, v]) => ({
    key: k, name: cats.get(k)?.name ?? 'Bez kategorie', value: v, color: cats.get(k)?.color ?? '#8e8e93',
  }));

  const monthlyRecurringOut = data.recurring.filter((r) => r.direction === 'expense').reduce((s, r) => s + monthlyEquivalent(r), 0);
  const monthlyRecurringIn = data.recurring.filter((r) => r.direction === 'income').reduce((s, r) => s + monthlyEquivalent(r), 0);
  const accountsTotal = data.accounts.filter((a) => a.currency === 'CZK').reduce((s, a) => s + a.balance, 0);
  const debt = data.liabilities.reduce((s, l) => s + l.balance, 0);
  const assetsTotal = data.assets.reduce((s, a) => s + a.currentValue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" value={period} onChange={setPeriod} options={[{ value: 'month', label: 'Měsíc' }, { value: 'year', label: 'Rok' }]} />
        {period === 'month' && (
          <Select aria-label="Měsíc" value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 w-auto !py-0 text-[14px]">
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </Select>
        )}
        <Select aria-label="Rok" value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-8 w-auto !py-0 text-[14px]">
          {years.map((y) => <option key={y}>{y}</option>)}
        </Select>
      </div>

      <Card className="grid grid-cols-2 gap-5 lg:grid-cols-4">
        <Stat label="Příjmy" value={money(income)} />
        <Stat label="Výdaje" value={money(expense)} />
        <Stat label="Bilance" value={money(income - expense, 'CZK', { sign: true })} tone={income - expense >= 0 ? 'positive' : 'negative'} />
        <Stat label="Míra úspor" value={income > 0 ? `${Math.round(((income - expense) / income) * 100)} %` : '—'} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <SectionTitle className="!px-0">Vývoj za 12 měsíců</SectionTitle>
          <IncomeExpenseChart data={chartData} />
        </Card>
        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-secondary">Struktura</h2>
            <Segmented size="sm" value={structure} onChange={setStructure} options={[{ value: 'expense', label: 'Výdaje' }, { value: 'income', label: 'Příjmy' }]} />
          </div>
          <StructureChart data={slices} centerLabel={structure === 'expense' ? 'Výdaje' : 'Příjmy'} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle className="!px-0">Majetková bilance</SectionTitle>
          <div className="grid grid-cols-2 gap-5">
            <Stat label="Účty a produkty" value={money(accountsTotal)} hint="v CZK" />
            <Stat label="Majetek" value={money(assetsTotal)} />
            <Stat label="Závazky" value={debt > 0 ? money(-debt) : money(0)} tone={debt > 0 ? 'negative' : undefined} />
            <Stat label="Čisté jmění" value={money(assetsTotal + accountsTotal - debt)} hint="majetek + účty − závazky" />
          </div>
        </Card>
        <Card>
          <SectionTitle className="!px-0">Pravidelné platby (měsíčně)</SectionTitle>
          <div className="grid grid-cols-2 gap-5">
            <Stat label="Pravidelné výdaje" value={money(monthlyRecurringOut)} hint={`${money(monthlyRecurringOut * 12)} ročně`} />
            <Stat label="Pravidelné příjmy" value={money(monthlyRecurringIn)} hint={`${money(monthlyRecurringIn * 12)} ročně`} />
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>Měsíční souhrn {year}</SectionTitle>
        <Card padded={false} className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-[14px]">
            <thead>
              <tr className="border-b border-separator text-left text-[12px] uppercase tracking-wide text-secondary">
                <th className="px-4 py-2.5 font-medium">Měsíc</th>
                <th className="px-4 py-2.5 text-right font-medium">Příjmy</th>
                <th className="px-4 py-2.5 text-right font-medium">Výdaje</th>
                <th className="px-4 py-2.5 text-right font-medium">Bilance</th>
              </tr>
            </thead>
            <tbody className="tabular [&>tr+tr]:border-t [&>tr+tr]:border-separator">
              {yearBuckets.map((b) => (
                <tr key={b.key} className={b.income || b.expense ? '' : 'text-tertiary'}>
                  <td className="px-4 py-2 capitalize">{MONTHS[b.month]}</td>
                  <td className="px-4 py-2 text-right">{money(b.income)}</td>
                  <td className="px-4 py-2 text-right">{money(b.expense)}</td>
                  <td className={`px-4 py-2 text-right ${b.balance < 0 ? 'text-danger' : b.balance > 0 ? 'text-success' : ''}`}>{money(b.balance, 'CZK', { sign: true })}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-separator font-semibold">
                <td className="px-4 py-2.5">Rok {year}</td>
                <td className="px-4 py-2.5 text-right">{money(yearBuckets.reduce((s, b) => s + b.income, 0))}</td>
                <td className="px-4 py-2.5 text-right">{money(yearBuckets.reduce((s, b) => s + b.expense, 0))}</td>
                <td className="px-4 py-2.5 text-right">{money(yearBuckets.reduce((s, b) => s + b.balance, 0), 'CZK', { sign: true })}</td>
              </tr>
            </tfoot>
          </table>
        </Card>
      </div>
    </div>
  );
}
