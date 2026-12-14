import { strToU8, strFromU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { db, DATA_TABLES, resetSyncProgress, SCHEMA_VERSION, type DataTable } from '../db/db';
import { receiptCategories } from '../db/seed';
import type { FileMeta } from '../db/types';
import { allReferencedFileIds, log } from '../db/repo';
import { nowIso } from './id';
import { sanitizeFileName, sha256Hex } from './files';

declare const __APP_VERSION__: string;
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export const BACKUP_FORMAT = 'rodina-backup';
export const BACKUP_FORMAT_VERSION = 1;
const ENC_FORMAT = 'rodina-encrypted-backup';
const PBKDF2_ITERATIONS = 310_000;

export interface ManifestFile { id: string; path: string; name: string; type: string; size: number; sha256: string }

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  app: 'RODINA';
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  counts: Record<string, number>;
  totalFiles: number;
  totalFileBytes: number;
  data: { path: 'data.json'; size: number; sha256: string };
  files: ManifestFile[];
}

export type BackupData = Record<DataTable, Record<string, unknown>[]>;

export interface ExportOptions {
  includeFiles?: boolean;
  password?: string;
  onProgress?: (msg: string) => void;
}

export interface ExportResult { blob: Blob; fileName: string; manifest: BackupManifest }

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}

/** Export celé databáze včetně příloh do ZIP (volitelně šifrovaného). */
export async function exportBackup(opts: ExportOptions = {}): Promise<ExportResult> {
  const { includeFiles = true, password, onProgress } = opts;
  onProgress?.('Načítám databázi…');

  // Konzistentní snímek všech tabulek v jedné transakci.
  const data = {} as BackupData;
  await db.transaction('r', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) data[t] = await db.table(t).toArray();
  });

  const zip: Zippable = {};
  const files: ManifestFile[] = [];
  let totalFileBytes = 0;

  if (includeFiles) {
    const metas = data.files as unknown as FileMeta[];
    let i = 0;
    for (const meta of metas) {
      i++;
      if (i % 10 === 0) onProgress?.(`Přidávám přílohy ${i}/${metas.length}…`);
      const rec = await db.fileData.get(meta.id);
      if (!rec) continue; // chybějící obsah – zachytí kontrola integrity
      const bytes = new Uint8Array(await rec.blob.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      const path = `files/${meta.id}__${sanitizeFileName(meta.name)}`;
      zip[path] = [bytes, { level: 0 }];
      files.push({ id: meta.id, path, name: meta.name, type: meta.type, size: bytes.byteLength, sha256 });
      totalFileBytes += bytes.byteLength;
    }
  }

  onProgress?.('Vytvářím archiv…');
  const dataBytes = strToU8(JSON.stringify({ schemaVersion: SCHEMA_VERSION, tables: data }));
  const counts: Record<string, number> = {};
  for (const t of DATA_TABLES) counts[t] = data[t].length;

  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    app: 'RODINA',
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    counts,
    totalFiles: files.length,
    totalFileBytes,
    data: { path: 'data.json', size: dataBytes.byteLength, sha256: await sha256Hex(dataBytes) },
    files,
  };
  zip['data.json'] = [dataBytes, { level: 6 }];
  zip['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];
  zip['README.txt'] = [strToU8(
    `Záloha aplikace RODINA\nVytvořeno: ${manifest.exportedAt}\nVerze aplikace: ${APP_VERSION}, verze schématu: ${SCHEMA_VERSION}\n` +
    `Obnovení: RODINA → Nastavení → Záloha a obnovení → Importovat zálohu.\n`), { level: 6 }];

  let out: Uint8Array = zipSync(zip);
  let fileName = `rodina-zaloha-${stamp()}.zip`;

  if (password) {
    onProgress?.('Šifruji zálohu…');
    out = await encryptZip(out, password, manifest);
    fileName = `rodina-zaloha-${stamp()}-sifrovana.zip`;
  }

  await db.settings.put({ key: 'lastBackupAt', value: manifest.exportedAt });
  await log('export', 'backup', `Záloha ${includeFiles ? 's přílohami' : 'bez příloh'}${password ? ' (šifrovaná)' : ''}`);
  return { blob: new Blob([out as BlobPart], { type: 'application/zip' }), fileName, manifest };
}

