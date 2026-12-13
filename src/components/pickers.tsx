import { clsx } from 'clsx';
import { Check, Settings2 } from 'lucide-react';
import { useState } from 'react';
import type { Category, CategoryScope, CustomFieldDef, ID, Member } from '../db/types';
import { useCategories, useCustomFields, useFileUrl, useMembers } from '../lib/hooks';
import { date as fmtDate } from '../lib/format';
import { Avatar, Field, FormGrid, Input, KV, Select } from '../ui';
import { CategoryManager } from './CategoryManager';
import type { CustomFieldEntity } from '../db/types';

export function memberName(m?: Member | null) {
  if (!m) return '';
  return m.nickname || `${m.firstName} ${m.lastName}`.trim();
}

export function MemberAvatar({ member, size = 32 }: { member?: Member | null; size?: number }) {
  const url = useFileUrl(member?.photoId);
  if (!member) return null;
  return <Avatar name={`${member.firstName} ${member.lastName}`} color={member.color} src={url} size={size} />;
}

export function MemberStack({ members, max = 4, size = 26 }: { members: (Member | undefined)[]; max?: number; size?: number }) {
  const list = members.filter(Boolean) as Member[];
  return (
    <span className="inline-flex items-center -space-x-1.5">
      {list.slice(0, max).map((m) => <span key={m.id} className="rounded-full ring-2 ring-surface"><MemberAvatar member={m} size={size} /></span>)}
      {list.length > max && <span className="flex items-center justify-center rounded-full bg-fill text-[11px] text-secondary ring-2 ring-surface" style={{ width: size, height: size }}>+{list.length - max}</span>}
    </span>
  );
}

/** Výběr více členů rodiny (čipy). */
export function MemberPicker({ value, onChange, label = 'Členové rodiny' }: { value: ID[]; onChange: (ids: ID[]) => void; label?: string }) {
  const members = useMembers();
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block px-1 text-[13px] font-medium text-secondary">{label}</span>
      {members.length === 0 ? (
        <p className="px-1 text-[14px] text-tertiary">Nejprve přidejte členy rodiny v sekci Členové rodiny.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = value.includes(m.id);
            return (
              <button key={m.id} type="button" aria-pressed={on}
                onClick={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}
                className={clsx('flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[14px] transition', on ? 'bg-accent text-white' : 'bg-fill text-label hover:bg-fill/70')}>
                <MemberAvatar member={m} size={24} />
                {memberName(m)}
                {on && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MemberSelect({ value, onChange, label = 'Člen rodiny', emptyLabel = 'Celá rodina' }: { value?: ID | null; onChange: (id: ID | null) => void; label?: string; emptyLabel?: string }) {
  const members = useMembers();
  return (
    <Field label={label}>
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{emptyLabel}</option>
        {members.map((m) => <option key={m.id} value={m.id}>{memberName(m)}</option>)}
      </Select>
    </Field>
  );
}

/** Seřadí kategorie do stromu (rodič → podkategorie) s úrovní zanoření. */
export function categoryTree(cats: Category[]): { cat: Category; depth: number }[] {
  const byParent = new Map<string, Category[]>();
  const ids = new Set(cats.map((c) => c.id));
  for (const c of cats) {
    const p = c.parentId && ids.has(c.parentId) ? c.parentId : '_root';
    byParent.set(p, [...(byParent.get(p) ?? []), c]);
  }
  const out: { cat: Category; depth: number }[] = [];
  const walk = (p: string, depth: number, seen: Set<string>) => {
    for (const c of byParent.get(p) ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ cat: c, depth });
      walk(c.id, depth + 1, seen);
    }
  };
  walk('_root', 0, new Set());
  return out;
}

export function categoryPath(id: ID | null | undefined, map: Map<ID, Category>): string {
  const parts: string[] = [];
  let cur = id ? map.get(id) : undefined;
  let guard = 0;
  while (cur && guard++ < 10) {
    parts.unshift(cur.name);
    cur = cur.parentId ? map.get(cur.parentId) : undefined;
  }
  return parts.join(' / ');
}

export function CategorySelect({ scope, value, onChange, label = 'Kategorie', direction, emptyLabel = 'Bez kategorie', manage = true }: {
  scope: CategoryScope; value?: ID | null; onChange: (id: ID | null) => void; label?: string; direction?: 'income' | 'expense'; emptyLabel?: string; manage?: boolean;
}) {
  const cats = useCategories(scope);
  const [managing, setManaging] = useState(false);
  const filtered = direction ? cats.filter((c) => !c.direction || c.direction === 'both' || c.direction === direction) : cats;
  return (
    <>
      <Field label={
        <span className="flex items-center justify-between">
          {label}
          {manage && <button type="button" onClick={(e) => { e.preventDefault(); setManaging(true); }} className="flex items-center gap-1 text-[12px] font-normal text-accent"><Settings2 size={12} />Upravit</button>}
        </span>
      }>
        <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{emptyLabel}</option>
          {categoryTree(filtered).map(({ cat, depth }) => (
            <option key={cat.id} value={cat.id}>{'   '.repeat(depth) + (depth ? '↳ ' : '') + cat.name}</option>
          ))}
        </Select>
      </Field>
      {manage && <CategoryManager scope={scope} open={managing} onClose={() => setManaging(false)} />}
    </>
  );
}

/** Vstupní pole pro vlastní pole definovaná v nastavení. */
export function CustomFieldInputs({ entity, value, onChange }: { entity: CustomFieldEntity; value: Record<string, string | number | null> | undefined; onChange: (v: Record<string, string | number | null>) => void }) {
  const defs = useCustomFields(entity);
  if (!defs.length) return null;
  const v = value ?? {};
  return (
    <FormGrid>
      {defs.map((d: CustomFieldDef) => (
        <Field key={d.id} label={d.label}>
          <Input
            type={d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text'}
            value={v[d.id] ?? ''}
            onChange={(e) => onChange({ ...v, [d.id]: d.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value })}
          />
        </Field>
      ))}
    </FormGrid>
  );
}

export function CustomFieldRows({ entity, value }: { entity: CustomFieldEntity; value?: Record<string, string | number | null> }) {
  const defs = useCustomFields(entity);
  const rows = defs.filter((d) => value?.[d.id] !== undefined && value?.[d.id] !== '' && value?.[d.id] !== null);
  return (
    <>
      {rows.map((d) => (
        <KV key={d.id} label={d.label}>{d.type === 'date' ? fmtDate(String(value![d.id])) : String(value![d.id])}</KV>
      ))}
    </>
  );
}
