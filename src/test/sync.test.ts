import { describe, expect, it } from 'vitest';
import { decryptJson, deriveSyncKeys, encryptJson, fingerprint } from '../sync/crypto';

describe('synchronizace – šifrování', () => {
  it('stejný e-mail a heslo dají stejné přihlašovací tajemství, které se liší od hesla', async () => {
    const a = await deriveSyncKeys(' Rodina@Example.cz', 'tajne-heslo-1', 1000);
    const b = await deriveSyncKeys('rodina@example.cz', 'tajne-heslo-1', 1000);
    const c = await deriveSyncKeys('rodina@example.cz', 'jine-heslo-22', 1000);
    expect(a.authSecret).toBe(b.authSecret);
    expect(a.authSecret).not.toBe(c.authSecret);
    expect(a.authSecret).toMatch(/^[0-9a-f]{64}$/);
  });

  it('šifrovaný záznam jde rozšifrovat jen správným klíčem', async () => {
    const { key } = await deriveSyncKeys('a@b.cz', 'heslo-12345', 1000);
    const { key: other } = await deriveSyncKeys('a@b.cz', 'heslo-54321', 1000);
    const payload = await encryptJson(key, { id: 'x', name: 'Rodné číslo 123' });
    expect(payload.startsWith('v1.')).toBe(true);
    expect(payload).not.toContain('Rodné');
    expect(await decryptJson(key, payload)).toEqual({ id: 'x', name: 'Rodné číslo 123' });
    await expect(decryptJson(other, payload)).rejects.toThrow();
  });

  it('otisk nezávisí na pořadí klíčů', () => {
    expect(fingerprint({ a: 1, b: { c: 2, d: [1, 2] } })).toBe(fingerprint({ b: { d: [1, 2], c: 2 }, a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
    expect(fingerprint({ a: 1, u: undefined })).toBe(fingerprint({ a: 1 }));
  });
});

describe('kód rodiny', async () => {
  const { normalizeFamilyCode, formatFamilyCode, generateFamilyCode, familyCodeCredentials } = await import('../sync/crypto');
  it('přijme kód s mezerami, malými písmeny i bez pomlček', () => {
    const c = generateFamilyCode();
    expect(normalizeFamilyCode(formatFamilyCode(c).toLowerCase().replace(/-/g, ' '))).toBe(c);
    expect(normalizeFamilyCode('ABCD-1234')).toBeNull();
  });
  it('z kódu vznikne vždy stejný e-mail', async () => {
    const c = generateFamilyCode();
    const a = await familyCodeCredentials(c);
    expect(a).toEqual(await familyCodeCredentials(c));
    expect(a.email).toMatch(/^rodina-[0-9a-f]{16}@rodina\.invalid$/);
  });
});
