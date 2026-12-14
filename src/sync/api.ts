/** Tenký klient REST API synchronizační služby (Supabase) – bez dalších knihoven. */
import { SYNC_KEY, SYNC_URL } from './config';

export interface Session { accessToken: string; refreshToken: string; expiresAt: number; userId: string }
export interface RemoteRow { tbl: string; id: string; ts: string; deleted: boolean; payload: string | null; seq: number }
export interface PushItem { tbl: string; id: string; ts: string; deleted: boolean; payload: string | null }

export class SyncError extends Error {
  constructor(message: string, public code: 'network' | 'auth' | 'exists' | 'server' | 'notfound' = 'server') { super(message); }
}

async function call(path: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('apikey', SYNC_KEY);
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  let res: Response;
  try {
    res = await fetch(SYNC_URL + path, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new SyncError('Nelze se připojit k internetu', 'network');
  }
  if (res.ok) return res;
  let msg = '';
  try { const j = await res.json(); msg = j.msg || j.message || j.error_description || j.error || ''; } catch { /* prázdné */ }
  if (res.status === 401 || res.status === 403) throw new SyncError(msg || 'Přihlášení vypršelo', 'auth');
  if (res.status === 404) throw new SyncError(msg || 'Nenalezeno', 'notfound');
  if (res.status === 400 && /invalid login|invalid_grant|credentials/i.test(msg)) throw new SyncError('Nesprávný e-mail nebo heslo', 'auth');
  if (res.status === 400 && /refresh token/i.test(msg)) throw new SyncError(msg, 'auth');
  if (/already registered|already exists/i.test(msg)) throw new SyncError('Účet s tímto e-mailem už existuje – použijte Přihlásit', 'exists');
  throw new SyncError(msg || `Chyba serveru (${res.status})`, res.status >= 500 ? 'server' : 'server');
}

function toSession(j: { access_token: string; refresh_token: string; expires_in: number; user: { id: string } }): Session {
  return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000, userId: j.user.id };
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function signIn(email: string, password: string): Promise<Session> {
  const r = await call('/auth/v1/token?grant_type=password', json({ email, password }));
  return toSession(await r.json());
}

export async function signUp(email: string, password: string): Promise<Session> {
  const r = await call('/auth/v1/signup', json({ email, password }));
  const j = await r.json();
  // Supabase u existujícího e-mailu (bez potvrzování) vrací uživatele bez relace.
  if (!j.access_token) throw new SyncError('Účet s tímto e-mailem už existuje – použijte Přihlásit', 'exists');
  return toSession(j);
}

export async function refresh(refreshToken: string): Promise<Session> {
  const r = await call('/auth/v1/token?grant_type=refresh_token', json({ refresh_token: refreshToken }));
  return toSession(await r.json());
}

export async function signOut(token: string) {
  await call('/auth/v1/logout', { method: 'POST', token }).catch(() => undefined);
}

export async function pull(token: string, afterSeq: number, limit: number): Promise<RemoteRow[]> {
  const r = await call(`/rest/v1/records?select=tbl,id,ts,deleted,payload,seq&seq=gt.${afterSeq}&order=seq.asc&limit=${limit}`, { token });
  return r.json();
}

export async function fetchRows(token: string, tbl: string, ids: string[]): Promise<RemoteRow[]> {
  const list = ids.map((i) => `"${i.replace(/"/g, '\\"')}"`).join(',');
  const r = await call(`/rest/v1/records?select=tbl,id,ts,deleted,payload,seq&tbl=eq.${encodeURIComponent(tbl)}&id=in.(${encodeURIComponent(list)})`, { token });
  return r.json();
}

/** Odešle změny; vrátí ty, které server odmítl, protože má novější verzi. */
export async function push(token: string, items: PushItem[]): Promise<{ tbl: string; id: string }[]> {
  const r = await call('/rest/v1/rpc/push_records', { ...json({ items }), token });
  return r.json();
}

const objectPath = (userId: string, id: string) => `/storage/v1/object/files/${userId}/${encodeURIComponent(id)}`;

export async function uploadBlob(s: Session, id: string, data: Uint8Array) {
  await call(objectPath(s.userId, id), {
    method: 'POST', token: s.accessToken, body: data as BodyInit,
    headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' },
  });
}

export async function downloadBlob(s: Session, id: string): Promise<Uint8Array> {
  const r = await call(`/storage/v1/object/authenticated/files/${s.userId}/${encodeURIComponent(id)}`, { token: s.accessToken });
  return new Uint8Array(await r.arrayBuffer());
}

export async function deleteBlob(s: Session, id: string) {
  await call(objectPath(s.userId, id), { method: 'DELETE', token: s.accessToken }).catch(() => undefined);
}
