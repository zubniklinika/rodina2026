import type { DocumentRecord } from '../../db/types';
import { daysUntil } from '../../lib/format';
import { Badge } from '../../ui';

export type ExpiryState = 'expired' | 'soon' | 'ok' | null;

export function expiryState(d: Pick<DocumentRecord, 'expiryDate' | 'remindDays'>): ExpiryState {
  if (!d.expiryDate) return null;
  const days = daysUntil(d.expiryDate) ?? 0;
  if (days < 0) return 'expired';
  if (days <= (d.remindDays ?? 60)) return 'soon';
  return 'ok';
}

export function ExpiryBadge({ doc }: { doc: Pick<DocumentRecord, 'expiryDate' | 'remindDays'> }) {
  const s = expiryState(doc);
  const days = daysUntil(doc.expiryDate);
  if (s === 'expired') return <Badge color="#ff3b30">Platnost vypršela</Badge>;
  if (s === 'soon') return <Badge color="#ff9500">Vyprší za {days} d</Badge>;
  return null;
}
