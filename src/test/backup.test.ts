import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync, strFromU8 } from 'fflate';
import { db } from '../db/db';
import { createRecord, deleteRecord, duplicateRecord, archiveRecord } from '../db/repo';
import { addFile } from '../lib/files';
import { exportBackup, readBackup, restoreBackup, checkIntegrity, BackupError } from '../lib/backup';
import type { DocumentRecord, Member, Transaction } from '../db/types';

async function resetDb() {
  db.close();
  await db.delete();
  await db.open();
}

async function seed() {
  const m = await createRecord<Member>('members', { firstName: 'Jana', lastName: 'Nováková', color: '#007aff', attachments: [] });
  const f = await addFile(new File(['%PDF-1.4 test obsah'], 'smlouva.pdf', { type: 'application/pdf' }));
  await createRecord<Transaction>('transactions', {
    title: 'Nájem', amount: 15000, date: '2026-11-01', direction: 'expense', paymentType: 'one-time',
    memberId: m.id, categoryId: 'fin-housing', attachments: [f.id],
  });
  await createRecord<DocumentRecord>('documents', { title: 'Pas', memberIds: [m.id], attachments: [f.id], expiryDate: '2030-01-01' });
  return { m, f };
}

describe('CRUD', () => {
  beforeEach(resetDb);

  it('vytvoří výchozí kategorie', async () => {
    expect(await db.categories.where('scope').equals('document').count()).toBe(10);
  });

  it('duplikuje, archivuje a maže s úklidem souborů', async () => {
    const { m, f } = await seed();
    const tx = (await db.transactions.toArray())[0];
    const copy = await duplicateRecord<Transaction>('transactions', tx.id);
    expect(copy.title).toBe('Nájem (kopie)');
    expect(await db.transactions.count()).toBe(2);

    await archiveRecord('transactions', copy.id, true);
    expect((await db.transactions.get(copy.id))?.archived).toBe(1);

    // soubor je sdílený – po smazání jednoho záznamu zůstává
    await deleteRecord('transactions', copy.id);
    expect(await db.files.get(f.id)).toBeTruthy();
    await deleteRecord('transactions', tx.id);
    expect(await db.files.get(f.id)).toBeTruthy(); // stále ho používá dokument
    const doc = (await db.documents.toArray())[0];
    await deleteRecord('documents', doc.id);
    expect(await db.files.get(f.id)).toBeUndefined();
    expect(await db.fileData.get(f.id)).toBeUndefined();

    // smazání člena vyčistí odkazy
    await createRecord<Transaction>('transactions', { title: 'X', amount: 1, date: '2026-01-01', direction: 'income', paymentType: 'one-time', memberId: m.id, attachments: [] });
    await deleteRecord('members', m.id);
    expect((await db.transactions.toArray())[0].memberId).toBeNull();
  });
});

describe('Záloha', () => {
  beforeEach(resetDb);

  it('export a import obnoví všechna data i přílohy', async () => {
    const { f } = await seed();
    const { blob, manifest } = await exportBackup();
    expect(manifest.counts.members).toBe(1);
    expect(manifest.files).toHaveLength(1);
    expect(manifest.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);

    const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(['manifest.json', 'data.json']));

    await resetDb();
    expect(await db.members.count()).toBe(0);

    const preview = await readBackup(blob);
    expect(preview.problems).toEqual([]);
    await restoreBackup(preview, 'replace');

    expect(await db.members.count()).toBe(1);
    expect(await db.transactions.count()).toBe(1);
    const restored = await db.fileData.get(f.id);
    expect(await restored!.blob.text()).toBe('%PDF-1.4 test obsah');
    const integrity = await checkIntegrity(true);
    expect(integrity.ok).toBe(true);
  });

  it('šifrovaná záloha vyžaduje správné heslo', async () => {
    await seed();
    const { blob } = await exportBackup({ password: 'tajne-heslo' });
    await expect(readBackup(blob)).rejects.toMatchObject({ code: 'needs-password' });
    await expect(readBackup(blob, 'spatne')).rejects.toMatchObject({ code: 'bad-password' });
    const ok = await readBackup(blob, 'tajne-heslo');
    expect(ok.encrypted).toBe(true);
    expect(ok.data.members).toHaveLength(1);
  });

  it('odhalí poškozenou přílohu a odmítne cizí archiv i novější verzi', async () => {
    await seed();
    const { blob } = await exportBackup();
    const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const filePath = Object.keys(entries).find((k) => k.startsWith('files/'))!;
    entries[filePath] = strToU8('poškozeno');
    const preview = await readBackup(zipSync(entries));
    expect(preview.problems.join(' ')).toMatch(/kontrolní součet/);

    await expect(readBackup(zipSync({ 'a.txt': strToU8('x') }))).rejects.toBeInstanceOf(BackupError);

    const m = JSON.parse(strFromU8(entries['manifest.json']));
    m.schemaVersion = 999;
    entries['manifest.json'] = strToU8(JSON.stringify(m));
    await expect(readBackup(zipSync(entries))).rejects.toMatchObject({ code: 'newer-version' });
  });

  it('import při chybě nepřepíše existující data', async () => {
    await seed();
    const { blob } = await exportBackup();
    const preview = await readBackup(blob);
    // Vložíme neplatný řádek, který způsobí chybu zápisu (chybí primární klíč)
    preview.data.members.push({ id: undefined } as never);
    await expect(restoreBackup(preview, 'replace')).rejects.toBeTruthy();
    expect(await db.members.count()).toBe(1);
  });
});

describe('Formátování', () => {
  it('zachová haléře a nezobrazí -0', async () => {
    const { money } = await import('../lib/format');
    expect(money(1000).replace(/\s/g, ' ')).toBe('1 000 Kč');
    expect(money(1250.5).replace(/\s/g, ' ')).toBe('1 250,50 Kč');
    expect(money(16250.5).replace(/\s/g, ' ')).toBe('16 250,50 Kč');
    expect(money(-0).replace(/\s/g, ' ')).toBe('0 Kč');
  });
});
