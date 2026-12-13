import { Archive, ArchiveRestore, ArrowUpDown, Copy, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { archiveRecord, deleteRecord, duplicateRecord, ENTITY_LABELS, recordLabel, saveRecord, type NewRecord } from '../db/repo';
import type { BaseRecord, EntityName } from '../db/types';
import { clearDraft, loadDraft, useDraft } from '../lib/hooks';
import { Button, IconButton, Menu, SearchField, Select, Sheet, useConfirm, useToast, type MenuItem } from '../ui';

/** Společné akce nad záznamem: duplikovat, archivovat, obnovit, smazat. */
export function useRecordActions(entity: EntityName) {
  const confirm = useConfirm();
  const toast = useToast();
  return {
    duplicate: async (id: string) => {
      const copy = await duplicateRecord(entity, id);
      toast.show('Záznam byl zduplikován');
      return copy;
    },
    archive: async (r: BaseRecord) => {
      await archiveRecord(entity, r.id, true);
      toast.show('Přesunuto do archivu', 'success', { label: 'Zpět', run: () => archiveRecord(entity, r.id, false) });
    },
    restore: async (r: BaseRecord) => {
      await archiveRecord(entity, r.id, false);
      toast.show('Obnoveno z archivu');
    },
    remove: async (r: BaseRecord, extra?: ReactNode): Promise<boolean> => {
      const ok = await confirm({
        title: `Trvale smazat?`,
        message: <>„{recordLabel(r as never)}“ bude nevratně odstraněn{entity === 'trips' ? 'a' : ''} včetně příloh, které nepoužívá jiný záznam.{extra}<br /><br />Tip: místo smazání můžete záznam archivovat.</>,
        confirmLabel: 'Smazat', destructive: true,
      });
      if (!ok) return false;
      await deleteRecord(entity, r.id);
      toast.show(`${ENTITY_LABELS[entity]} byl smazán`);
      return true;
    },
  };
}

export function RecordMenu({ entity, record, onEdit, afterDelete, afterDuplicate, extra = [] }: {
  entity: EntityName; record: BaseRecord; onEdit?: () => void; afterDelete?: () => void; afterDuplicate?: (id: string) => void; extra?: MenuItem[];
}) {
  const a = useRecordActions(entity);
  const items: MenuItem[] = [
    ...extra,
    { label: 'Upravit', icon: <Pencil size={16} />, onSelect: () => onEdit?.(), hidden: !onEdit },
    { label: 'Duplikovat', icon: <Copy size={16} />, onSelect: async () => { const c = await a.duplicate(record.id); afterDuplicate?.(c.id); } },
    record.archived
      ? { label: 'Obnovit z archivu', icon: <ArchiveRestore size={16} />, onSelect: () => a.restore(record) }
      : { label: 'Archivovat', icon: <Archive size={16} />, onSelect: () => a.archive(record) },
    { label: 'Smazat', icon: <Trash2 size={16} />, destructive: true, onSelect: async () => { if (await a.remove(record)) afterDelete?.(); } },
  ];
  return <Menu trigger={(p) => <IconButton label="Další akce" {...p}><MoreHorizontal size={20} /></IconButton>} items={items} />;
}

/** Tlačítko zpět, které funguje i při přímém otevření odkazu. */
export function useBack(fallback: string) {
  const nav = useNavigate();
  return () => (window.history.state?.idx > 0 ? nav(-1) : nav(fallback));
}

export interface SortOption { value: string; label: string }

export function ListToolbar({ query, onQuery, sort, onSort, sortOptions, showArchived, onShowArchived, children, placeholder }: {
  query: string; onQuery: (q: string) => void;
  sort?: string; onSort?: (s: string) => void; sortOptions?: SortOption[];
  showArchived?: boolean; onShowArchived?: (v: boolean) => void;
  children?: ReactNode; placeholder?: string;
}) {
  return (
    <div className="mb-4 space-y-2">
      <div className="flex items-center gap-2">
        <SearchField value={query} onChange={onQuery} className="flex-1" placeholder={placeholder} />
        {sortOptions && onSort && (
          <label className="relative flex max-w-[44%] items-center sm:max-w-none">
            <ArrowUpDown size={15} className="pointer-events-none absolute left-2.5 text-secondary" />
            <Select aria-label="Řazení" value={sort} onChange={(e) => onSort(e.target.value)} className="h-9 w-auto max-w-full truncate !py-0 pl-8 text-[14px]">
              {sortOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </label>
        )}
      </div>
      {(children || onShowArchived) && (
        <div className="flex flex-wrap items-center gap-2">
          {children}
          {onShowArchived && (
            <button type="button" onClick={() => onShowArchived(!showArchived)} aria-pressed={showArchived}
              className={`ml-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] transition ${showArchived ? 'bg-label text-surface' : 'bg-fill text-secondary hover:text-label'}`}>
              <Archive size={14} />Archiv
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function FilterSelect({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string }) {
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`h-8 w-auto max-w-[200px] !rounded-full !py-0 pl-3 text-[13px] ${value ? '!bg-accent-soft text-accent' : ''}`}>
      {children}
    </Select>
  );
}

export type Errors<T> = Partial<Record<keyof T | string, string>>;

/**
 * Formulář záznamu v modálním listu: validace, uložení do DB, koncept
 * (automatické ukládání rozepsaných změn do sessionStorage).
 */
export function EditorSheet<T extends BaseRecord>({ entity, open, onClose, initial, title, validate, children, onSaved, transform, size = 'md', allowDelete }: {
  entity: EntityName;
  open: boolean;
  onClose: () => void;
  initial: Partial<T>;
  title: string;
  validate: (v: Partial<T>) => Errors<T>;
  children: (v: Partial<T>, set: (patch: Partial<T>) => void, errors: Errors<T>) => ReactNode;
  onSaved?: (id: string) => void;
  transform?: (v: Partial<T>) => Partial<T>;
  size?: 'sm' | 'md' | 'lg';
  /** Zobrazí tlačítko Smazat (jen u existujícího záznamu). */
  allowDelete?: boolean;
}) {
  const draftKey = `${entity}:${initial.id ?? 'new'}`;
  const [{ start, restored }] = useState(() => {
    const d = loadDraft<Partial<T>>(draftKey);
    const usable = !!d && (!initial.updatedAt || (d as BaseRecord).updatedAt === initial.updatedAt) && JSON.stringify(d) !== JSON.stringify(initial);
    return { start: usable ? d! : initial, restored: usable };
  });
  const [value, setValue] = useState<Partial<T>>(start);
  const [errors, setErrors] = useState<Errors<T>>({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(restored);
  const toast = useToast();
  const confirm = useConfirm();
  const actions = useRecordActions(entity);
  useDraft(draftKey, value, open && dirty);

  const set = (patch: Partial<T>) => {
    setDirty(true);
    setValue((v) => ({ ...v, ...patch }));
    const keys = Object.keys(patch);
    if (keys.some((k) => errors[k])) setErrors((e) => { const n = { ...e }; keys.forEach((k) => delete n[k]); return n; });
  };

  const close = async () => {
    if (dirty && !(await confirm({ title: 'Zahodit změny?', message: 'Neuložené změny budou ztraceny.', confirmLabel: 'Zahodit', destructive: true }))) return;
    clearDraft(draftKey);
    onClose();
  };

  const save = async () => {
    const v = transform ? transform(value) : value;
    const errs = validate(v);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.show('Zkontrolujte zvýrazněná pole', 'warning');
      return;
    }
    setSaving(true);
    try {
      const id = await saveRecord<T>(entity, v as NewRecord<T>);
      clearDraft(draftKey);
      toast.show('Uloženo');
      onSaved?.(id);
      onClose();
    } catch (e) {
      toast.show('Uložení se nezdařilo: ' + (e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onClose={close} title={title} size={size}
      leading={<Button variant="plain" onClick={close}>Zrušit</Button>}
      trailing={<Button variant="plain" onClick={save} disabled={saving} className="font-semibold">{saving ? 'Ukládám…' : 'Uložit'}</Button>}>
      {restored && <p className="mb-4 rounded-[10px] bg-accent-soft px-3 py-2 text-[13px]">Obnoven rozpracovaný koncept.</p>}
      <form onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        {children(value, set, errors)}
        <button type="submit" className="hidden" />
        {allowDelete && initial.id && (
          <Button variant="danger" block className="mt-6" onClick={async () => {
            if (await actions.remove(initial as BaseRecord)) { clearDraft(draftKey); onClose(); }
          }}>Smazat</Button>
        )}
      </form>
    </Sheet>
  );
}