// ---------- Šifrování (Web Crypto: PBKDF2 + AES-GCM 256) ----------

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey('raw', strToU8(password) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function encryptZip(inner: Uint8Array, password: string, manifest: BackupManifest): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, inner as BufferSource));
  const header = {
    format: ENC_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt: b64(salt) },
    cipher: { name: 'AES-GCM', length: 256, iv: b64(iv) },
    exportedAt: manifest.exportedAt,
    appVersion: manifest.appVersion,
    schemaVersion: manifest.schemaVersion,
  };
  return zipSync({
    'rodina-encrypted.json': [strToU8(JSON.stringify(header, null, 2)), { level: 6 }],
    'payload.bin': [cipher, { level: 0 }],
  });
}

async function decryptPayload(entries: Record<string, Uint8Array>, password: string): Promise<Uint8Array> {
  const header = JSON.parse(strFromU8(entries['rodina-encrypted.json']));
  if (header.format !== ENC_FORMAT) throw new BackupError('Neznámý formát šifrované zálohy.');
  const key = await deriveKey(password, unb64(header.kdf.salt), header.kdf.iterations);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(header.cipher.iv) as BufferSource }, key, entries['payload.bin'] as BufferSource);
    return new Uint8Array(plain);
  } catch {
    throw new BackupError('Nesprávné heslo nebo poškozená záloha.', 'bad-password');
  }
}

// ---------- Import ----------

export class BackupError extends Error {
  constructor(message: string, public code?: 'needs-password' | 'bad-password' | 'invalid' | 'newer-version') {
    super(message);
  }
}

export interface BackupPreview {
  manifest: BackupManifest;
  data: BackupData;
  fileBlobs: Map<string, Uint8Array>;
  problems: string[];
  encrypted: boolean;
}

function safeUnzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new BackupError('Soubor není platný ZIP archiv.', 'invalid');
  }
}

/** Načte a ověří zálohu. Nic nezapisuje do databáze. */
export async function readBackup(input: Blob | Uint8Array, password?: string): Promise<BackupPreview> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(await input.arrayBuffer());
  let entries = safeUnzip(bytes);
  let encrypted = false;

  if (entries['rodina-encrypted.json']) {
    encrypted = true;
    if (!password) throw new BackupError('Záloha je zašifrovaná. Zadejte heslo.', 'needs-password');
    entries = safeUnzip(await decryptPayload(entries, password));
  }

  if (!entries['manifest.json'] || !entries['data.json']) {
    throw new BackupError('Archiv neobsahuje zálohu aplikace RODINA (chybí manifest.json nebo data.json).', 'invalid');
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(strFromU8(entries['manifest.json']));
  } catch {
    throw new BackupError('Manifest zálohy je poškozený.', 'invalid');
  }
  if (manifest.format !== BACKUP_FORMAT || manifest.app !== 'RODINA') throw new BackupError('Tato záloha nepatří aplikaci RODINA.', 'invalid');
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION || manifest.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError(`Záloha pochází z novější verze aplikace (schéma ${manifest.schemaVersion}). Nejprve aktualizujte aplikaci.`, 'newer-version');
  }

  const problems: string[] = [];
  const dataBytes = entries['data.json'];
  if ((await sha256Hex(dataBytes)) !== manifest.data.sha256) {
    throw new BackupError('Kontrolní součet databáze nesouhlasí – záloha je poškozená.', 'invalid');
  }

  let parsed: { schemaVersion: number; tables: BackupData };
  try {
    parsed = JSON.parse(strFromU8(dataBytes));
  } catch {
    throw new BackupError('Data zálohy nelze přečíst.', 'invalid');
  }
  const data = migrateBackup(parsed.tables, parsed.schemaVersion ?? manifest.schemaVersion);
  validateData(data, problems);

  const fileBlobs = new Map<string, Uint8Array>();
  for (const f of manifest.files ?? []) {
    const content = entries[f.path];
    if (!content) {
      problems.push(`Chybí soubor ${f.name}.`);
      continue;
    }
    if ((await sha256Hex(content)) !== f.sha256) {
      problems.push(`Soubor ${f.name} má nesprávný kontrolní součet (poškozený).`);
      continue;
    }
    fileBlobs.set(f.id, content);
  }

  for (const t of DATA_TABLES) {
    const expected = manifest.counts?.[t];
    const raw = parsed.tables?.[t];
    if (expected !== undefined && Array.isArray(raw) && expected !== raw.length) problems.push(`Nesouhlasí počet záznamů v tabulce ${t}.`);
  }

  return { manifest, data, fileBlobs, problems, encrypted };
}

