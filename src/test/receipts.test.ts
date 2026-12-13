import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { db, RodinaDB } from '../db/db';
import { createRecord, deleteRecord, duplicateRecord } from '../db/repo';
import { addFile, sha256Hex } from '../lib/files';
import { exportBackup, readBackup, restoreBackup } from '../lib/backup';
import { categorizeItem, findDates, parseAmount, parseReceiptText, RC, splitByCategory } from '../features/receipts/parse';
import { documentToReceipt } from '../features/receipts/migrate';
import type { DocumentRecord, Member, Receipt } from '../db/types';
import Dexie from 'dexie';

async function resetDb() {
  db.close();
  await db.delete();
  await db.open();
}

// Text tak, jak ho vrátí OCR z fotky účtenky (včetně typických chyb čtení).
const OCR_ALBERT = `ALBERT
Albert Česká republika, s.r.o.
Radlická 520/117, Praha 5
Ičo: 44012373 DIČ: CZ44012373
Rohlík tukový 4 x 3,90
15,60 B
Mléko polotučné 11 24,90 B
Banány 31,42 B
1,048 kg x 29,90
Kuřecí prsní řízky 149,90 B
Pivo Plzeň 0,5l 2 x 29,90
59,80 A
Toaletní papír 8ks 89,90 A
Jar citron 450ml 54,90 A
Ibalgin 400 24tbl 99,00 B
Sleva Jar -15,00 A
CELKEM K ÚHRADĚ 510,42 Kč
Platební karta 510,42
VISA **k**k*k*****41234
Sazba Základ DPH
A 21% 164,22 34,48
Datum: 12.12.2025 18:42
Účtenka č. 1203/0045/882`;

const EMAIL_ALZA = `Dobrý den,
děkujeme za Vaši objednávku č. 512345678 ze dne 3. prosince 2025.
Sluchátka Sony WH-1000XM5 černá 1 ks 7 990,00 Kč
USB-C kabel 1m 1 ks 199,00 Kč
Doprava zdarma 0,00 Kč
Celkem k úhradě: 8 189,00 Kč
Způsob platby: platba kartou online
Alza.cz a.s., IČO 27082440`;

describe('Čtení účtenek', () => {
  it('čte částky v českém formátu', () => {
    expect(parseAmount('1 234,50')).toBe(1234.5);
    expect(parseAmount('1.234,50')).toBe(1234.5);
    expect(parseAmount('-15,00')).toBe(-15);
    expect(parseAmount('99.90')).toBe(99.9);
  });

  it('najde datum s popiskem i slovní', () => {
    expect(findDates('Datum: 12.12.2025 18:42')[0].date).toBe('2025-12-12');
    expect(findDates('ze dne 3. prosince 2025')[0].date).toBe('2025-12-03');
    expect(findDates('31.02.2025')).toHaveLength(0);
  });

  it('rozpozná účtenku z OCR: obchod, datum, součet, platbu, položky a kategorie', () => {
    const r = parseReceiptText(OCR_ALBERT);
    expect(r.merchant).toBe('Albert');
    expect(r.date).toBe('2025-12-12');
    expect(r.total).toBe(510.42);
    expect(r.paymentMethod).toBe('card');
    expect(r.ico).toBe('44012373');
    expect(r.categoryId).toBe(RC.groceries);
    const byName = Object.fromEntries(r.items.map((i) => [i.name.split(' ')[0], i]));
    expect(byName['Rohlík']).toMatchObject({ qty: 4, price: 15.6, categoryId: RC.groceries });
    expect(byName['Banány'].qty).toBeCloseTo(1.048);
    expect(byName['Toaletní']).toMatchObject({ price: 89.9, categoryId: RC.drugstore });
    expect(byName['Pivo']).toMatchObject({ qty: 2, price: 59.8 });
    expect(byName['Ibalgin'].categoryId).toBe(RC.health);
    expect(byName['Sleva']).toMatchObject({ price: -15, categoryId: RC.drugstore }); // sleva na Jar → drogerie
    expect(r.items).toHaveLength(9);
    const sum = Math.round(r.items.reduce((s, i) => s + i.price, 0) * 100) / 100;
    expect(sum).toBe(510.42);
  });

  it('rozpozná potvrzení objednávky z e-mailu', () => {
    const r = parseReceiptText(EMAIL_ALZA, { merchantHint: 'Alza.cz' });
    expect(r.merchant).toBe('Alza.cz');
    expect(r.date).toBe('2025-12-03');
    expect(r.total).toBe(8189);
    expect(r.paymentMethod).toBe('card');
    expect(r.categoryId).toBe(RC.electronics);
    expect(r.items.map((i) => i.price)).toEqual([7990, 199]);
  });

  it('třídí položky do kategorií', () => {
    expect(categorizeItem('Pampers 4 Maxi')).toBe(RC.children);
    expect(categorizeItem('Natural 95')).toBe(RC.car);
    expect(categorizeItem('Persil gel 40 PD')).toBe(RC.drugstore);
    expect(categorizeItem('Jogurt řecký')).toBe(RC.groceries);
    expect(categorizeItem('Šroubovák')).toBe(RC.construction);
    expect(categorizeItem('Dárkový poukaz')).toBeNull();
  });

  it('rozdělí částku podle položek, zbytek do kategorie účtenky', () => {
    const m = splitByCategory({ amount: 300, categoryId: RC.groceries, items: [
      { price: 100, categoryId: RC.health }, { price: 150, categoryId: null },
    ] });
    expect(Object.fromEntries(m)).toEqual({ [RC.health]: 100, [RC.groceries]: 200 });
  });
});

