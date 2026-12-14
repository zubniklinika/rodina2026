/**
 * Šifrovaná synchronizace mezi zařízeními.
 *
 * Princip:
 *  - Každý záznam se v zařízení zašifruje (AES-GCM) a uloží na server jako neprůhledný text.
 *  - Změny se zjišťují porovnáním otisku záznamu s otiskem z poslední synchronizace,
 *    takže se zachytí cokoli – úpravy, import, opravy integrity.
 *  - Konflikty: vyhrává novější změna (updatedAt / čas zjištění změny).
 *  - Smazání se přenáší „náhrobkem“. Nové zařízení se se serverem vždy jen sloučí –
 *    nic, co v něm je, se nesmaže ani nepřepíše starší verzí.
 *  - Pojistka: pokud by synchronizace měla smazat velkou část dat, nesmaže nic a jen sloučí.
 */
import Dexie from 'dexie';
import { useSyncExternalStore } from 'react';
import { db, DATA_TABLES, resetSyncProgress, type SyncStateRow } from '../db/db';
import { nowIso } from '../lib/id';
import * as api from './api';
import { SyncError, type RemoteRow, type Session } from './api';
import { decryptBytes, decryptJson, deriveSyncKeys, encryptBytes, encryptJson, familyCodeCredentials, fingerprint, normalizeEmail, normalizeFamilyCode } from './crypto';

/** Tabulky, které se synchronizují. Historie aktivit zůstává v každém zařízení zvlášť. */
export const SYNC_TABLES = DATA_TABLES.filter((t) => t !== 'activity');
/** Nastavení, která patří jen konkrétnímu zařízení. */
const LOCAL_SETTINGS = new Set(['lastBackupAt', 'dashboard.layout', 'theme']);
const PAGE = 500;
const BATCH = 100;
const BLOB_PREFIX = 'blob';

interface Account { email: string; userId: string; authSecret: string; session: Session }

export type SyncPhase = 'loading' | 'off' | 'idle' | 'syncing' | 'error';
export interface SyncStatus { phase: SyncPhase; email?: string; lastAt?: string; message?: string; detail?: string }

// ---------- Stav pro UI ----------

let status: SyncStatus = { phase: 'loading' };
const listeners = new Set<() => void>();
function setStatus(s: Partial<SyncStatus>) {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);
}

// ---------- Uložené přihlášení (jen v tomto zařízení) ----------

async function meta<T>(key: string): Promise<T | undefined> {
  return (await db.syncMeta.get(key))?.value as T | undefined;
}
const setMeta = (key: string, value: unknown) => db.syncMeta.put({ key, value });

async function loadAccount(): Promise<{ account: Account; key: CryptoKey } | null> {
  const account = await meta<Account>('account');
  const key = await meta<CryptoKey>('key');
  return account && key ? { account, key } : null;
}

export async function initSync() {
  const a = await loadAccount();
  setStatus(a ? { phase: 'idle', email: a.account.email, lastAt: await meta<string>('lastSyncAt') } : { phase: 'off' });
  return !!a;
}

/** Přihlásí (nebo vytvoří) rodinný účet a hned spustí první synchronizaci. */
export async function connect(email: string, password: string, create: boolean) {
  const e = normalizeEmail(email);
  const { authSecret, key } = await deriveSyncKeys(e, password);
  const session = create ? await api.signUp(e, authSecret) : await api.signIn(e, authSecret);
  await db.transaction('rw', db.syncState, db.syncMeta, async () => {
    await db.syncState.clear();
    await db.syncMeta.clear();
    await setMeta('account', { email: e, userId: session.userId, authSecret, session } satisfies Account);
    await setMeta('key', key);
  });
  setStatus({ phase: 'idle', email: e, lastAt: undefined, message: undefined });
  return syncNow();
}

