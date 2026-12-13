import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Category, CategoryScope, CustomFieldDef, CustomFieldEntity, ID, Member } from '../db/types';

export function useMembers(includeArchived = false): Member[] {
  return useLiveQuery(async () => {
    const all = await db.members.toArray();
    return all.filter((m) => includeArchived || !m.archived).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  }, [includeArchived]) ?? [];
}

export function useMemberMap(): Map<ID, Member> {
  const members = useMembers(true);
  return useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
}

export function useCategories(scope: CategoryScope): Category[] {
  return useLiveQuery(async () => (await db.categories.where('scope').equals(scope).toArray()).filter((c) => !c.archived).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'cs')), [scope]) ?? [];
}

export function useCategoryMap(scope?: CategoryScope): Map<ID, Category> {
  const cats = useLiveQuery(() => (scope ? db.categories.where('scope').equals(scope).toArray() : db.categories.toArray()), [scope]) ?? [];
  return useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats]);
}

export function useSetting<T>(key: string, fallback: T): [T, (v: T) => Promise<void>] {
  const row = useLiveQuery(() => db.settings.get(key), [key]);
  const value = (row?.value as T) ?? fallback;
  const set = async (v: T) => { await db.settings.put({ key, value: v }); };
  return [value, set];
}

export type CustomFieldsSetting = Partial<Record<CustomFieldEntity, CustomFieldDef[]>>;
export function useCustomFields(entity: CustomFieldEntity): CustomFieldDef[] {
  const [all] = useSetting<CustomFieldsSetting>('customFields', {});
  return all[entity] ?? [];
}

const urlCache = new Map<ID, { url: string; refs: number }>();

/** Object URL pro uložený soubor (s počítáním referencí a uvolněním). */
export function useFileUrl(id?: ID | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setUrl(null); return; }
    let cancelled = false;
    const cached = urlCache.get(id);
    if (cached) {
      cached.refs++;
      setUrl(cached.url);
    } else {
      db.fileData.get(id).then((rec) => {
        if (cancelled || !rec) return;
        const existing = urlCache.get(id);
        if (existing) { existing.refs++; setUrl(existing.url); return; }
        const u = URL.createObjectURL(rec.blob);
        urlCache.set(id, { url: u, refs: 1 });
        setUrl(u);
      });
    }
    return () => {
      cancelled = true;
      const c = urlCache.get(id);
      if (c && --c.refs <= 0) {
        const toRevoke = c.url;
        urlCache.delete(id);
        setTimeout(() => URL.revokeObjectURL(toRevoke), 1000);
      }
    };
  }, [id]);
  return url;
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/** Automatické ukládání rozpracovaného formuláře (koncept) do sessionStorage. */
export function useDraft<T>(key: string | null, value: T, enabled: boolean) {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!key || !enabled) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try { sessionStorage.setItem('draft:' + key, JSON.stringify(value)); } catch { /* plné úložiště */ }
    }, 400);
    return () => window.clearTimeout(timer.current);
  }, [key, value, enabled]);
}
export function loadDraft<T>(key: string): T | null {
  try {
    const s = sessionStorage.getItem('draft:' + key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
export function clearDraft(key: string) {
  try { sessionStorage.removeItem('draft:' + key); } catch { /* ignore */ }
}

/** Stav uložený v URL (?q=…) – přežije návrat zpět ze detailu. */
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = sessionStorage.getItem('ui:' + key);
      return s ? (JSON.parse(s) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try { sessionStorage.setItem('ui:' + key, JSON.stringify(nv)); } catch { /* ignore */ }
  };
  return [v, set];
}
