/**
 * Šifrování pro synchronizaci (Web Crypto).
 *
 * Z e-mailu a hesla se v zařízení odvodí (PBKDF2 → HKDF) dva nezávislé klíče:
 *  - přihlašovací tajemství, které se posílá serveru místo hesla,
 *  - šifrovací klíč AES-GCM, který zařízení nikdy neopustí.
 * Server tak nezná heslo ani šifrovací klíč a data nemůže přečíst.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();
export const KDF_ITERATIONS = 310_000;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

export async function deriveSyncKeys(email: string, password: string, iterations = KDF_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const master = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('rodina-sync-v1:' + normalizeEmail(email)), iterations }, base, 256,
  );
  const hk = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hkdf = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) });
  const authSecret = hex(await crypto.subtle.deriveBits(hkdf('rodina-auth'), hk, 256));
  const key = await crypto.subtle.deriveKey(hkdf('rodina-data'), hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { authSecret, key };
}

function b64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Zašifruje bajty: výstup = IV (12 B) + šifrový text. */
export async function encryptBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}

export async function decryptBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) as BufferSource }, key, data.subarray(12) as BufferSource);
  return new Uint8Array(plain);
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<string> {
  return 'v1.' + b64(await encryptBytes(key, enc.encode(JSON.stringify(value))));
}

export async function decryptJson<T = unknown>(key: CryptoKey, payload: string): Promise<T> {
  if (!payload.startsWith('v1.')) throw new Error('Neznámý formát šifrovaných dat');
  return JSON.parse(dec.decode(await decryptBytes(key, unb64(payload.slice(3)))));
}

/** Stabilní JSON (seřazené klíče) – aby stejný záznam měl vždy stejný otisk. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : stableStringify(x))).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(o[k])).join(',') + '}';
}

/** Rychlý 53bitový otisk (cyrb53) pro zjištění změn – není kryptografický. */
export function fingerprint(v: unknown): string {
  const str = stableStringify(v);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ---------- Kód rodiny ----------
// Jeden kód nahrazuje e-mail i heslo: z kódu se odvodí přihlašovací e-mail i heslo.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Normalizovaný kód (bez mezer a pomlček, velká písmena) nebo null, pokud nemá správný tvar. */
export function normalizeFamilyCode(input: string): string | null {
  const c = input.toUpperCase().replace(/^RODINA/, '').replace(/[^0-9A-Z]/g, '');
  if (c.length !== 20 || [...c].some((ch) => !CODE_ALPHABET.includes(ch))) return null;
  return c;
}

export function formatFamilyCode(c: string) {
  return c.match(/.{1,4}/g)!.join('-');
}

export function generateFamilyCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Přihlašovací údaje odvozené z kódu (e-mail je jen identifikátor, nikam se neposílá pošta). */
export async function familyCodeCredentials(code: string) {
  const h = hex(await crypto.subtle.digest('SHA-256', enc.encode('rodina-kod:' + code)));
  return { email: `rodina-${h.slice(0, 16)}@rodina.invalid`, password: code };
}