/** Migrace dat zálohy ze starší verze schématu na aktuální. */
export function migrateBackup(tables: Partial<BackupData>, fromVersion: number): BackupData {
  const out = {} as BackupData;
  for (const t of DATA_TABLES) out[t] = Array.isArray(tables[t]) ? [...(tables[t] as Record<string, unknown>[])] : [];
  // Verze 1 → 2: přibyly účtenky (tabulka receipts je ve starší záloze prázdná) a jejich výchozí kategorie.
  if (fromVersion < 2) {
    const have = new Set(out.categories.map((c) => c.id));
    for (const c of receiptCategories()) if (!have.has(c.id)) out.categories.push(c as unknown as Record<string, unknown>);
  }
  return out;
}

function validateData(data: BackupData, problems: string[]) {
  for (const t of DATA_TABLES) {
    const key = t === 'settings' ? 'key' : 'id';
    if (t === 'activity') continue;
    const bad = data[t].filter((r) => !r || typeof r !== 'object' || r[key] === undefined || r[key] === null);
    if (bad.length) {
      problems.push(`Tabulka ${t}: ${bad.length} neplatných záznamů bude vynecháno.`);
      data[t] = data[t].filter((r) => !bad.includes(r));
    }
  }
}

export type RestoreMode = 'replace' | 'merge';

/**
 * Zapíše zálohu do databáze v jediné transakci.
 * Při chybě se transakce zruší a původní data zůstanou nedotčena.
 */
export async function restoreBackup(preview: BackupPreview, mode: RestoreMode = 'replace') {
  const { data, fileBlobs, manifest } = preview;
  const fileMeta = new Map((manifest.files ?? []).map((f) => [f.id, f]));
  const tables = [...DATA_TABLES.map((t) => db.table(t)), db.fileData];

  await db.transaction('rw', tables, async () => {
    if (mode === 'replace') {
      for (const t of tables) await t.clear();
    }
    for (const t of DATA_TABLES) {
      let rows = data[t];
      if (t === 'activity' && mode === 'merge') continue;
      if (t === 'files') rows = rows.filter((r) => fileBlobs.has(String(r.id)));
      if (rows.length) await db.table(t).bulkPut(rows);
    }
    const blobs = [...fileBlobs.entries()].map(([id, bytes]) => ({
      id,
      blob: new Blob([bytes as BlobPart], { type: fileMeta.get(id)?.type || 'application/octet-stream' }),
    }));
    // Po dávkách, aby se nezahltila paměť.
    for (let i = 0; i < blobs.length; i += 50) await db.fileData.bulkPut(blobs.slice(i, i + 50));
  });
  // Po obnovení se synchronizace znovu jen sloučí se serverem (žádné hromadné mazání).
  await resetSyncProgress();
  // Datum poslední zálohy: obnovená data pocházejí ze zálohy, takže záloha existuje.
  const last = (await db.settings.get('lastBackupAt'))?.value as string | undefined;
  if (!last || last < manifest.exportedAt) await db.settings.put({ key: 'lastBackupAt', value: manifest.exportedAt });
  await log('import', 'backup', `Obnovení zálohy z ${new Date(manifest.exportedAt).toLocaleString('cs-CZ')} (${mode === 'replace' ? 'nahrazení' : 'sloučení'})`);
}

