# RODINA

Rodinný informační a organizační systém – finance, majetek, dokumenty, cestování a členové rodiny na jednom místě.

- **Offline PWA** – funguje bez internetu, lze nainstalovat na iPhone, iPad i počítač.
- **Data v zařízení** – lokální databáze IndexedDB (Dexie.js), žádné placené služby.
- **Volitelná šifrovaná synchronizace** mezi zařízeními (iPad, iPhone) – data se šifrují v zařízení heslem rodiny, server (Supabase, EU) vidí jen nečitelný obsah.
- **Ruční zálohy** do ZIP (volitelně šifrované heslem), ukládání např. do iCloud Drive.
- Design inspirovaný iOS, světlý i tmavý režim, responzivní rozhraní (spodní lišta na iPhonu, postranní panel na iPadu a počítači).

Technologie: React 19, TypeScript, Vite, Tailwind CSS 4, Dexie.js / IndexedDB, vite-plugin-pwa (Workbox service worker), Lucide, Recharts, fflate (ZIP), Web Crypto API.

---

## Co je hotové

| Sekce | Funkce |
|---|---|
| **Přehled** | Finance aktuálního měsíce + graf 6 měsíců, hodnota majetku a čisté jmění, nejbližší pravidelné platby, důležité termíny (narozeniny, výročí, konce platnosti dokumentů, odjezdy), poslední dokumenty, cesty, poslední aktivita, připomínka zálohy, upozornění na plné úložiště a na položky k zařazení. |
| **Rodinné finance** | Příjmy a výdaje (název, částka, datum, kategorie, typ platby, člen rodiny, účet, poznámka, přílohy, vlastní pole). Pravidelné platby (týdně / měsíčně / čtvrtletně / pololetně / ročně) se zaúčtováním jedním klepnutím. Účty a finanční produkty. Úvěry a závazky s průběhem splácení. Přehled: měsíc/rok, bilance, míra úspor, graf 12 měsíců, struktura výdajů/příjmů podle kategorií, majetková bilance, měsíční a roční souhrn. |
| **Majetek** | Nemovitosti, automobily, finanční majetek, investice, ostatní. Pořizovací cena, aktuální hodnota, historie ocenění s grafem, vlastníci a podíly spoluvlastníků, fotografie, dokumenty, poznámky. Celková hodnota a struktura majetku. |
| **Dokumenty** | Složky a podsložky (výchozích 10 kategorií + vlastní), rychlé nahrání (každý soubor = dokument), přejmenování, přesun mezi složkami, číslo dokladu, datum vydání, platnost s upozorněním X dní předem, štítky, přiřazení členům, vyhledávání podle názvu, složky, data, roku. |
| **Cestování** | Typ cesty (letní dovolená, zimní – lyže / běžky), našeptávání destinací (oblíbená střediska a letoviska i bez internetu, online i města, ulice, adresy a hotely), náhled mapy s odkazem do Apple Map, doprava autem nebo letecky. U cesty autem trasa, průjezdné země a dálniční poplatky (známky, mýtné podle km, tunely) započtené do nákladů. Počasí v době cesty (předpověď / obvyklé počasí), web ubytování, cestovní doklady členů (EU: občanky dospělí, pasy děti; mimo EU pasy všichni) s kontrolou platnosti, příprava „zařídit / sbalit“ podle typu cesty. Rezervace, itinerář, náklady, kontakty, fotografie, dokumenty. |
| **Členové rodiny** | Profil s fotografií, datem narození, kontakty, rolí, poznámkami, důležitými termíny, soubory; přehled přidružených financí, dokumentů a cest. |
| **Centrální příjem** | Rychlé uložení poznámky, fotky (i z fotoaparátu), účtenky nebo souboru. Pozdější zařazení: nový dokument, výdaj/příjem, nebo přiložení k majetku / cestě / členovi. |
| **Nastavení** | Šifrovaná synchronizace, záloha a obnovení, úložiště a kontrola integrity, archiv, historie aktivit, kategorie (název, barva, podkategorie, pořadí, mazání), vlastní pole, přejmenování sekcí, termíny, motiv (auto/světlý/tmavý), smazání všech dat. |