/** Připojí zařízení pomocí kódu rodiny. */
export async function connectWithCode(input: string) {
  const code = normalizeFamilyCode(input);
  if (!code) throw new SyncError('Kód nemá správný tvar – zkopírujte ho celý', 'auth');
  const { email, password } = await familyCodeCredentials(code);
  try {
    return await connect(email, password, false);
  } catch (e) {
    if ((e as SyncError).code === 'auth') throw new SyncError('Neplatný kód rodiny', 'auth');
    throw e;
  }
}

/** Odpojí toto zařízení. Data v zařízení i v cloudu zůstanou. */
export async function disconnect() {
  const a = await loadAccount();
  if (a) await api.signOut(a.account.session.accessToken);
  await db.transaction('rw', db.syncState, db.syncMeta, async () => {
    await db.syncState.clear();
    await db.syncMeta.clear();
  });
  setStatus({ phase: 'off', email: undefined, lastAt: undefined, message: undefined, detail: undefined });
}

async function validSession(account: Account): Promise<Session> {
  let s = account.session;
  if (s.expiresAt - Date.now() > 120_000) return s;
  try {
    s = await api.refresh(s.refreshToken);
  } catch (e) {
    if ((e as SyncError).code !== 'auth') throw e;
    s = await api.signIn(account.email, account.authSecret);
  }
  account.session = s;
  await setMeta('account', account);
  return s;
}

// ---------- Synchronizace ----------

let running: Promise<void> | null = null;
let again = false;

/** Spustí synchronizaci (souběžná volání se sloučí). */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await withLock(runOnce);
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function withLock(fn: () => Promise<void>) {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return fn();
  await locks.request('rodina-sync', fn);
}

const sk = (tbl: string, id: string) => `${tbl}:${id}`;
function splitKey(k: string) { const i = k.indexOf(':'); return { tbl: k.slice(0, i), id: k.slice(i + 1) }; }
const tableOf = (tbl: string) => db.table(tbl);
const idOf = (tbl: string, row: Record<string, unknown>) => String(tbl === 'settings' ? row.key : row.id);
const isSynced = (tbl: string, id: string) => (SYNC_TABLES as readonly string[]).includes(tbl) && !(tbl === 'settings' && LOCAL_SETTINGS.has(id));
const updatedAt = (row: unknown) => (row as { updatedAt?: string } | undefined)?.updatedAt;

