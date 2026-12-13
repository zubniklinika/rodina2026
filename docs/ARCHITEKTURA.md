# Architektura aplikace RODINA

## Přehled

```
src/
├── main.tsx, App.tsx        vstup, směrování (HashRouter), ochrana chyb, PWA, motiv
├── pwa.ts                   registrace service workeru, nabídka aktualizace
├── styles/                  tokens.css (designové tokeny), index.css (Tailwind)
├── ui/                      DESIGN SYSTÉM – sdílené komponenty bez vazby na data
├── layout/                  AppShell (postranní panel / spodní lišta), navigace
├── components/              aplikační komponenty: přílohy, výběr členů a kategorií,
│                            správce kategorií, vlastní pole, editor záznamu, grafy
├── db/
│   ├── types.ts             datový model (TypeScript)
│   ├── db.ts                Dexie schéma, verze, migrace
│   ├── seed.ts              výchozí kategorie
│   └── repo.ts              CRUD, duplikace, archivace, mazání, úklid souborů, historie
├── lib/
│   ├── backup.ts            export/import ZIP, manifest, SHA-256, šifrování, integrita
│   ├── files.ts             ukládání příloh, validace, komprese fotek, kapacita úložiště
│   ├── finance.ts           pravidelné platby, souhrny, výročí
│   ├── format.ts            formátování (CZK, data), vyhledávání bez diakritiky
│   └── hooks.ts             živé dotazy, nastavení, URL souborů, koncepty formulářů
├── features/                moduly: dashboard, finance, assets, documents, travel,
│                            members, inbox, settings, search
└── test/                    unit testy (Vitest + fake-indexeddb)
```

Každý modul je načítán líně (code splitting). Všechny obrazovky čtou data přes `useLiveQuery` (Dexie) – po každém zápisu se UI automaticky aktualizuje.

## Databázový model (IndexedDB „rodina“, schéma v1)

Všechny záznamy mají `id` (UUID), `createdAt`, `updatedAt`, `archived` (0/1), volitelně `createdBy` a `custom` (hodnoty vlastních polí).

| Tabulka | Klíčové údaje | Indexy |
|---|---|---|
| `members` | jméno, příjmení, foto (`photoId`), narození, kontakty, role, barva, poznámka, přílohy, `userId` (budoucí účet) | lastName, archived |
| `categories` | `scope` (finance/asset/document), název, barva, `parentId` (podkategorie/podsložky), pořadí, `direction` u financí | scope, parentId |
| `transactions` | název, částka, datum, `direction`, `paymentType`, kategorie, člen, účet, `recurringId`, poznámka, přílohy | date, direction, categoryId, memberId, accountId |
| `recurring` | název, částka, frekvence, začátek/konec, `nextDate`, aktivní, kategorie, člen, účet | nextDate, active |
| `accounts` | název, typ, instituce, číslo, zůstatek, měna, vlastníci | type |
| `liabilities` | název, typ, věřitel, jistina, zůstatek, sazba, splátka, termíny, dlužníci | type |
| `assets` | název, typ, kategorie, pořízení, cena, aktuální hodnota, `valuations[]`, vlastníci + podíly, fotky, dokumenty | type, categoryId |
| `documents` | název, složka, číslo, vydání, platnost, `remindDays`, členové, štítky, soubory | categoryId, expiryDate, *memberIds |
| `trips` | název, destinace, termíny, členové, doprava, ubytování, rozpočet, `bookings[]`, `itinerary[]`, `expenses[]`, `contacts[]`, fotky, dokumenty | startDate, endDate, *memberIds |
| `events` | termín/výročí, datum, člen, `yearly` | date, memberId |
| `inbox` | název, poznámka, soubory, `status` (new/filed), `filedTo` | status |
| `files` | metadata souboru: název, MIME, velikost, SHA-256 | createdAt |
| `fileData` | binární obsah (`Blob`) – oddělený od metadat kvůli rychlosti výpisů | – |
| `activity` | historie změn (max. 1000 posledních) | ts, entity |
| `settings` | klíč/hodnota: `sectionNames`, `customFields`, `theme`, `lastBackupAt` | key |

