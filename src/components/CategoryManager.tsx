import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/db';
import { createRecord, deleteRecord, updateRecord } from '../db/repo';
import type { Category, CategoryScope } from '../db/types';
import { useCategories } from '../lib/hooks';
import { Button, ColorPicker, Dot, Field, IconButton, Input, PALETTE, Select, Sheet, useConfirm, useToast } from '../ui';
import { categoryTree } from './pickers';

const SCOPE_TITLE: Record<CategoryScope, string> = { finance: 'Kategorie financí', asset: 'Kategorie majetku', document: 'Složky dokumentů', receipt: 'Kategorie účtenek' };

interface Draft { id?: string; name: string; color: string; parentId: string | null; direction?: Category['direction'] }

export function CategoryEditor({ scope, draft, onClose }: { scope: CategoryScope; draft: Draft | null; onClose: () => void }) {
  const cats = useCategories(scope);
  const [d, setD] = useState<Draft | null>(draft);
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);

  // potomci nesmí být vybráni jako rodič (cyklus)
  const descendants = new Set<string>();
  if (d?.id) {
    const walk = (id: string) => cats.filter((c) => c.parentId === id).forEach((c) => { descendants.add(c.id); walk(c.id); });
    walk(d.id);
  }

  const save = async () => {
    if (!d) return;
    if (!d.name.trim()) return setError('Zadejte název.');
    if (cats.some((c) => c.id !== d.id && c.name.trim().toLowerCase() === d.name.trim().toLowerCase() && (c.parentId ?? null) === d.parentId)) return setError('Kategorie s tímto názvem už existuje.');
    if (d.id) {
      await updateRecord<Category>('categories', d.id, { name: d.name.trim(), color: d.color, parentId: d.parentId, direction: d.direction });
    } else {
      const order = Math.max(0, ...cats.map((c) => c.order)) + 1;
      await createRecord<Category>('categories', { scope, name: d.name.trim(), color: d.color, parentId: d.parentId, order, direction: scope === 'finance' ? d.direction ?? 'expense' : undefined });
    }
    toast.show('Kategorie uložena');
    onClose();
  };

  return (
    <Sheet open={!!draft} onClose={onClose} size="sm" title={d?.id ? 'Upravit kategorii' : 'Nová kategorie'}
      trailing={<Button variant="plain" onClick={save} className="font-semibold">Uložit</Button>}>
      {d && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Field label="Název" error={error} required>
            <Input value={d.name} autoFocus onChange={(e) => { setD({ ...d, name: e.target.value }); setError(null); }} maxLength={60} />
          </Field>
          <Field label={scope === 'document' ? 'Nadřazená složka' : 'Nadřazená kategorie'}>
            <Select value={d.parentId ?? ''} onChange={(e) => setD({ ...d, parentId: e.target.value || null })}>
              <option value="">— žádná (hlavní) —</option>
              {categoryTree(cats).filter(({ cat }) => cat.id !== d.id && !descendants.has(cat.id)).map(({ cat, depth }) => (
                <option key={cat.id} value={cat.id}>{'   '.repeat(depth) + cat.name}</option>
              ))}
            </Select>
          </Field>
          {scope === 'finance' && (
            <Field label="Použití">
              <Select value={d.direction ?? 'expense'} onChange={(e) => setD({ ...d, direction: e.target.value as Category['direction'] })}>
                <option value="expense">Výdaje</option>
                <option value="income">Příjmy</option>
                <option value="both">Příjmy i výdaje</option>
              </Select>
            </Field>
          )}
          <Field label="Barva"><ColorPicker value={d.color} onChange={(color) => setD({ ...d, color })} /></Field>
          <button type="submit" className="hidden" />
        </form>
      )}
    </Sheet>
  );
}

/** Správa kategorií: přidání, přejmenování, barvy, podkategorie, řazení a mazání. */
export function CategoryManager({ scope, open, onClose }: { scope: CategoryScope; open: boolean; onClose: () => void }) {
  const cats = useCategories(scope);
  const [editing, setEditing] = useState<Draft | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const usage = async (id: string) => {
    if (scope === 'finance') return (await db.transactions.where('categoryId').equals(id).count()) + (await db.recurring.where('categoryId').equals(id).count());
    if (scope === 'asset') return db.assets.where('categoryId').equals(id).count();
    if (scope === 'receipt') return db.receipts.filter((r) => r.categoryId === id || r.items.some((i) => i.categoryId === id)).count();
    return db.documents.where('categoryId').equals(id).count();
  };

  const remove = async (c: Category) => {
    const n = await usage(c.id);
    const subs = cats.filter((x) => x.parentId === c.id).length;
    const ok = await confirm({
      title: `Smazat „${c.name}“?`,
      message: <>Záznamy v této kategorii ({n}) se nesmažou – zůstanou bez kategorie.{subs > 0 && <> Podkategorie ({subs}) se přesunou na hlavní úroveň.</>}</>,
      confirmLabel: 'Smazat', destructive: true,
    });
    if (!ok) return;
    await deleteRecord('categories', c.id);
    toast.show('Kategorie smazána');
  };

  const move = async (c: Category, dir: -1 | 1) => {
    const siblings = cats.filter((x) => (x.parentId ?? null) === (c.parentId ?? null));
    const i = siblings.findIndex((x) => x.id === c.id);
    const j = i + dir;
    if (j < 0 || j >= siblings.length) return;
    const reordered = [...siblings];
    [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
    await db.transaction('rw', db.categories, async () => {
      for (let k = 0; k < reordered.length; k++) await db.categories.update(reordered[k].id, { order: k + 1 });
    });
  };

  const tree = categoryTree(cats);
  return (
    <>
      <Sheet open={open} onClose={onClose} title={SCOPE_TITLE[scope]} size="md"
        trailing={<Button variant="plain" onClick={onClose} className="font-semibold">Hotovo</Button>}>
        <div className="mb-4">
          <Button variant="tinted" block icon={<Plus size={16} />} onClick={() => setEditing({ name: '', color: PALETTE[cats.length % PALETTE.length], parentId: null, direction: 'expense' })}>
            {scope === 'document' ? 'Nová složka' : 'Nová kategorie'}
          </Button>
        </div>
        <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          {tree.map(({ cat, depth }) => (
            <div key={cat.id} className="flex items-center gap-2 py-1.5 pr-2" style={{ paddingLeft: 16 + depth * 20 }}>
              <Dot color={cat.color} />
              <span className="min-w-0 flex-1 truncate text-[15px]">{cat.name}
                {cat.direction && cat.direction !== 'expense' && <span className="ml-2 text-[12px] text-secondary">{cat.direction === 'income' ? 'příjem' : 'obojí'}</span>}
              </span>
              <IconButton label="Posunout nahoru" onClick={() => move(cat, -1)}><ArrowUp size={16} /></IconButton>
              <IconButton label="Posunout dolů" onClick={() => move(cat, 1)}><ArrowDown size={16} /></IconButton>
              <IconButton label="Upravit" onClick={() => setEditing({ id: cat.id, name: cat.name, color: cat.color, parentId: cat.parentId ?? null, direction: cat.direction })}><Pencil size={16} /></IconButton>
              <IconButton label="Smazat" className="text-danger" onClick={() => remove(cat)}><Trash2 size={16} /></IconButton>
            </div>
          ))}
          {tree.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-tertiary">Žádné kategorie</p>}
        </div>
      </Sheet>
      {editing && <CategoryEditor key={editing.id ?? 'new'} scope={scope} draft={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