async function runOnce() {
  const loaded = await loadAccount();
  if (!loaded) { setStatus({ phase: 'off' }); return; }
  const { account, key } = loaded;
  setStatus({ phase: 'syncing', message: undefined, detail: undefined });
  try {
    const session = await validSession(account);
    const token = session.accessToken;
    const states = new Map((await db.syncState.toArray()).map((s) => [s.k, s]));
    let received = 0, sent = 0;

    // 1) Stáhnout změny ze serveru.
    let last = (await meta<number>('lastSeq')) ?? 0;
    for (;;) {
      const rows = await api.pull(token, last, PAGE);
      if (!rows.length) break;
      received += await applyRemote(rows, key, states);
      last = rows[rows.length - 1].seq;
      await setMeta('lastSeq', last);
      if (rows.length < PAGE) break;
    }

    // 2) Najít místní změny.
    const changes: api.PushItem[] = [];
    const present = new Set<string>();
    const newState = new Map<string, SyncStateRow>();
    for (const tbl of SYNC_TABLES) {
      for (const row of (await tableOf(tbl).toArray()) as Record<string, unknown>[]) {
        const id = idOf(tbl, row);
        if (!isSynced(tbl, id)) continue;
        const k = sk(tbl, id);
        present.add(k);
        const h = fingerprint(row);
        const st = states.get(k);
        if (st?.h === h) continue;
        const u = updatedAt(row);
        const ts = u && u > (st?.ts ?? '') && u <= nowIso() ? u : nowIso();
        changes.push({ tbl, id, ts, deleted: false, payload: await encryptJson(key, row) });
        newState.set(k, { k, h, ts });
      }
    }
    const tombstones = [...states.values()].filter((s) => !s.k.startsWith(BLOB_PREFIX + ':') && !present.has(s.k) && isSynced(splitKey(s.k).tbl, splitKey(s.k).id));
    const known = [...states.keys()].filter((k) => !k.startsWith(BLOB_PREFIX + ':')).length;
    if (tombstones.length > 10 && tombstones.length > known * 0.3) {
      // Pojistka proti hromadnému mazání (např. po vymazání dat v zařízení): nic nemazat, jen sloučit.
      await resetSyncProgress();
      states.clear();
      again = true;
      setStatus({ detail: 'V zařízení chybí velká část dat – místo mazání se data ze cloudu obnoví.' });
      return;
    }
    const now = nowIso();
    for (const s of tombstones) {
      const { tbl, id } = splitKey(s.k);
      changes.push({ tbl, id, ts: now > s.ts ? now : s.ts, deleted: true, payload: null });
    }

    // 3) Nahrát obsah nových souborů (před záznamy, aby je druhé zařízení našlo).
    for (const f of (await db.files.toArray())) {
      const bk = sk(BLOB_PREFIX, f.id);
      if (states.has(bk)) continue;
      const data = await db.fileData.get(f.id);
      if (!data) continue;
      setStatus({ detail: `Nahrávám ${f.name}…` });
      await api.uploadBlob(session, f.id, await encryptBytes(key, new Uint8Array(await data.blob.arrayBuffer())));
      const st = { k: bk, h: '1', ts: now };
      states.set(bk, st);
      await db.syncState.put(st);
    }

    // 4) Odeslat změny po dávkách.
    for (let i = 0; i < changes.length; i += BATCH) {
      const batch = changes.slice(i, i + BATCH);
      setStatus({ detail: `Odesílám změny ${Math.min(i + BATCH, changes.length)}/${changes.length}…` });
      const rejected = await api.push(token, batch);
      const rej = new Set(rejected.map((r) => sk(r.tbl, r.id)));
      await db.transaction('rw', db.syncState, async () => {
        for (const c of batch) {
          const k = sk(c.tbl, c.id);
          if (rej.has(k)) continue;
          if (c.deleted) {
            states.delete(k);
            await db.syncState.delete(k);
          } else {
            const st = newState.get(k)!;
            states.set(k, st);
            await db.syncState.put(st);
          }
        }
      });
      for (const c of batch) {
        if (c.deleted && c.tbl === 'files' && !rej.has(sk(c.tbl, c.id))) {
          await api.deleteBlob(session, c.id);
          states.delete(sk(BLOB_PREFIX, c.id));
          await db.syncState.delete(sk(BLOB_PREFIX, c.id));
        }
      }
      sent += batch.length - rej.size;
      // Server má novější verzi – stáhnout ji a použít.
      const byTable = new Map<string, string[]>();
      for (const r of rejected) byTable.set(r.tbl, [...(byTable.get(r.tbl) ?? []), r.id]);
      for (const [tbl, ids] of byTable) {
        for (const r of ids) states.delete(sk(tbl, r));
        received += await applyRemote(await api.fetchRows(token, tbl, ids), key, states, true);
      }
    }

    // 5) Stáhnout obsah souborů, které v zařízení chybí.
    for (const f of (await db.files.toArray())) {
      if (await db.fileData.get(f.id)) continue;
      try {
        setStatus({ detail: `Stahuji ${f.name}…` });
        const bytes = await decryptBytes(key, await api.downloadBlob(session, f.id));
        await db.fileData.put({ id: f.id, blob: new Blob([bytes as BlobPart], { type: f.type || 'application/octet-stream' }) });
        const st = { k: sk(BLOB_PREFIX, f.id), h: '1', ts: nowIso() };
        states.set(st.k, st);
        await db.syncState.put(st);
      } catch (e) {
        if ((e as SyncError).code !== 'notfound') throw e;
      }
    }

    const at = nowIso();
    await setMeta('lastSyncAt', at);
    setStatus({ phase: 'idle', lastAt: at, message: undefined, detail: received || sent ? `Přijato ${received}, odesláno ${sent}` : undefined });
  } catch (e) {
    const err = e as SyncError;
    setStatus({
      phase: 'error',
      detail: undefined,
      message: err.code === 'network' ? 'Bez připojení – synchronizace proběhne později'
        : err.code === 'auth' ? 'Přihlášení selhalo – připojte zařízení znovu'
          : err.name === 'OperationError' ? 'Data v cloudu nejdou rozšifrovat – bylo použito jiné heslo?'
            : err.message || 'Synchronizace selhala',
    });
  }
}

