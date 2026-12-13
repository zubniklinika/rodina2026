import type { Table } from 'dexie';
import { db } from './db';
import type { ActivityLog, BaseRecord, EntityName, ID } from './types';
import { nowIso, uid } from '../lib/id';

export const ENTITY_LABELS: Record<EntityName, string> = {
  members: 'Člen rodiny',
  transactions: 'Finanční záznam',
  recurring: 'Pravidelná platba',
  accounts: 'Účet',
  liabilities: 'Závazek',
  assets: 'Majetek',
  documents: 'Dokument',
  trips: 'Cesta',
  events: 'Termín',
  inbox: 'Centrální příjem',
  receipts: 'Účtenka',
  categories: 'Kategorie',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function table<T extends BaseRecord>(name: EntityName): Table<T, ID> {
  return db.table(name) as Table<T, ID>;
}

export function recordLabel(r: Record<string, unknown>): string {
  const v = r.title ?? r.name ?? [r.firstName, r.lastName].filter(Boolean).join(' ');
  return String(v || 'Bez názvu');
}

export async function log(action: ActivityLog['action'], entity: string, label: string, entityId?: ID) {
  try {
    await db.activity.add({ ts: nowIso(), action, entity, entityId, label });
    // Historie se drží rozumně krátká.
    const count = await db.activity.count();
    if (count > 1000) {
      const old = await db.activity.orderBy('id').limit(count - 1000).primaryKeys();
      await db.activity.bulkDelete(old);
    }
  } catch {
    /* log nesmí shodit hlavní operaci */
  }
}

export type NewRecord<T extends BaseRecord> = Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'archived'> & Partial<Pick<T, 'id' | 'archived'>>;

export async function createRecord<T extends BaseRecord>(name: EntityName, data: NewRecord<T>): Promise<T> {
  const t = nowIso();
  const rec = { archived: 0, ...data, id: data.id ?? uid(), createdAt: t, updatedAt: t } as T;
  await db.transaction('rw', db.table(name), db.activity, async () => {
    await table<T>(name).add(rec);
    await log('create', name, recordLabel(rec as never), rec.id);
  });
  return rec;
}

export async function updateRecord<T extends BaseRecord>(name: EntityName, id: ID, changes: Partial<T>): Promise<void> {
  await db.transaction('rw', db.table(name), db.activity, async () => {
    const existing = await table<T>(name).get(id);
    if (!existing) throw new Error('Záznam nebyl nalezen.');
    const next = { ...existing, ...changes, id, createdAt: existing.createdAt, updatedAt: nowIso() } as T;
    await table<T>(name).put(next);
    await log('update', name, recordLabel(next as never), id);
  });
}

export async function saveRecord<T extends BaseRecord>(name: EntityName, data: NewRecord<T> & { id?: ID }): Promise<ID> {
  if (data.id && (await table<T>(name).get(data.id))) {
    await updateRecord<T>(name, data.id, data as Partial<T>);
    return data.id;
  }
  const rec = await createRecord<T>(name, data);
  return rec.id;
}

export async function duplicateRecord<T extends BaseRecord>(name: EntityName, id: ID): Promise<T> {
  const src = await table<T>(name).get(id);
  if (!src) throw new Error('Záznam nebyl nalezen.');
  const copy = structuredClone(src) as unknown as Record<string, unknown> & BaseRecord;
  const t = nowIso();
  copy.id = uid();
  copy.createdAt = t;
  copy.updatedAt = t;
  copy.archived = 0;
  if (typeof copy.title === 'string') copy.title = `${copy.title} (kopie)`;
  else if (typeof copy.name === 'string') copy.name = `${copy.name} (kopie)`;
  else if (typeof copy.firstName === 'string') copy.firstName = `${copy.firstName} (kopie)`;
  // Vnořené položky (rezervace, itinerář…) dostanou nová ID.
  for (const key of ['bookings', 'itinerary', 'expenses', 'contacts', 'valuations', 'items', 'tolls', 'checklist']) {
    const arr = copy[key];
    if (Array.isArray(arr)) copy[key] = arr.map((x) => ({ ...x, id: uid() }));
  }
  await db.transaction('rw', db.table(name), db.activity, async () => {
    await table<T>(name).add(copy as unknown as T);
    await log('duplicate', name, recordLabel(copy), copy.id);
  });
  return copy as unknown as T;
}

export async function archiveRecord(name: EntityName, id: ID, archived: boolean) {
  await db.transaction('rw', db.table(name), db.activity, async () => {
    const r = await table(name).get(id);
    if (!r) return;
    await table(name).update(id, { archived: archived ? 1 : 0, updatedAt: nowIso() } as never);
    await log(archived ? 'archive' : 'restore', name, recordLabel(r as never), id);
  });
}

/** Definitivní smazání. Soubory, na které už nic neodkazuje, se odstraní také. */
export async function deleteRecord(name: EntityName, id: ID) {
  const r = await table(name).get(id);
  if (!r) return;
  const refs = fileRefsOf(name, r as never);
  const names = Array.from(new Set([name, 'activity', 'transactions', 'recurring', 'trips', 'events', 'categories', 'documents', 'assets', 'receipts']));
  await db.transaction('rw', names, async () => {
    await table(name).delete(id);
    await log('delete', name, recordLabel(r as never), id);
    await cleanupReferences(name, id);
  });
  await deleteFilesIfUnreferenced(refs);
}

/** Odstraní odkazy na smazaný záznam z ostatních tabulek. */
async function cleanupReferences(name: EntityName, id: ID) {
  if (name === 'members') {
    await db.transactions.where('memberId').equals(id).modify({ memberId: null });
    await db.recurring.where('memberId').equals(id).modify({ memberId: null });
    await db.events.where('memberId').equals(id).modify({ memberId: null });
    await db.receipts.where('memberId').equals(id).modify({ memberId: null });
    await db.documents.where('memberIds').equals(id).modify((d) => { d.memberIds = d.memberIds.filter((m) => m !== id); });
    await db.trips.where('memberIds').equals(id).modify((t) => { t.memberIds = t.memberIds.filter((m) => m !== id); });
    await db.assets.toCollection().modify((a) => {
      if (a.ownerIds.includes(id)) a.ownerIds = a.ownerIds.filter((m) => m !== id);
      if (a.ownerShares && id in a.ownerShares) delete a.ownerShares[id];
    });
  }
  if (name === 'categories') {
    await db.transactions.where('categoryId').equals(id).modify({ categoryId: null });
    await db.recurring.where('categoryId').equals(id).modify({ categoryId: null });
    await db.documents.where('categoryId').equals(id).modify({ categoryId: null });
    await db.assets.where('categoryId').equals(id).modify({ categoryId: null });
    await db.receipts.toCollection().modify((r) => {
      if (r.categoryId === id) r.categoryId = null;
      r.items?.forEach((it) => { if (it.categoryId === id) it.categoryId = null; });
    });
    await db.categories.where('parentId').equals(id).modify({ parentId: null });
  }
  if (name === 'accounts') {
    await db.transactions.where('accountId').equals(id).modify({ accountId: null });
    await db.recurring.where('accountId').equals(id).modify({ accountId: null });
  }
  if (name === 'transactions') {
    await db.receipts.toCollection().modify((r) => { if (r.transactionId === id) r.transactionId = null; });
  }
  if (name === 'assets') {
    await db.receipts.toCollection().modify((r) => { if (r.assetId === id) r.assetId = null; });
  }
  if (name === 'recurring') {
    await db.transactions.where('recurringId').equals(id).modify({ recurringId: null });
  }
}

/** Vrátí všechna ID souborů, na která záznam odkazuje. */
export function fileRefsOf(_name: EntityName | string, r: Record<string, unknown>): ID[] {
  const out: ID[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string' && v) out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => typeof x === 'string' && out.push(x));
  };
  push(r.attachments);
  push(r.photoIds);
  push(r.photoId);
  if (Array.isArray(r.bookings)) for (const b of r.bookings as { attachments?: ID[] }[]) push(b.attachments);
  return out;
}

const FILE_TABLES: EntityName[] = ['members', 'transactions', 'recurring', 'accounts', 'liabilities', 'assets', 'documents', 'trips', 'inbox', 'receipts'];

export async function allReferencedFileIds(): Promise<Set<ID>> {
  const set = new Set<ID>();
  for (const t of FILE_TABLES) {
    await db.table(t).each((r) => fileRefsOf(t, r).forEach((id) => set.add(id)));
  }
  return set;
}

export async function deleteFilesIfUnreferenced(ids: ID[]) {
  if (!ids.length) return;
  const used = await allReferencedFileIds();
  const toDelete = ids.filter((id) => !used.has(id));
  if (!toDelete.length) return;
  await db.transaction('rw', db.files, db.fileData, async () => {
    await db.files.bulkDelete(toDelete);
    await db.fileData.bulkDelete(toDelete);
  });
}

/** Úklid souborů bez odkazu (např. po přerušeném nahrávání). */
export async function garbageCollectFiles(): Promise<number> {
  const used = await allReferencedFileIds();
  const all = await db.files.toCollection().primaryKeys();
  const orphan = all.filter((id) => !used.has(id));
  if (orphan.length) {
    await db.transaction('rw', db.files, db.fileData, async () => {
      await db.files.bulkDelete(orphan);
      await db.fileData.bulkDelete(orphan);
    });
  }
  return orphan.length;
}

/** Aktualizace záznamu + úklid souborů, které po změně nikdo nepoužívá. */
export async function updateWithFiles<T extends BaseRecord>(name: EntityName, id: ID, changes: Partial<T>) {
  const before = await table<T>(name).get(id);
  await updateRecord<T>(name, id, changes);
  const after = await table<T>(name).get(id);
  if (!before || !after) return;
  const keep = new Set(fileRefsOf(name, after as never));
  const removed = fileRefsOf(name, before as never).filter((f) => !keep.has(f));
  await deleteFilesIfUnreferenced(removed);
}