### Společné pro všechny záznamy
Přidání · detail · úprava všech údajů · okamžité uložení do databáze · duplikování · archivace (s možností „Zpět“) · trvalé smazání s potvrzením · přílohy (přidání, otevření, stažení, přejmenování, odebrání, přetažení myší, fotoaparát) · vyhledávání (bez ohledu na diakritiku) · filtrování · řazení · globální vyhledávání (⌘K) · validace formulářů · koncept rozepsaného formuláře se ukládá automaticky.

---

## Spuštění

Požadavky: Node.js 20+ (doporučeno 22).

```bash
npm install
npm run dev        # vývojový server na http://localhost:5173
```

Produkční sestavení a náhled (včetně service workeru):

```bash
npm run build
npm run preview    # http://localhost:4173
```

Testy:

```bash
npm test           # unit testy (databáze, CRUD, záloha/obnova, šifrování, finance)
npm run build && npx vite preview --port 4173 &
npm run test:e2e   # end-to-end test v Chromiu (27 kroků vč. offline režimu)
```

Ikony aplikace se generují z `public/favicon.svg` příkazem `npm run icons` (vyžaduje Playwright).

---

## Nasazení na GitHub Pages

1. Vytvořte na GitHubu nový repozitář (např. `rodina`) – může být i soukromý (Pages pro soukromé repozitáře vyžaduje placený plán GitHubu; veřejný repozitář je zdarma a **neobsahuje žádná rodinná data**).
2. Nahrajte kód:
   ```bash
   git remote add origin https://github.com/<uzivatel>/rodina.git
   git push -u origin main
   ```
3. V repozitáři otevřete **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Workflow `.github/workflows/deploy.yml` při každém push do `main` spustí testy, sestaví aplikaci a nasadí ji. Adresa: `https://<uzivatel>.github.io/rodina/` (HTTPS zajišťuje GitHub).
5. Vlastní doména nebo repozitář `<uzivatel>.github.io`: v **Settings → Secrets and variables → Actions → Variables** nastavte `BASE_PATH` na `/`.

Aplikace používá směrování přes `#` (HashRouter), takže funguje na GitHub Pages bez úprav serveru. Manifest, ikony a offline cache se generují automaticky při sestavení.

### Instalace na zařízení
- **iPhone / iPad:** otevřete adresu v Safari → Sdílet → **Přidat na plochu**.
- **Mac:** Safari → Soubor → Přidat do Docku, nebo Chrome → ikona instalace v adresním řádku.

> Důležité: nainstalovaná aplikace (na ploše) má na iOS vlastní trvalé úložiště. Data otevřená jen v prohlížeči Safari může systém po 7 dnech nepoužívání smazat.

---

## Zálohování a obnova

**Záloha:** Nastavení → Záloha a obnovení → *Vytvořit a stáhnout zálohu*.
- Volitelně bez příloh (menší soubor) nebo šifrovaná heslem (AES-256-GCM, klíč z hesla přes PBKDF2-SHA256, 310 000 iterací).
- Na iPhonu/iPadu zvolte *Uložit do Souborů / iCloud* → **iCloud Drive**. Na Macu uložte stažený soubor do složky iCloud Drive.

**Obsah ZIP zálohy:**
```
manifest.json   verze aplikace, verze schématu DB, datum exportu, počty záznamů, seznam souborů se SHA-256
data.json       všechny tabulky databáze (JSON)
files/…         všechny přílohy a fotografie
README.txt      popis zálohy
```
Šifrovaná záloha je ZIP obsahující `rodina-encrypted.json` (parametry šifrování) a `payload.bin` (zašifrovaný vnitřní ZIP).

