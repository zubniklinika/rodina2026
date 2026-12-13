/**
 * End-to-end test aplikace RODINA (Playwright + Chromium).
 * Spuštění: npm run build && npx vite preview --port 4173 & npm run test:e2e
 * Proměnné: E2E_URL (výchozí http://localhost:4173/), E2E_SHOTS (složka pro screenshoty).
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const URL = process.env.E2E_URL ?? 'http://localhost:4173/';
const SHOTS = process.env.E2E_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const tmp = join(tmpdir(), 'rodina-e2e');
mkdirSync(tmp, { recursive: true });
const pdf = join(tmp, 'faktura.pdf');
writeFileSync(pdf, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const png = join(tmp, 'uctenka.png');
writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));

let step = 0;
const errors = [];
async function t(name, fn) {
  step++;
  process.stdout.write(`${String(step).padStart(2)}. ${name} … `);
  await fn();
  console.log('OK');
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, locale: 'cs-CZ' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const go = (hash) => page.goto(URL + '#' + hash);
const sheet = () => page.locator('[data-sheet]').last();
const save = () => sheet().getByRole('button', { name: 'Uložit', exact: true }).click();
const toast = (text) => page.getByText(text).first().waitFor({ timeout: 5000 });

try {
  await t('Úvodní obrazovka', async () => {
    await page.goto(URL);
    await page.getByText('Vítejte v aplikaci RODINA').waitFor();
  });

  await t('Přidání člena rodiny', async () => {
    await go('/clenove');
    await page.getByRole('button', { name: 'Přidat', exact: true }).first().click();
    await sheet().getByLabel('Jméno').first().fill('Jana');
    await sheet().getByLabel('Příjmení').fill('Nováková');
    await sheet().getByLabel('Datum narození').fill('1985-03-14');
    await sheet().getByLabel('Role v rodině').fill('matka');
    await save();
    await page.getByRole('heading', { name: 'Jana Nováková' }).waitFor();
  });

  await t('Validace formuláře', async () => {
    await go('/clenove');
    await page.getByRole('button', { name: 'Přidat', exact: true }).first().click();
    await save();
    await sheet().getByText('Zadejte jméno.').waitFor();
    await sheet().getByLabel('Jméno').first().fill('Petr');
    await sheet().getByLabel('Příjmení').fill('Novák');
    await save();
    await page.getByRole('heading', { name: 'Petr Novák' }).waitFor();
  });

  await t('Výdaj s přílohou', async () => {
    await go('/finance/transakce');
    await page.getByRole('button', { name: 'Přidat', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Výdaj' }).click();
    await sheet().getByLabel('Název').fill('Nákup potravin');
    await sheet().getByLabel('Částka').fill('1250,50');
    await sheet().locator('input[type=file][multiple]').setInputFiles(pdf);
    await sheet().getByText('faktura.pdf').waitFor();
    await save();
    await page.getByText('Nákup potravin').waitFor();
  });

  await t('Příjem + detail + duplikace', async () => {
    await page.getByRole('button', { name: 'Přidat', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Příjem' }).click();
    await sheet().getByLabel('Název').fill('Výplata');
    await sheet().getByLabel('Částka').fill('45000');
    await save();
    await page.getByText('Výplata').first().click();
    await sheet().getByText('+45').first().waitFor();
    await sheet().getByRole('button', { name: 'Další akce', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Duplikovat' }).click();
    await toast('Záznam byl zduplikován');
    await sheet().getByText('Výplata (kopie)').waitFor();
  });

  await t('Úprava záznamu', async () => {
    await sheet().getByRole('button', { name: 'Upravit', exact: true }).first().click();
    await sheet().getByLabel('Název').fill('Výplata prosinec');
    await save();
    await page.getByText('Výplata prosinec').first().waitFor();
    await page.keyboard.press('Escape');
  });

  await t('Mazání s potvrzením', async () => {
    await go('/finance/transakce');
    await page.getByText('Výplata prosinec').first().click();
    await sheet().getByRole('button', { name: 'Další akce', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Smazat' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Smazat', exact: true }).click();
    await toast('byl smazán');
  });

  await t('Pravidelná platba + zaúčtování', async () => {
    await go('/finance/pravidelne');
    await page.getByRole('button', { name: 'Přidat', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'Pravidelná platba' }).click();
    await sheet().getByLabel('Název').fill('Nájem');
    await sheet().getByLabel('Částka').fill('15000');
    await save();
    await page.getByText('Nájem').first().waitFor();
    await page.getByRole('button', { name: 'Označit jako zaplacené', exact: true }).first().click();
    await toast('Zaúčtováno');
  });

  await t('Vlastní kategorie', async () => {
    await go('/nastaveni/kategorie');
    await page.getByText('Kategorie financí').click();
    await sheet().getByRole('button', { name: 'Nová kategorie', exact: true }).click();
    await sheet().getByLabel('Název').fill('Domácí mazlíčci');
    await save();
    await page.getByText('Domácí mazlíčci').first().waitFor();
    await sheet().getByRole('button', { name: 'Hotovo', exact: true }).click();
  });

  await t('Finanční přehled a grafy', async () => {
    await go('/finance');
    await page.getByText('Vývoj za 12 měsíců').waitFor();
    await page.locator('.recharts-bar-rectangle').first().waitFor();
  });

  await t('Majetek + ocenění', async () => {
    await go('/majetek');
    await page.getByRole('button', { name: 'Přidat', exact: true }).first().click();
    await sheet().getByLabel('Název').fill('Byt Praha');
    await sheet().getByLabel('Pořizovací cena').fill('4500000');
    await sheet().getByLabel('Aktuální odhadovaná hodnota').fill('6200000');
    await sheet().getByLabel('Datum pořízení').fill('2018-05-01');
    await save();
    await page.getByRole('heading', { name: 'Byt Praha' }).waitFor();
    await page.getByRole('button', { name: 'Ocenění', exact: true }).click();
    await sheet().getByLabel('Hodnota').fill('6500000');
    await save();
    await page.getByText('6 500 000').first().waitFor();
  });

  await t('Dokumenty – rychlé nahrání, přesun', async () => {
    await go('/dokumenty');
    await page.getByRole('heading', { name: 'Dokumenty' }).waitFor();
    await page.locator('input[type=file][multiple]').first().setInputFiles([pdf, png]);
    await toast('Vytvořeno dokumentů: 2');
    await page.getByText('faktura', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Další akce', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'Přesunout' }).click();
    await sheet().getByText('Smlouvy').click();
    await toast('Dokument přesunut');
  });

  await t('Dokument s expirací', async () => {
    await page.getByRole('button', { name: 'Nový', exact: true }).click();
    await sheet().getByLabel('Název').fill('Cestovní pas Jana');
    await sheet().getByLabel('Platnost do').fill(new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10));
    await save();
    await page.getByRole('heading', { name: 'Cestovní pas Jana' }).waitFor();
    await page.getByText(/Vyprší za/).first().waitFor();
  });

  await t('Cesta + rezervace + itinerář', async () => {
    await go('/cestovani');
    await page.getByRole('button', { name: 'Nová cesta', exact: true }).click();
    await sheet().getByLabel('Název cesty').fill('Lisabon');
    await sheet().getByLabel('Destinace').fill('Portugalsko');
    const start = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 47 * 86400000).toISOString().slice(0, 10);
    await sheet().getByLabel('Odjezd').fill(start);
    await sheet().getByLabel('Návrat').fill(end);
    await save();
    await page.getByRole('heading', { name: 'Lisabon' }).waitFor();
    await page.getByRole('tab', { name: /Rezervace/ }).click();
    await page.getByRole('button', { name: 'Letenka', exact: true }).click();
    await sheet().getByLabel('Název').fill('PRG → LIS');
    await sheet().getByLabel('Cena').fill('8900');
    await save();
    await page.getByText('PRG → LIS').waitFor();
    await page.getByRole('tab', { name: 'Plán' }).click();
    await page.getByRole('button', { name: 'Přidat', exact: true }).first().click();
    await sheet().getByLabel('Co').fill('Tramvaj 28');
    await save();
    await page.getByText('Tramvaj 28').waitFor();
  });

  await t('Centrální příjem → zařazení jako dokument', async () => {
    await go('/prijem');
    await page.getByLabel('Název').fill('Záruční list pračka');
    await page.getByRole('button', { name: 'Uložit do příjmu', exact: true }).click();
    await toast('Uloženo do příjmu');
    await page.getByRole('button', { name: 'Zařadit', exact: true }).first().click();
    await sheet().getByText('Nový dokument').click();
    await save();
    await toast('Položka zařazena');
  });

  await t('Globální vyhledávání', async () => {
    await go('/');
    await page.getByRole('button', { name: /Hledat všude/ }).first().click();
    await sheet().getByRole('searchbox').fill('lisab');
    await sheet().getByText('Lisabon').first().waitFor();
    await page.keyboard.press('Escape');
  });

  await t('Archivace a obnova', async () => {
    await go('/clenove');
    await page.getByText('Petr Novák').click();
    await page.getByRole('button', { name: 'Další akce', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Archivovat' }).click();
    await toast('Přesunuto do archivu');
    await go('/nastaveni/archiv');
    await page.getByText('Petr Novák').waitFor();
    await page.getByRole('button', { name: 'Obnovit', exact: true }).first().click();
    await toast('Obnoveno');
  });

  await t('Dashboard', async () => {
    await go('/');
    await page.getByText('Příštích 14 dní').waitFor();
    const more = page.getByRole('button', { name: /^Další/ });
    if (await more.count()) await more.click();
    await page.getByText('Konec platnosti: Cestovní pas Jana').waitFor();
    await page.getByText('Čisté jmění').waitFor();
    // úprava karet: vypnout Čisté jmění a zase zapnout
    await page.getByRole('button', { name: 'Upravit', exact: true }).click();
    await page.getByRole('switch', { name: 'Čisté jmění' }).click();
    await page.getByRole('button', { name: 'Hotovo', exact: true }).click();
    await page.getByText('Příštích 60 dní').or(page.getByText('Příštích 14 dní')).first().waitFor();
    if (await page.getByText('Čisté jmění').count()) throw new Error('Vypnutá karta je stále vidět');
    await page.getByRole('button', { name: 'Upravit', exact: true }).click();
    await page.getByRole('switch', { name: 'Čisté jmění' }).click();
    await page.getByRole('button', { name: 'Hotovo', exact: true }).click();
    await page.getByText('Čisté jmění').waitFor();
  });

  let backupPath;
  await t('Export zálohy (ZIP)', async () => {
    await go('/nastaveni/zaloha');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Vytvořit a stáhnout zálohu', exact: true }).click()]);
    backupPath = join(tmp, dl.suggestedFilename());
    await dl.saveAs(backupPath);
    if (!/^rodina-zaloha-.*\.zip$/.test(dl.suggestedFilename())) throw new Error('špatný název: ' + dl.suggestedFilename());
  });

  let encPath;
  await t('Šifrovaný export', async () => {
    await page.getByText('Šifrovat heslem').click();
    await page.getByLabel('Heslo (min. 8 znaků)').fill('TajneHeslo123');
    await page.getByLabel('Heslo znovu').fill('TajneHeslo123');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Vytvořit a stáhnout zálohu', exact: true }).click()]);
    encPath = join(tmp, dl.suggestedFilename());
    await dl.saveAs(encPath);
  });

  await t('Smazání všech dat', async () => {
    await go('/nastaveni');
    await page.getByText('Smazat všechna data').click();
    await page.getByLabel('Potvrzovací text').fill('SMAZAT');
    await page.getByRole('button', { name: 'Smazat vše', exact: true }).click();
    await page.getByText('Vítejte v aplikaci RODINA').waitFor();
  });

  await t('Import zálohy (nahrazení)', async () => {
    await go('/nastaveni/zaloha');
    await page.getByRole('heading', { name: 'Záloha a obnovení' }).waitFor();
    await page.locator('input[type=file][accept*=zip]').setInputFiles(backupPath);
    await sheet().getByText('Kontrola integrity proběhla bez chyb.').waitFor();
    await sheet().getByRole('button', { name: 'Obnovit a nahradit data', exact: true }).click();
    await page.getByLabel('Potvrzovací text').fill('OBNOVIT');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Obnovit', exact: true }).click();
    await toast('Data byla obnovena');
    await go('/clenove');
    await page.getByText('Jana Nováková').waitFor();
    await go('/dokumenty');
    await page.getByText('Cestovní pas Jana').waitFor();
  });

  await t('Obnovená příloha je čitelná', async () => {
    const ok = await page.evaluate(async () => {
      const req = indexedDB.open('rodina');
      const dbh = await new Promise((r) => { req.onsuccess = () => r(req.result); });
      const tx = dbh.transaction('fileData');
      const all = await new Promise((r) => { const q = tx.objectStore('fileData').getAll(); q.onsuccess = () => r(q.result); });
      const texts = await Promise.all(all.map((f) => f.blob.text()));
      dbh.close();
      return texts.some((s) => s.startsWith('%PDF'));
    });
    if (!ok) throw new Error('PDF příloha po obnově chybí');
  });

  await t('Import šifrované zálohy (heslo)', async () => {
    await go('/nastaveni/zaloha');
    await page.getByRole('heading', { name: 'Záloha a obnovení' }).waitFor();
    await page.locator('input[type=file][accept*=zip]').setInputFiles(encPath);
    await sheet().getByText('Záloha je zašifrovaná.').waitFor();
    await sheet().getByLabel('Heslo').fill('spatne');
    await sheet().getByRole('button', { name: 'Odemknout', exact: true }).click();
    await sheet().getByText('Nesprávné heslo').waitFor();
    await sheet().getByLabel('Heslo').fill('TajneHeslo123');
    await sheet().getByRole('button', { name: 'Odemknout', exact: true }).click();
    await sheet().getByText('Kontrola integrity proběhla bez chyb.').waitFor();
    await page.keyboard.press('Escape');
  });

  await t('Kontrola integrity', async () => {
    await go('/nastaveni/uloziste');
    await page.getByRole('button', { name: 'Zkontrolovat databázi a soubory', exact: true }).click();
    await page.getByText(/Databáze je v pořádku/).waitFor();
  });

  await t('Offline režim (service worker)', async () => {
    await go('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByText('Čisté jmění').waitFor();
    await go('/cestovani');
    await page.getByRole('heading', { name: 'Cestování' }).waitFor();
    await page.getByText('Portugalsko').first().waitFor();
    await ctx.setOffline(false);
  });

  if (SHOTS) {
    await t('Screenshoty (iPhone, iPad, desktop)', async () => {
      const views = [['/', 'prehled'], ['/finance', 'finance'], ['/majetek', 'majetek'], ['/dokumenty', 'dokumenty'], ['/cestovani', 'cestovani'], ['/clenove', 'clenove'], ['/prijem', 'prijem'], ['/nastaveni/zaloha', 'zaloha']];
      for (const [hash, name] of views) { await go(hash); await page.waitForTimeout(400); await page.screenshot({ path: join(SHOTS, `desktop-${name}.png`), fullPage: true }); }
      const state = await ctx.storageState();
      for (const [dev, label] of [['iPhone 15', 'iphone'], ['iPad (gen 7)', 'ipad']]) {
        const c2 = await browser.newContext({ ...devices[dev], locale: 'cs-CZ' });
        const p2 = await c2.newPage();
        await p2.goto(URL);
        // přenesení dat: obnovení zálohy v novém kontextu
        await p2.goto(URL + '#/nastaveni/zaloha');
        await p2.locator('input[type=file][accept*=zip]').setInputFiles(backupPath);
        await p2.locator('[data-sheet]').getByRole('button', { name: 'Obnovit a nahradit data', exact: true }).click();
        await p2.getByLabel('Potvrzovací text').fill('OBNOVIT');
        await p2.getByRole('alertdialog').getByRole('button', { name: 'Obnovit', exact: true }).click();
        await p2.getByText('Data byla obnovena').first().waitFor();
        for (const [hash, name] of views.slice(0, 5)) { await p2.goto(URL + '#' + hash); await p2.waitForTimeout(400); await p2.screenshot({ path: join(SHOTS, `${label}-${name}.png`) }); }
        await c2.close();
      }
      void state;
    });
  }
} catch (e) {
  console.log('FAIL');
  console.error(e.message);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'failure.png'), fullPage: true });
  errors.push('test: ' + e.message);
  await browser.close();
  console.error('\nChyby:\n' + errors.join('\n'));
  process.exit(1);
}

await browser.close();
const relevant = errors.filter((e) => !/favicon|Failed to load resource.*(offline|ERR_INTERNET_DISCONNECTED)/i.test(e));
if (relevant.length) {
  console.error('\nChyby v konzoli:\n' + relevant.join('\n'));
  process.exit(1);
}
console.log(`\nVšech ${step} kroků prošlo.`);
