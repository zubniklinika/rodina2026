import {
  Baby, Car, Coffee, Flower2, Hammer, HeartPulse, House, Layers, Receipt as ReceiptIcon, Shirt, ShoppingCart, Smartphone, Sofa, Sparkles, Ticket, UserRound, Wrench, type LucideIcon,
} from 'lucide-react';
import { db } from '../../db/db';
import { createRecord, updateRecord } from '../../db/repo';
import type { Category, ID, Receipt, ReceiptFolder, ReceiptPayment, Transaction } from '../../db/types';
import { daysUntil, plural as pluralWord } from '../../lib/format';
const plural = (n: number, a: string, b: string, c: string) => `${n} ${pluralWord(n, a, b, c)}`;
import { Badge } from '../../ui';

export const FOLDERS: { key: ReceiptFolder | ''; label: string; color: string; icon: LucideIcon }[] = [
  { key: 'private', label: 'Soukromé', color: '#34c759', icon: UserRound },
  { key: 'kids', label: 'Děti', color: '#ff9500', icon: Baby },
  { key: '', label: 'Vše', color: '#007aff', icon: Layers },
];
export const FOLDER_LABEL: Record<ReceiptFolder, string> = { private: 'Soukromé', kids: 'Děti' };

export const PAYMENT_LABEL: Record<ReceiptPayment, string> = { card: 'Kartou', cash: 'Hotově', transfer: 'Převodem', other: 'Jinak' };

const ICONS: Record<string, LucideIcon> = {
  'rcp-groceries': ShoppingCart, 'rcp-drugstore': Sparkles, 'rcp-household': House, 'rcp-restaurant': Coffee, 'rcp-health': HeartPulse,
  'rcp-children': Baby, 'rcp-clothing': Shirt, 'rcp-electronics': Smartphone, 'rcp-furniture': Sofa, 'rcp-car': Car,
  'rcp-construction': Hammer, 'rcp-garden': Flower2, 'rcp-leisure': Ticket, 'rcp-services': Wrench,
};

export function CatIcon({ cat, size = 40 }: { cat?: Category; size?: number }) {
  const Icon = (cat && ICONS[cat.id]) || ReceiptIcon;
  const color = cat?.color ?? '#8e8e93';
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[10px]" style={{ width: size, height: size, backgroundColor: color + '1f', color }}>
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}

/** Krátký název prodejce bez právní formy („Alza.cz a.s.“ → „Alza.cz“). */
export function shopName(s: string) {
  let t = s.replace(/\s*\([^)]*\)/g, '').trim();
  const legal = /[,\s]+(spol\.?\s*s\s*r\.?\s*o\.?|s\.?\s*r\.?\s*o\.?|a\.\s*s\.|SE|GmbH|AG|Ltd\.?|Inc\.?)$/i;
  for (let i = 0; i < 3 && legal.test(t); i++) t = t.replace(legal, '').trim();
  return t || s;
}

// ---------- Záruky ----------

export const WARRANTY_SOON = 60;
export type WarrantyState = 'ok' | 'soon' | 'expired' | null;

export function warrantyState(r: Pick<Receipt, 'warrantyUntil'>): WarrantyState {
  if (!r.warrantyUntil) return null;
  const d = daysUntil(r.warrantyUntil) ?? 0;
  return d < 0 ? 'expired' : d <= WARRANTY_SOON ? 'soon' : 'ok';
}

export function warrantyLeft(until: string): string {
  const days = daysUntil(until) ?? 0;
  if (days < 0) return 'záruka skončila';
  if (days === 0) return 'záruka končí dnes';
  if (days < 60) return `zbývá ${plural(days, 'den', 'dny', 'dní')}`;
  const months = Math.round(days / 30.4);
  if (months < 24) return `zbývá ${plural(months, 'měsíc', 'měsíce', 'měsíců')}`;
  return `zbývá ${plural(Math.floor(months / 12), 'rok', 'roky', 'let')}`;
}

export function WarrantyBadge({ r }: { r: Pick<Receipt, 'warrantyUntil'> }) {
  const s = warrantyState(r);
  if (s === 'soon') return <Badge color="#ff9500">Záruka končí za {daysUntil(r.warrantyUntil)} d</Badge>;
  return null;
}

// ---------- Napojení na finance ----------

const TO_FINANCE: Record<string, string> = {
  'rcp-groceries': 'fin-food', 'rcp-drugstore': 'fin-food', 'rcp-household': 'fin-food', 'rcp-restaurant': 'fin-leisure', 'rcp-health': 'fin-health',
  'rcp-children': 'fin-education', 'rcp-car': 'fin-transport', 'rcp-furniture': 'fin-housing', 'rcp-construction': 'fin-housing', 'rcp-garden': 'fin-housing',
  'rcp-leisure': 'fin-leisure', 'rcp-services': 'fin-subscriptions',
};

/** Zapíše účtenku jako výdaj do Rodinných financí (jednou – další klepnutí otevře existující záznam). */
export async function addToFinance(r: Receipt): Promise<ID> {
  if (r.transactionId && (await db.transactions.get(r.transactionId))) return r.transactionId;
  const want = TO_FINANCE[r.categoryId ?? ''] ?? 'fin-other-expense';
  const cat = (await db.categories.get(want)) ?? (await db.categories.get('fin-other-expense'));
  const tx = await createRecord<Transaction>('transactions', {
    title: shopName(r.title) + (r.description ? ` – ${r.description}` : ''), amount: r.amount, date: r.date, direction: 'expense',
    categoryId: cat && !cat.archived ? cat.id : null, memberId: r.memberId ?? null, accountId: null, recurringId: null, paymentType: 'one-time',
    note: r.currency !== 'CZK' ? `Částka v ${r.currency} (z účtenky)` : 'Z účtenky', attachments: [...r.attachments],
  });
  await updateRecord<Receipt>('receipts', r.id, { transactionId: tx.id });
  return tx.id;
}