**Obnova:** Nastavení → Záloha a obnovení → *Importovat zálohu* → vyberte soubor (např. z iCloud Drive).
1. Ověří se formát, verze (záloha z novější verze aplikace se odmítne), kontrolní součty dat i všech souborů a počty záznamů.
2. Zobrazí se souhrn zálohy a nalezené problémy.
3. Zvolíte **Nahradit** (vyžaduje opsání slova OBNOVIT) nebo **Sloučit**.
4. Zápis probíhá v jedné databázové transakci – při chybě zůstanou původní data beze změny.

Doporučení: zálohujte alespoň jednou měsíčně; aplikace na přehledu připomene zálohu starší než 30 dní.

---

## Známé limity

- **Žádná synchronizace přes iCloud.** Webová aplikace nemá přístup ke CloudKit. Mezi zařízeními lze data přenášet šifrovanou synchronizací (vlastní služba Supabase, bezplatný tarif) nebo ručně zálohou a obnovou.
- Bezplatný projekt Supabase se po delší nečinnosti (cca týden bez použití) uspí; probudí se v administraci Supabase. Data v zařízeních tím nejsou dotčena.
- **Jedna databáze na zařízení a prohlížeč.** Data v Safari a v nainstalované aplikaci na ploše jsou na iOS oddělená.
- **Velikost úložiště** závisí na prohlížeči (obvykle stovky MB až jednotky GB). Fotografie větší než 1,5 MB se při uložení zmenší (max. 2560 px, JPEG). Limit jednoho souboru je 50 MB.
- **Velké zálohy** se vytvářejí v paměti – u stovek MB příloh může být export na starších iPhonech pomalý; lze použít zálohu bez příloh + občasnou plnou zálohu.
- **HEIC fotografie** se ukládají, ale náhled se nezobrazuje ve všech prohlížečích (otevřou se stažením).
- **Uživatelské účty a práva** nejsou v1 implementovány; datový model je připraven (`createdBy`, `userId`, `ownerIds`).
- Částky se evidují v CZK; účty mohou mít jinou měnu (souhrny počítají jen CZK, bez převodu kurzů).
- Upozornění na expiraci a termíny se zobrazují v aplikaci (na přehledu); systémové push notifikace bez serveru nejsou spolehlivé, proto nejsou použity.

---

## Dokumentace

- [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md) – architektura, databázový model, migrace, bezpečnost.
- [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) – designový systém sdílený s aplikací DOMÁCNOST.

## Soukromí

Repozitář obsahuje pouze zdrojový kód. Rodinná data, zálohy ani databáze se nikdy nenahrávají na GitHub (viz `.gitignore`) – existují pouze v zařízení uživatele, v jeho zálohách a (pokud ji zapne) šifrovaně v synchronizační službě.

**Synchronizace** (`src/sync/`): z e-mailu a hesla se v zařízení odvodí (PBKDF2 310 000 iterací → HKDF) přihlašovací tajemství a samostatný klíč AES-GCM 256. Server dostane jen přihlašovací tajemství, nikdy heslo ani šifrovací klíč. Každý záznam i příloha se šifruje před odesláním; tabulka na serveru je navíc chráněna Row Level Security. Zapomenuté heslo nelze obnovit. V kódu je jen veřejná adresa služby a veřejný („publishable“) klíč. Historie aktivit a datum poslední zálohy se nesynchronizují. Konflikty: vyhrává novější změna; nové zařízení se se serverem vždy jen sloučí a pojistka brání hromadnému mazání.

Online služby používá jen Cestování, a to pouze s názvem nebo souřadnicemi místa (žádná osobní data):
vyhledávání měst a počasí – Open-Meteo, vyhledávání ulic, adres a hotelů – Photon (komoot, nad OpenStreetMap), trasa autem – veřejný server OSRM, mapové podklady – OpenStreetMap.
Bez internetu funguje odhad trasy a poplatků z přibalených hranic států (Natural Earth, `scripts/build-countries.mjs`).
Ceny dálničních poplatků jsou v `src/features/travel/tolls.ts` (ceník 2026) – každý rok je potřeba je aktualizovat.