describe('Účtenky v databázi', () => {
  beforeEach(resetDb);

  const base = (over: Partial<Receipt> = {}) => ({
    title: 'Albert', folder: 'private' as const, date: '2025-12-12', amount: 100, currency: 'CZK', items: [{ id: 'i1', name: 'Rohlík', qty: 2, price: 7.8 }], attachments: [], ...over,
  });

  it('nová databáze má kategorie účtenek', async () => {
    expect(await db.categories.where('scope').equals('receipt').count()).toBe(15);
  });

  it('upgrade z verze 1 zachová data a přidá účtenky', async () => {
    db.close();
    await db.delete();
    const old = new Dexie('rodina');
    old.version(1).stores({ members: 'id, lastName, archived, updatedAt', categories: 'id, scope, parentId, archived, order' });
    await old.open();
    await old.table('members').add({ id: 'm1', firstName: 'Jana', lastName: 'N', archived: 0 });
    old.close();
    const fresh = new RodinaDB();
    await fresh.open();
    expect(await fresh.table('members').get('m1')).toMatchObject({ firstName: 'Jana' });
    expect(await fresh.receipts.count()).toBe(0);
    expect(await fresh.categories.where('scope').equals('receipt').count()).toBe(15);
    fresh.close();
    await db.open();
  });

  it('duplikuje (nová ID položek), maže s úklidem souborů a odkazů', async () => {
    const m = await createRecord<Member>('members', { firstName: 'Ema', lastName: 'N', color: '#f00', attachments: [] });
    const f = await addFile(new File(['%PDF-1.4'], 'uctenka.pdf', { type: 'application/pdf' }));
    const r = await createRecord<Receipt>('receipts', base({ memberId: m.id, attachments: [f.id] }));
    const copy = await duplicateRecord<Receipt>('receipts', r.id);
    expect(copy.title).toBe('Albert (kopie)');
    expect(copy.items[0].id).not.toBe('i1');
    await deleteRecord('members', m.id);
    expect((await db.receipts.get(r.id))!.memberId).toBeNull();
    await deleteRecord('receipts', r.id);
    expect(await db.files.get(f.id)).toBeDefined(); // kopie soubor pořád používá
    await deleteRecord('receipts', copy.id);
    expect(await db.files.get(f.id)).toBeUndefined();
  });

  it('smazání kategorie odebere ji z účtenky i položek', async () => {
    const r = await createRecord<Receipt>('receipts', base({ categoryId: RC.health, items: [{ id: 'a', name: 'X', qty: 1, price: 1, categoryId: RC.health }] }));
    await deleteRecord('categories', RC.health);
    const after = await db.receipts.get(r.id);
    expect(after!.categoryId).toBeNull();
    expect(after!.items[0].categoryId).toBeNull();
  });

  it('záloha obsahuje účtenky a obnoví je', async () => {
    await createRecord<Receipt>('receipts', base());
    const { blob } = await exportBackup();
    await resetDb();
    const preview = await readBackup(blob);
    expect(preview.problems).toEqual([]);
    await restoreBackup(preview, 'replace');
    expect(await db.receipts.count()).toBe(1);
    expect(await db.categories.where('scope').equals('receipt').count()).toBe(15);
  });

  it('starší záloha (verze 1) se načte a doplní kategorie účtenek', async () => {
    const data = strToU8(JSON.stringify({ schemaVersion: 1, tables: { members: [], categories: [{ id: 'fin-x', scope: 'finance', name: 'X', color: '#000', order: 1, archived: 0, createdAt: '', updatedAt: '' }] } }));
    const manifest = { format: 'rodina-backup', formatVersion: 1, app: 'RODINA', appVersion: '1.0.0', schemaVersion: 1, exportedAt: new Date().toISOString(),
      counts: { categories: 1 }, totalFiles: 0, totalFileBytes: 0, data: { path: 'data.json', size: data.byteLength, sha256: await sha256Hex(data) }, files: [] };
    const zip = zipSync({ 'data.json': data, 'manifest.json': strToU8(JSON.stringify(manifest)) });
    const preview = await readBackup(zip);
    expect(preview.problems).toEqual([]);
    await restoreBackup(preview, 'replace');
    expect(await db.categories.where('scope').equals('receipt').count()).toBe(15);
    expect(await db.receipts.count()).toBe(0);
  });

  it('převede účtenku uloženou v Dokumentech (převod ze staré aplikace)', () => {
    const doc: DocumentRecord = {
      id: 'd1', createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z', archived: 0, title: 'Datart – Robotický vysavač', categoryId: 'doc-sub-2',
      issueDate: '2025-01-02', expiryDate: '2027-01-02', memberIds: ['m1'], tags: ['účtenka', 'záruka'], attachments: ['f1'], number: 'F123',
      note: 'Částka: 12 990 Kč\nPlatba: kartou\nPoložky:\n• Roborock S8 12 990 Kč\n• Kapesníky 2× 49,9 Kč\nZákazník reklamoval',
    };
    const r = documentToReceipt(doc, new Set(['doc-sub-2']));
    expect(r).toMatchObject({ title: 'Datart', description: 'Robotický vysavač', folder: 'kids', amount: 12990, paymentMethod: 'card', warrantyUntil: '2027-01-02', categoryId: RC.electronics, memberId: 'm1', attachments: ['f1'] });
    expect(r.items.map((i) => [i.name, i.qty, i.price])).toEqual([['Roborock S8', 1, 12990], ['Kapesníky', 2, 99.8]]);
    expect(r.note).toBe('Zákazník reklamoval');
  });
});