/**
 * Použije záznamy ze serveru. Místní změna, která je novější, se nepřepíše (odešle se později).
 * `force`: server odmítl naši verzi, protože má novější – použít serverovou.
 */
async function applyRemote(rows: RemoteRow[], key: CryptoKey, states: Map<string, SyncStateRow>, force = false): Promise<number> {
  let applied = 0;
  const decoded = await Promise.all(rows.map(async (r) => ({ r, value: r.deleted || !r.payload ? null : await decryptJson<Record<string, unknown>>(key, r.payload) })));
  const tables = [...new Set(rows.map((r) => r.tbl))].filter((t) => (SYNC_TABLES as readonly string[]).includes(t));
  if (!tables.length) return 0;
  await db.transaction('rw', [...tables.map(tableOf), db.fileData, db.syncState], async () => {
    for (const { r, value } of decoded) {
      if (!isSynced(r.tbl, r.id)) continue;
      const t = tableOf(r.tbl);
      const k = sk(r.tbl, r.id);
      const local = (await t.get(r.id)) as Record<string, unknown> | undefined;
      const lh = local ? fingerprint(local) : null;
      const st = states.get(k);
      const locallyChanged = local ? lh !== st?.h : !!st; // !!st = smazáno v zařízení od poslední synchronizace
      if (value) {
        const rh = fingerprint(value);
        if (lh === rh) { await save(k, rh, r.ts); continue; }
        if (!force && locallyChanged) {
          // Konflikt: vyhrává novější. Nové zařízení (bez stavu) nic nezahazuje – co nemá časovou značku, převezme ze serveru.
          const localTs = local ? updatedAt(local) ?? (st ? nowIso() : '') : st!.ts;
          if (localTs > r.ts) continue;
        }
        await t.put(value);
        await save(k, rh, r.ts);
        applied++;
      } else {
        if (!local) { if (st) { states.delete(k); await db.syncState.delete(k); } continue; }
        if (!force && locallyChanged && (updatedAt(local) ?? (st ? nowIso() : '')) > r.ts) continue;
        if (!force && !st) continue; // nové zařízení: záznam smazaný jinde, ale tady existuje – ponechat
        await t.delete(r.id);
        if (r.tbl === 'files') await db.fileData.delete(r.id);
        states.delete(k);
        await db.syncState.delete(k);
        applied++;
      }
    }
  });
  return applied;

  async function save(k: string, h: string, ts: string) {
    const s = { k, h, ts };
    states.set(k, s);
    await db.syncState.put(s);
  }
}

// ---------- Automatické spouštění ----------

let started = false;
/** Synchronizuje při startu, při návratu do aplikace, po připojení a krátce po každé změně dat. */
export async function startAutoSync() {
  if (started) return;
  started = true;
  const on = await initSync();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (status.phase !== 'off' && status.phase !== 'loading' && navigator.onLine !== false) void syncNow(); }, ms);
  };
  if (on) schedule(500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });
  window.addEventListener('online', () => schedule(1000));
  setInterval(() => { if (document.visibilityState === 'visible') schedule(0); }, 5 * 60_000);
  const watched = SYNC_TABLES.map((t) => `/${t}/`);
  // Událost Dexie o změně dat v libovolné tabulce (i z jiné záložky).
  Dexie.on('storagemutated', (parts) => {
    if (running || status.phase === 'off' || status.phase === 'loading') return;
    if (Object.keys(parts).some((p) => p.startsWith(`idb://${db.name}/`) && watched.some((w) => p.includes(w)))) schedule(4000);
  });
}