**Soubory a odkazy.** Záznamy odkazují na soubory přes pole ID (`attachments`, `photoIds`, `photoId`, `bookings[].attachments`). Jeden soubor může sdílet více záznamů (např. po duplikaci). Soubor se smaže až ve chvíli, kdy na něj nic neodkazuje (`deleteFilesIfUnreferenced`); při startu aplikace probíhá úklid osiřelých souborů.

**Mazání.** Výchozí akcí je archivace (vratná). Trvalé smazání vyžaduje potvrzení a odstraní odkazy v ostatních tabulkách (např. smazaný člen se odebere z cest a dokumentů; smazaná kategorie nechá záznamy bez kategorie).

## Verze schématu a migrace

- `SCHEMA_VERSION` v `db/db.ts`. Nová verze = nový blok `this.version(n).stores(...).upgrade(tx => …)`. Dexie provede migraci nad existujícími daty – **data se při aktualizaci nikdy nemažou**.
- Zálohy nesou `schemaVersion`; `migrateBackup()` v `lib/backup.ts` převede starší zálohu na aktuální schéma. Záloha z novější verze aplikace se odmítne.
- Pokud je databáze z novější verze (např. starý kód v cache), aplikace zobrazí hlášku místo poškození dat. Service worker nabízí aktualizaci a novou verzi aktivuje až po potvrzení uživatelem.

## Budoucí uživatelské účty

Model je připraven: `BaseRecord.createdBy`, `Member.userId`, `ownerIds` u účtů, závazků a majetku. Přístupová práva lze doplnit jako novou tabulku `users`/`permissions` a filtr ve vrstvě `repo.ts`, bez změny UI komponent.

## Bezpečnost a stabilita

- **Validace formulářů** – povinná pole, kladné částky, logická posloupnost dat, e-mail, rozsahy.
- **Transakce** – vytvoření, úprava, mazání (vč. úklidu odkazů) a import probíhají v transakcích IndexedDB; import je atomický.
- **Přílohy** – povolené typy (PDF, obrázky, kancelářské dokumenty…), limit 50 MB, sanitizace názvů, SHA-256. HTML/SVG/skripty jsou zakázány; náhled v prohlížeči jen pro bezpečné typy (PDF, obrázky, text), ostatní se stahují.
- **Kapacita** – kontrola volného místa před uložením souboru, žádost o trvalé úložiště (`navigator.storage.persist`), upozornění při zaplnění > 80 %.
- **Integrita** – Nastavení → Úložiště: kontrola metadat a obsahu souborů, kontrolních součtů, neplatných odkazů; bezpečná oprava bez mazání záznamů.
- **Koncepty** – rozepsaný formulář se průběžně ukládá do `sessionStorage` a obnoví se po nechtěném zavření.
- **Chyby** – Error Boundary zachytí chybu zobrazení; data zůstávají v bezpečí.

## PWA a offline

`vite-plugin-pwa` (Workbox, `generateSW`) předem uloží do cache všechny soubory aplikace; navigace má fallback na `index.html`. Aplikace tak po první návštěvě funguje zcela offline. Aktualizace: při nové verzi se zobrazí banner „Aktualizovat“.

## Testy

- `npm test` – Vitest + fake-indexeddb: CRUD, duplikace, archivace, mazání s úklidem souborů a odkazů, export/import, šifrování, poškozená záloha, záloha z novější verze, atomicita importu, výpočty pravidelných plateb, formátování částek.
- `npm run test:e2e` – Playwright: 27 kroků celé aplikace v reálném prohlížeči včetně exportu, smazání dat, obnovy, šifrované zálohy a offline režimu přes service worker.
