import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  Account, ActivityLog, Asset, Category, DocumentRecord, EventRecord, FileData, FileMeta,
  InboxItem, Liability, Member, Receipt, RecurringPayment, Setting, Transaction, Trip,
} from './types';
import { defaultCategories, receiptCategories } from './seed';

/**
 * Verze schématu databáze. Při každé změně schématu:
 *  1. zvyš SCHEMA_VERSION,
 *  2. přidej nový `this.version(n).stores(...)` s `.upgrade()` migrací,
 *  3. přidej migraci záloh do `migrateBackup()` v lib/backup.ts.
 * Existující data se nikdy nemažou – Dexie provádí upgrade nad stávající DB.
 */
export const SCHEMA_VERSION = 3;
export const DB_NAME = 'rodina';

export class RodinaDB extends Dexie {
  members!: EntityTable<Member, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  recurring!: EntityTable<RecurringPayment, 'id'>;
  accounts!: EntityTable<Account, 'id'>;
  liabilities!: EntityTable<Liability, 'id'>;
  assets!: EntityTable<Asset, 'id'>;
  documents!: EntityTable<DocumentRecord, 'id'>;
  trips!: EntityTable<Trip, 'id'>;
  events!: EntityTable<EventRecord, 'id'>;
  inbox!: EntityTable<InboxItem, 'id'>;
  receipts!: EntityTable<Receipt, 'id'>;
  files!: EntityTable<FileMeta, 'id'>;
  fileData!: EntityTable<FileData, 'id'>;
  activity!: Table<ActivityLog, number>;
  settings!: EntityTable<Setting, 'key'>;
  syncState!: Table<SyncStateRow, string>;
  syncMeta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      members: 'id, lastName, archived, updatedAt',
      categories: 'id, scope, parentId, archived, order',
      transactions: 'id, date, direction, categoryId, memberId, accountId, recurringId, archived, updatedAt',
      recurring: 'id, nextDate, direction, categoryId, memberId, active, archived',
      accounts: 'id, type, archived',
      liabilities: 'id, type, archived',
      assets: 'id, type, categoryId, archived, updatedAt',
      documents: 'id, categoryId, expiryDate, archived, updatedAt, createdAt, *memberIds',
      trips: 'id, startDate, endDate, archived, *memberIds',
      events: 'id, date, memberId, archived',
      inbox: 'id, status, createdAt, archived',
      files: 'id, createdAt',
      fileData: 'id',
      activity: '++id, ts, entity',
      settings: 'key',
    });

    // Verze 2: účtenky. Stávající data zůstávají, jen přibude tabulka a výchozí kategorie účtenek.
    this.version(2).stores({
      receipts: 'id, date, folder, categoryId, memberId, warrantyUntil, archived, updatedAt',
    }).upgrade(async (tx) => {
      const cats = tx.table('categories');
      for (const c of receiptCategories()) if (!(await cats.get(c.id))) await cats.add(c);
    });

    // Verze 3: synchronizace. Přibudou jen pomocné tabulky stavu synchronizace, data se nemění.
    this.version(3).stores({
      syncState: 'k',
      syncMeta: 'key',
    });

    // Výchozí data při prvním vytvoření databáze.
    this.on('populate', (tx) => {
      tx.table('categories').bulkAdd(defaultCategories());
    });
  }
}

/** Stav synchronizace jednoho záznamu: otisk a čas poslední shodné verze se serverem. */
export interface SyncStateRow { k: string; h: string; ts: string }

export const db = new RodinaDB();

/**
 * Zapomene, co už bylo se serverem sladěno (např. po obnovení zálohy). Příští synchronizace
 * pak data jen sloučí – nic nemaže na serveru ani v zařízení.
 */
export async function resetSyncProgress(target: RodinaDB = db) {
  await target.transaction('rw', target.syncState, target.syncMeta, async () => {
    await target.syncState.clear();
    await target.syncMeta.delete('lastSeq');
  });
}

/** Tabulky s uživatelskými daty, které se zálohují (kromě binárních dat souborů). */
export const DATA_TABLES = [
  'members', 'categories', 'transactions', 'recurring', 'accounts', 'liabilities',
  'assets', 'documents', 'trips', 'events', 'inbox', 'receipts', 'files', 'activity', 'settings',
] as const;
export type DataTable = (typeof DATA_TABLES)[number];
