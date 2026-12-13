import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { db } from '../../db/db';
import type { Receipt, ReceiptItem } from '../../db/types';
import { uid } from '../../lib/id';
import { money } from '../../lib/format';
import { useCategories } from '../../lib/hooks';
import { Button, Field, FormGrid, FormSection, IconButton, Input, MoneyInput, Segmented, Select, TextArea } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CategorySelect, MemberSelect, categoryTree } from '../../components/pickers';
import { EditorSheet } from '../../components/records';
import { categorizeItem } from './parse';
import { PAYMENT_LABEL } from './shared';

const addYears = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00'); d.setFullYear(d.getFullYear() + n); return d.toISOString().slice(0, 10); };
const round2 = (n: number) => Math.round(n * 100) / 100;

function ItemsEditor({ items, onChange, mainCategory, amount, onUseSum, currency }: {
  items: ReceiptItem[]; onChange: (items: ReceiptItem[]) => void; mainCategory?: string | null; amount?: number; onUseSum: (sum: number) => void; currency: string;
}) {
  const cats = useCategories('receipt');
  const set = (i: number, patch: Partial<ReceiptItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const sum = round2(items.reduce((s, x) => s + (Number(x.price) || 0), 0));
  const diff = amount != null ? round2(amount - sum) : 0;
  const autoSort = () => onChange(items.map((x) => ({ ...x, categoryId: categorizeItem(x.name) ?? x.categoryId ?? null })));
  return (
    <FormSection title="Položky nákupu"
      action={items.length > 0 ? <Button size="sm" variant="plain" icon={<Wand2 size={15} />} onClick={autoSort}>Roztřídit</Button> : undefined}>
      {items.length === 0 && <p className="px-1 text-[14px] text-secondary">Položky nejsou povinné. Když je vyplníte, útrata se rozdělí do kategorií podle jednotlivých položek.</p>}
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={it.id} className="rounded-[12px] bg-fill/60 p-2">
            <div className="flex items-center gap-2">
              <Input aria-label={`Položka ${i + 1}`} value={it.name} placeholder="Název položky" className="min-w-0 flex-1"
                onChange={(e) => set(i, { name: e.target.value })}
                onBlur={() => { if (!it.categoryId && it.name) { const c = categorizeItem(it.name); if (c) set(i, { categoryId: c }); } }} />
              <IconButton label="Odebrat položku" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 size={17} /></IconButton>
            </div>
            <div className="mt-2 grid grid-cols-[64px_minmax(0,1fr)] gap-2 sm:grid-cols-[72px_120px_minmax(0,1fr)]">
              <Input aria-label="Množství" inputMode="decimal" value={String(it.qty).replace('.', ',')} className="tabular text-center"
                onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); set(i, { qty: Number.isFinite(n) && n > 0 ? n : 1 }); }} />
              <MoneyInput aria-label="Cena" value={it.price} currency={currency === 'CZK' ? 'Kč' : currency} onChange={(v) => set(i, { price: v === '' ? 0 : v })} />
              <Select aria-label="Kategorie položky" value={it.categoryId ?? ''} onChange={(e) => set(i, { categoryId: e.target.value || null })} className="col-span-2 sm:col-span-1">
                <option value="">{mainCategory ? 'Jako účtenka' : 'Bez kategorie'}</option>
                {categoryTree(cats).map(({ cat, depth }) => <option key={cat.id} value={cat.id}>{'   '.repeat(depth) + cat.name}</option>)}
              </Select>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<Plus size={15} />} onClick={() => onChange([...items, { id: uid(), name: '', qty: 1, price: 0, categoryId: null }])}>Přidat položku</Button>
        {items.length > 0 && (
          <span className="ml-auto text-[13px] text-secondary">
            Součet položek <b className="tabular text-label">{money(sum, currency)}</b>
            {Math.abs(diff) >= 0.01 && amount != null && <> · rozdíl {money(diff, currency, { sign: true })} <button type="button" className="font-medium text-accent" onClick={() => onUseSum(sum)}>použít součet</button></>}
          </span>
        )}
      </div>
    </FormSection>
  );
}

