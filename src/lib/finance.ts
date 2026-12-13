import type { Frequency, RecurringPayment, Transaction } from '../db/types';
import { parseDate } from './format';
import { toDateStr } from './id';

const MONTHS_STEP: Record<Exclude<Frequency, 'weekly'>, number> = { monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 };

/** Další termín po zadaném datu (zachovává den v měsíci, ošetřuje konec měsíce). */
export function advanceDate(dateStr: string, freq: Frequency, anchorDay?: number): string {
  const d = parseDate(dateStr)!;
  if (freq === 'weekly') {
    d.setDate(d.getDate() + 7);
    return toDateStr(d);
  }
  const day = anchorDay ?? d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + MONTHS_STEP[freq], 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return toDateStr(target);
}

/** Nejbližší termín ≥ dnes (pro nově zadanou platbu se starším datem začátku). */
export function nextOnOrAfter(startDate: string, freq: Frequency, from: string): string {
  let cur = startDate;
  const anchor = parseDate(startDate)!.getDate();
  let guard = 0;
  while (cur < from && guard++ < 2000) cur = advanceDate(cur, freq, anchor);
  return cur;
}

/** Přepočet na měsíční ekvivalent – pro rozpočet. */
export function monthlyEquivalent(p: Pick<RecurringPayment, 'amount' | 'frequency'>): number {
  switch (p.frequency) {
    case 'weekly': return (p.amount * 52) / 12;
    case 'monthly': return p.amount;
    case 'quarterly': return p.amount / 3;
    case 'half-yearly': return p.amount / 6;
    case 'yearly': return p.amount / 12;
  }
}

/** Termíny pravidelné platby v intervalu [from, to]. */
export function occurrencesBetween(p: RecurringPayment, from: string, to: string, max = 50): string[] {
  const out: string[] = [];
  let cur = p.nextDate;
  const anchor = parseDate(p.startDate)?.getDate();
  let guard = 0;
  while (cur <= to && guard++ < 500 && out.length < max) {
    if (p.endDate && cur > p.endDate) break;
    if (cur >= from) out.push(cur);
    cur = advanceDate(cur, p.frequency, anchor);
  }
  return out;
}

export interface MonthBucket { key: string; year: number; month: number; income: number; expense: number; balance: number }

export function monthlyBuckets(txs: Transaction[], months: number, endDate = new Date()): MonthBucket[] {
  const buckets: MonthBucket[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
    buckets.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, year: d.getFullYear(), month: d.getMonth(), income: 0, expense: 0, balance: 0 });
  }
  const map = new Map(buckets.map((b) => [b.key, b]));
  for (const t of txs) {
    const b = map.get(t.date.slice(0, 7));
    if (!b) continue;
    if (t.direction === 'income') b.income += t.amount;
    else b.expense += t.amount;
  }
  buckets.forEach((b) => (b.balance = b.income - b.expense));
  return buckets;
}

export function sumBy(txs: Transaction[], dir: 'income' | 'expense') {
  return txs.filter((t) => t.direction === dir).reduce((s, t) => s + t.amount, 0);
}

export function groupByCategory(txs: Transaction[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txs) {
    const k = t.categoryId ?? '_none';
    m.set(k, (m.get(k) ?? 0) + t.amount);
  }
  return m;
}

/** Příští výskyt výročí (narozeniny apod.) od dneška. */
export function nextAnniversary(dateStr: string, from = new Date()): { date: string; years: number } {
  const d = parseDate(dateStr)!;
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let next = new Date(today.getFullYear(), d.getMonth(), d.getDate());
  if (next < today) next = new Date(today.getFullYear() + 1, d.getMonth(), d.getDate());
  return { date: toDateStr(next), years: next.getFullYear() - d.getFullYear() };
}

export function ageOf(birth?: string): number | null {
  const d = parseDate(birth);
  if (!d) return null;
  const t = new Date();
  let a = t.getFullYear() - d.getFullYear();
  if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) a--;
  return a;
}
