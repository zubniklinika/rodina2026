import { describe, expect, it } from 'vitest';
import { advanceDate, monthlyBuckets, monthlyEquivalent, nextAnniversary, nextOnOrAfter, occurrencesBetween } from '../lib/finance';
import type { RecurringPayment, Transaction } from '../db/types';

describe('Pravidelné platby', () => {
  it('posouvá termíny a respektuje konec měsíce', () => {
    expect(advanceDate('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(advanceDate('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(advanceDate('2024-02-29', 'yearly', 29)).toBe('2025-02-28');
    expect(advanceDate('2026-11-15', 'quarterly')).toBe('2027-02-15');
    expect(advanceDate('2026-12-28', 'weekly')).toBe('2027-01-04');
  });

  it('najde nejbližší termín od dneška', () => {
    expect(nextOnOrAfter('2026-01-10', 'monthly', '2026-12-13')).toBe('2027-01-10');
    expect(nextOnOrAfter('2026-12-20', 'monthly', '2026-12-13')).toBe('2026-12-20');
  });

  it('přepočítá na měsíční ekvivalent', () => {
    expect(monthlyEquivalent({ amount: 1200, frequency: 'yearly' })).toBe(100);
    expect(monthlyEquivalent({ amount: 300, frequency: 'quarterly' })).toBe(100);
  });

  it('vrátí výskyty v intervalu a respektuje konec', () => {
    const p = { nextDate: '2026-12-15', startDate: '2026-01-15', frequency: 'monthly', endDate: '2027-02-01' } as RecurringPayment;
    expect(occurrencesBetween(p, '2026-12-01', '2027-06-01')).toEqual(['2026-12-15', '2027-01-15']);
  });
});

describe('Souhrny', () => {
  it('rozdělí transakce do měsíců', () => {
    const tx = (date: string, amount: number, direction: 'income' | 'expense') => ({ date, amount, direction }) as Transaction;
    const b = monthlyBuckets([tx('2026-12-01', 100, 'income'), tx('2026-12-05', 30, 'expense'), tx('2026-11-01', 10, 'expense')], 2, new Date(2026, 11, 13));
    expect(b.map((x) => [x.key, x.income, x.expense, x.balance])).toEqual([['2026-11', 0, 10, -10], ['2026-12', 100, 30, 70]]);
  });

  it('spočítá výročí', () => {
    expect(nextAnniversary('1985-03-14', new Date(2026, 11, 13))).toEqual({ date: '2027-03-14', years: 42 });
  });
});