export function ReceiptForm({ initial, onClose, onSaved, notice }: { initial: Partial<Receipt>; onClose: () => void; onSaved?: (id: string) => void; notice?: React.ReactNode }) {
  const assets = useLiveQuery(() => db.assets.filter((a) => !a.archived).toArray(), []) ?? [];
  return (
    <EditorSheet<Receipt> entity="receipts" open onClose={onClose} onSaved={onSaved} size="lg"
      initial={{ folder: 'private', currency: 'CZK', items: [], attachments: [], source: 'manual', date: new Date().toISOString().slice(0, 10), ...initial }}
      title={initial.id ? 'Upravit účtenku' : 'Nová účtenka'}
      transform={(v) => ({
        ...v, title: v.title?.trim(), amount: typeof v.amount === 'number' ? round2(v.amount) : v.amount,
        items: (v.items ?? []).filter((x) => x.name.trim()).map((x) => ({ ...x, name: x.name.trim(), price: round2(Number(x.price) || 0) })),
      })}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title) e.title = 'Zadejte obchod nebo prodejce.';
        if (!v.date) e.date = 'Zadejte datum nákupu.';
        if (typeof v.amount !== 'number' || !Number.isFinite(v.amount)) e.amount = 'Zadejte částku.';
        else if (v.amount < 0) e.amount = 'Částka nesmí být záporná.';
        if (v.warrantyUntil && v.date && v.warrantyUntil < v.date) e.warrantyUntil = 'Záruka musí končit po nákupu.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          {notice}
          <FormSection>
            <div>
              <span className="mb-1 block px-1 text-[13px] font-medium text-secondary">Složka</span>
              <Segmented value={v.folder ?? 'private'} onChange={(folder) => set({ folder })} className="w-full sm:w-auto"
                options={[{ value: 'private', label: 'Soukromé' }, { value: 'kids', label: 'Děti' }]} />
            </div>
            <FormGrid>
              <Field label="Obchod / prodejce" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Albert, Alza.cz" /></Field>
              <Field label="Datum nákupu" error={err.date} required><Input type="date" value={v.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
              <Field label="Částka celkem" error={err.amount} required>
                <MoneyInput value={v.amount} currency={v.currency === 'CZK' || !v.currency ? 'Kč' : v.currency} onChange={(amount) => set({ amount: amount === '' ? undefined : amount })} invalid={!!err.amount} />
              </Field>
              <Field label="Měna">
                <Select value={v.currency ?? 'CZK'} onChange={(e) => set({ currency: e.target.value })}>
                  {['CZK', 'EUR', 'USD', 'GBP', 'PLN', 'HUF', 'CHF'].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
              <CategorySelect scope="receipt" value={v.categoryId} onChange={(categoryId) => set({ categoryId })} />
              <Field label="Způsob platby">
                <Select value={v.paymentMethod ?? ''} onChange={(e) => set({ paymentMethod: (e.target.value || undefined) as Receipt['paymentMethod'] })}>
                  <option value="">Neuvedeno</option>
                  {Object.entries(PAYMENT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <Field label="Co jste koupili" hint="Krátký popis, např. Sluchátka Sony"><Input value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>
              <MemberSelect label="Pro koho" emptyLabel="Celá rodina" value={v.memberId} onChange={(memberId) => set({ memberId })} />
              <Field label="Záruka do" error={err.warrantyUntil}
                hint={v.date ? <span className="flex gap-3">{[1, 2, 3].map((n) => <button key={n} type="button" className="font-medium text-accent" onClick={(e) => { e.preventDefault(); set({ warrantyUntil: addYears(v.date!, n) }); }}>+{n} {n === 1 ? 'rok' : 'roky'}</button>)}</span> : undefined}>
                <Input type="date" value={v.warrantyUntil ?? ''} onChange={(e) => set({ warrantyUntil: e.target.value || undefined })} />
              </Field>
              <Field label="Číslo dokladu / faktury"><Input value={v.invoiceNumber ?? ''} onChange={(e) => set({ invoiceNumber: e.target.value })} /></Field>
              <Field label="IČO prodejce"><Input inputMode="numeric" value={v.ico ?? ''} onChange={(e) => set({ ico: e.target.value })} /></Field>
              <Field label="Majetek" hint="Zakoupená věc v evidenci majetku">
                <Select value={v.assetId ?? ''} onChange={(e) => set({ assetId: e.target.value || null })}>
                  <option value="">Nepropojeno</option>
                  {assets.sort((a, b) => a.name.localeCompare(b.name, 'cs')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </Select>
              </Field>
            </FormGrid>
          </FormSection>
          <ItemsEditor items={v.items ?? []} onChange={(items) => set({ items })} mainCategory={v.categoryId} amount={typeof v.amount === 'number' ? v.amount : undefined}
            onUseSum={(amount) => set({ amount })} currency={v.currency ?? 'CZK'} />
          <FormSection>
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Fotka účtenky, faktura" />
        </>
      )}
    </EditorSheet>
  );
}