// ---------- Kontrola integrity ----------

export interface IntegrityReport {
  ok: boolean;
  checkedAt: string;
  counts: Record<string, number>;
  missingFileData: string[];
  orphanFileData: string[];
  missingReferencedFiles: string[];
  unreferencedFiles: string[];
  brokenCategoryRefs: number;
  brokenMemberRefs: number;
  checksumMismatch: string[];
}

export async function checkIntegrity(verifyChecksums = false): Promise<IntegrityReport> {
  const counts: Record<string, number> = {};
  for (const t of DATA_TABLES) counts[t] = await db.table(t).count();

  const metaIds = new Set(await db.files.toCollection().primaryKeys());
  const dataIds = new Set(await db.fileData.toCollection().primaryKeys());
  const referenced = await allReferencedFileIds();

  const missingFileData = [...metaIds].filter((id) => !dataIds.has(id));
  const orphanFileData = [...dataIds].filter((id) => !metaIds.has(id));
  const missingReferencedFiles = [...referenced].filter((id) => !metaIds.has(id));
  const unreferencedFiles = [...metaIds].filter((id) => !referenced.has(id));

  const catIds = new Set(await db.categories.toCollection().primaryKeys());
  const memberIds = new Set(await db.members.toCollection().primaryKeys());
  let brokenCategoryRefs = 0;
  let brokenMemberRefs = 0;
  for (const t of ['transactions', 'recurring', 'documents', 'assets'] as const) {
    await db.table(t).each((r) => { if (r.categoryId && !catIds.has(r.categoryId)) brokenCategoryRefs++; });
  }
  for (const t of ['transactions', 'recurring', 'events'] as const) {
    await db.table(t).each((r) => { if (r.memberId && !memberIds.has(r.memberId)) brokenMemberRefs++; });
  }

  const checksumMismatch: string[] = [];
  if (verifyChecksums) {
    for (const meta of await db.files.toArray()) {
      if (!meta.sha256) continue;
      const blob = (await db.fileData.get(meta.id))?.blob;
      if (blob && (await sha256Hex(blob)) !== meta.sha256) checksumMismatch.push(meta.id);
    }
  }

  const ok = !missingFileData.length && !orphanFileData.length && !missingReferencedFiles.length && !brokenCategoryRefs && !brokenMemberRefs && !checksumMismatch.length;
  return { ok, checkedAt: nowIso(), counts, missingFileData, orphanFileData, missingReferencedFiles, unreferencedFiles, brokenCategoryRefs, brokenMemberRefs, checksumMismatch };
}

/** Opraví bezpečně opravitelné problémy (nikdy nemaže uživatelské záznamy). */
export async function repairIntegrity(report: IntegrityReport) {
  const catIds = new Set(await db.categories.toCollection().primaryKeys());
  const memberIds = new Set(await db.members.toCollection().primaryKeys());
  await db.transaction('rw', [db.files, db.fileData, db.transactions, db.recurring, db.documents, db.assets, db.events], async () => {
    await db.fileData.bulkDelete(report.orphanFileData);
    await db.files.bulkDelete(report.missingFileData);
    for (const t of [db.transactions, db.recurring, db.documents, db.assets]) {
      await (t as typeof db.transactions).toCollection().modify((r) => { if (r.categoryId && !catIds.has(r.categoryId)) r.categoryId = null; });
    }
    for (const t of [db.transactions, db.recurring, db.events]) {
      await (t as typeof db.transactions).toCollection().modify((r) => { if (r.memberId && !memberIds.has(r.memberId)) r.memberId = null; });
    }
  });
}
