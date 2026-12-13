import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { log } from '../../db/repo';
import type { DocumentRecord, Receipt, ReceiptItem } from '../../db/types';
import { uid } from '../../lib/id';
import { Banner, Button, useConfirm, useToast } from '../../ui';
import { categorizeItem, merchantInfo, parseAmount, RC } from './parse';

const isReceiptDoc = (d: DocumentRecord) => !d.archived && (d.tags ?? []).includes('účtenka');

/** Převod dokumentu „účtenka“ (z převodu staré aplikace) na záznam účtenky. */
export function documentToReceipt(d: DocumentRecord, kidsFolderIds: Set<string>): Receipt {
  const note = d.note ?? '';
  const get = (label: string) => note.match(new RegExp(`^${label}:\\s*(.+)$`, 'm'))?.[1]?.trim();
  const amountRaw = get('Částka') ?? '';
  const currency = /Kč/.test(amountRaw) || !amountRaw ? 'CZK' : amountRaw.match(/[A-Z]{3}/)?.[0] ?? 'CZK';
  const amount = parseAmount(amountRaw.replace(/[^\d,.\s-]/g, '').trim()) ?? Number(d.custom?.['cf-castka'] ?? 0) ?? 0;
  const pay = get('Platba');
  const items: ReceiptItem[] = [];
  const block = note.match(/Položky:\n((?:• .*\n?)+)/)?.[1] ?? '';
  for (const line of block.split('\n').filter(Boolean)) {
    const m = line.match(/^• (.*?)(?:\s+([\d,.]+)×)?(?:\s+(-?[\d\s .,]+)\s*(?:Kč|[A-Z]{3}))?$/);
    if (!m) continue;
    const qty = m[2] ? Number(m[2].replace(',', '.')) || 1 : 1;
    const unit = m[3] ? parseAmount(m[3]) ?? 0 : 0;
    items.push({ id: uid(), name: m[1].trim(), qty, price: Math.round(unit * qty * 100) / 100, categoryId: categorizeItem(m[1]) });
  }
  const [shop, ...rest] = d.title.split(' – ');
  const categoryId = merchantInfo(shop)?.categoryId ?? (items.length ? items.map((i) => i.categoryId).find(Boolean) : null) ?? RC.other;
  const restNote = note
    .replace(/^Částka:.*$/m, '').replace(/^Platba:.*$/m, '').replace(/Položky:\n(?:• .*\n?)+/, '')
    .replace(/\n{2,}/g, '\n').trim();
  return {
    id: d.id, createdAt: d.createdAt, updatedAt: d.updatedAt, archived: 0,
    title: shop.trim() || d.title, description: rest.join(' – ') || undefined, folder: kidsFolderIds.has(d.categoryId ?? '') ? 'kids' : 'private',
    date: d.issueDate ?? d.createdAt.slice(0, 10), amount, currency, categoryId,
    paymentMethod: pay === 'kartou' ? 'card' : pay === 'hotově' ? 'cash' : pay === 'převodem' ? 'transfer' : undefined,
    invoiceNumber: d.number, warrantyUntil: (d.tags ?? []).includes('záruka') ? d.expiryDate : undefined,
    memberId: d.memberIds[0] ?? null, items: items.map((i) => ({ ...i, categoryId: i.categoryId === categoryId ? null : i.categoryId })),
    note: restNote || undefined, attachments: d.attachments, source: 'import',
  };
}

/** Nabídka přesunu účtenek, které se při převodu ze staré aplikace uložily do Dokumentů. */
export function MigrateFromDocuments() {
  const docs = useLiveQuery(() => db.documents.filter(isReceiptDoc).toArray(), []) ?? [];
  const confirm = useConfirm();
  const toast = useToast();
  if (!docs.length) return null;
  const run = async () => {
    const ok = await confirm({
      title: `Přesunout ${docs.length} účtenek?`,
      message: 'Účtenky převedené ze staré aplikace se z Dokumentů přesunou sem, včetně fotek a položek. Nic se neztratí.',
      confirmLabel: 'Přesunout',
    });
    if (!ok) return;
    const kids = new Set((await db.categories.where('scope').equals('document').toArray()).filter((c) => c.name === 'Děti').map((c) => c.id));
    const receipts = docs.map((d) => documentToReceipt(d, kids));
    await db.transaction('rw', db.receipts, db.documents, db.activity, async () => {
      await db.receipts.bulkPut(receipts);
      await db.documents.bulkDelete(docs.map((d) => d.id));
    });
    await log('import', 'receipts', `Přesun ${receipts.length} účtenek z Dokumentů`);
    toast.show(`Přesunuto ${receipts.length} účtenek`);
  };
  return (
    <div className="mb-4">
      <Banner action={<Button size="sm" variant="primary" onClick={run}>Přesunout</Button>}>
        V Dokumentech je {docs.length} účtenek z převodu staré aplikace. Chcete je přesunout sem?
      </Banner>
    </div>
  );
}
