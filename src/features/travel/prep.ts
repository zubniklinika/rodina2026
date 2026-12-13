/**
 * Příprava na cestu: seznam „zařídit“ a „sbalit“ podle typu cesty, dopravy a destinace,
 * a potřebné cestovní doklady pro členy rodiny.
 */
import type { DocumentRecord, Member, Trip, TripKind, TripTask, TripToll, TripTransport } from '../../db/types';
import { uid } from '../../lib/id';
import { EU, inIdZone } from './geo';

export const KIND_LABEL: Record<TripKind, string> = { summer: 'Letní dovolená', ski: 'Zimní – lyže', xc: 'Zimní – běžky', bike: 'Na kole', kite: 'Kitesurfing', other: 'Jiná cesta' };
export const KIND_COLOR: Record<TripKind, string> = { summer: '#ff9500', ski: '#5ac8fa', xc: '#5ac8fa', bike: '#34c759', kite: '#30b0c7', other: '#8e8e93' };
export const TRANSPORT_LABEL: Record<TripTransport, string> = { car: 'Autem', plane: 'Letecky', other: 'Jinak' };

type Tpl = { key: string; text: string; group: 'arrange' | 'pack'; url?: string; when?: (c: Ctx) => boolean };
type Ctx = { kind: TripKind; mode?: TripTransport; kids: boolean; outsideEu: boolean; outsideIdZone: boolean; winter: boolean };

const T: Tpl[] = [
  // ---- zařídit ----
  { key: 'a-insurance', group: 'arrange', text: 'Cestovní pojištění', when: (c) => !['ski', 'xc', 'bike', 'kite'].includes(c.kind) },
  { key: 'a-insurance-winter', group: 'arrange', text: 'Cestovní pojištění včetně zimních sportů', when: (c) => c.kind === 'ski' || c.kind === 'xc' },
  { key: 'a-insurance-bike', group: 'arrange', text: 'Cestovní pojištění včetně cyklistiky / MTB', when: (c) => c.kind === 'bike' },
  { key: 'a-insurance-kite', group: 'arrange', text: 'Cestovní pojištění včetně kitesurfingu (rizikové sporty)', when: (c) => c.kind === 'kite' },
  { key: 'a-docs', group: 'arrange', text: 'Zkontrolovat platnost dokladů všech, kdo jedou' },
  { key: 'a-ehic', group: 'arrange', text: 'Kartičky zdravotní pojišťovny (EHIC) pro všechny', when: (c) => !c.outsideEu },
  { key: 'a-entry', group: 'arrange', text: 'Ověřit vstupní podmínky a víza (MZV)', url: 'https://mzv.gov.cz/jnp/cz/cestujeme/index.html', when: (c) => c.outsideIdZone },
  { key: 'a-drozd', group: 'arrange', text: 'Registrace v systému DROZD', url: 'https://drozd.mzv.cz', when: (c) => c.outsideEu },
  { key: 'a-money', group: 'arrange', text: 'Místní měna, karta s výhodnými platbami v zahraničí', when: (c) => c.outsideEu },
  { key: 'a-accommodation', group: 'arrange', text: 'Potvrdit ubytování a čas příjezdu' },
  { key: 'a-home', group: 'arrange', text: 'Hlídání domu, zvířat, zalévání, pošta' },
  { key: 'a-car-service', group: 'arrange', text: 'Kontrola auta – pneu, olej, kapaliny, světla', when: (c) => c.mode === 'car' },
  { key: 'a-car-winter', group: 'arrange', text: 'Zimní pneumatiky a sněhové řetězy', when: (c) => c.mode === 'car' && c.winter },
  { key: 'a-car-kit', group: 'arrange', text: 'Povinná výbava auta (vesty pro všechny, trojúhelník, lékárnička)', when: (c) => c.mode === 'car' },
  { key: 'a-car-greencard', group: 'arrange', text: 'Zelená karta (doklad o pojištění auta)', when: (c) => c.mode === 'car' },
  { key: 'a-car-maps', group: 'arrange', text: 'Stáhnout offline mapy, naplánovat zastávky', when: (c) => c.mode === 'car' },
  { key: 'a-flight-checkin', group: 'arrange', text: 'Online check-in (obvykle 24–48 h před odletem)', when: (c) => c.mode === 'plane' },
  { key: 'a-flight-boarding', group: 'arrange', text: 'Palubní vstupenky do mobilu (Wallet)', when: (c) => c.mode === 'plane' },
  { key: 'a-flight-parking', group: 'arrange', text: 'Doprava na letiště / parkování', when: (c) => c.mode === 'plane' },
  { key: 'a-flight-luggage', group: 'arrange', text: 'Zkontrolovat limity zavazadel', when: (c) => c.mode === 'plane' },
  { key: 'a-ski-pass', group: 'arrange', text: 'Skipasy (online předem bývají levnější)', when: (c) => c.kind === 'ski' },
  { key: 'a-ski-service', group: 'arrange', text: 'Servis lyží – broušení hran, vosk', when: (c) => c.kind === 'ski' },
  { key: 'a-ski-school', group: 'arrange', text: 'Lyžařská školka / instruktor pro děti', when: (c) => c.kind === 'ski' && c.kids },
  { key: 'a-ski-rent', group: 'arrange', text: 'Půjčovna vybavení (pokud nevezeme vlastní)', when: (c) => c.kind === 'ski' },
  { key: 'a-xc-service', group: 'arrange', text: 'Servis a mazání běžek', when: (c) => c.kind === 'xc' },
  { key: 'a-xc-tracks', group: 'arrange', text: 'Ověřit stav stop a běžeckých tratí', when: (c) => c.kind === 'xc' },
  { key: 'a-bike-service', group: 'arrange', text: 'Servis kol – brzdy, řazení, pláště, řetěz', when: (c) => c.kind === 'bike' },
  { key: 'a-bike-carry', group: 'arrange', text: 'Nosič na kola, zámky na nosič', when: (c) => c.kind === 'bike' && c.mode === 'car' },
  { key: 'a-bike-plane', group: 'arrange', text: 'Přeprava kol v letadle – přihlásit, box nebo obal', when: (c) => c.kind === 'bike' && c.mode === 'plane' },
  { key: 'a-bike-routes', group: 'arrange', text: 'Naplánovat trasy a nahrát do navigace / hodinek', when: (c) => c.kind === 'bike' },
  { key: 'a-bike-rent', group: 'arrange', text: 'Půjčovna kol / elektrokol (pokud nevezeme vlastní)', when: (c) => c.kind === 'bike' },
  { key: 'a-kite-wind', group: 'arrange', text: 'Sledovat předpověď větru (Windy, Windguru)', url: 'https://www.windy.com', when: (c) => c.kind === 'kite' },
  { key: 'a-kite-school', group: 'arrange', text: 'Kitová škola / kurz / instruktor', when: (c) => c.kind === 'kite' },
  { key: 'a-kite-rent', group: 'arrange', text: 'Půjčovna vybavení (pokud nevezeme vlastní)', when: (c) => c.kind === 'kite' },
  { key: 'a-kite-plane', group: 'arrange', text: 'Kitové vybavení jako sportovní zavazadlo k letence', when: (c) => c.kind === 'kite' && c.mode === 'plane' },
  { key: 'a-kite-spot', group: 'arrange', text: 'Zjistit pravidla spotu (kde se smí startovat, sezónní zákazy)', when: (c) => c.kind === 'kite' },
  { key: 'a-summer-trips', group: 'arrange', text: 'Tipy na výlety a pláže, případně rezervace', when: (c) => c.kind === 'summer' },
  // ---- sbalit ----
  { key: 'p-docs', group: 'pack', text: 'Doklady (občanky / pasy), kartičky pojišťovny' },
  { key: 'p-wallet', group: 'pack', text: 'Peněženka, platební karty, hotovost' },
  { key: 'p-chargers', group: 'pack', text: 'Nabíječky a powerbanka' },
  { key: 'p-meds', group: 'pack', text: 'Léky a lékárnička' },
  { key: 'p-toiletry', group: 'pack', text: 'Kosmetická taštička' },
  { key: 'p-clothes', group: 'pack', text: 'Spodní prádlo, ponožky, pyžamo' },
  { key: 'p-kids-meds', group: 'pack', text: 'Dětské léky (horečka, průjem, alergie)', when: (c) => c.kids },
  { key: 'p-kids-fun', group: 'pack', text: 'Zábava a svačiny na cestu pro děti', when: (c) => c.kids },
  { key: 'p-car-docs', group: 'pack', text: 'Řidičák a technický průkaz auta', when: (c) => c.mode === 'car' },
  { key: 'p-car-seats', group: 'pack', text: 'Autosedačky', when: (c) => c.mode === 'car' && c.kids },
  { key: 'p-plane-liquids', group: 'pack', text: 'Tekutiny do 100 ml v průhledném sáčku', when: (c) => c.mode === 'plane' },
  { key: 'p-plane-pillow', group: 'pack', text: 'Polštářek a mikina do letadla', when: (c) => c.mode === 'plane' },
  { key: 'p-adapter', group: 'pack', text: 'Adaptér do zásuvky', when: (c) => c.outsideEu },
  { key: 'p-ski-skis', group: 'pack', text: 'Lyže a hůlky', when: (c) => c.kind === 'ski' },
  { key: 'p-ski-boots', group: 'pack', text: 'Lyžáky', when: (c) => c.kind === 'ski' },
  { key: 'p-ski-helmet', group: 'pack', text: 'Helmy a lyžařské brýle', when: (c) => c.kind === 'ski' },
  { key: 'p-ski-clothes', group: 'pack', text: 'Lyžařské bundy a kalhoty', when: (c) => c.kind === 'ski' },
  { key: 'p-winter-base', group: 'pack', text: 'Termoprádlo a funkční vrstvy', when: (c) => c.winter },
  { key: 'p-winter-gloves', group: 'pack', text: 'Rukavice (2 páry), čepice, nákrčník / kukla', when: (c) => c.winter },
  { key: 'p-winter-sun', group: 'pack', text: 'Krém s UV faktorem a balzám na rty', when: (c) => c.winter },
  { key: 'p-winter-boots', group: 'pack', text: 'Teplé boty do města', when: (c) => c.winter },
  { key: 'p-ski-warmers', group: 'pack', text: 'Ohřívače rukou', when: (c) => c.kind === 'ski' },
  { key: 'p-xc-skis', group: 'pack', text: 'Běžky a hůlky', when: (c) => c.kind === 'xc' },
  { key: 'p-xc-boots', group: 'pack', text: 'Boty na běžky', when: (c) => c.kind === 'xc' },
  { key: 'p-xc-wax', group: 'pack', text: 'Vosky, korek, stírátko', when: (c) => c.kind === 'xc' },
  { key: 'p-xc-thermos', group: 'pack', text: 'Termoska a batoh / ledvinka', when: (c) => c.kind === 'xc' },
  { key: 'p-xc-lamp', group: 'pack', text: 'Čelovka', when: (c) => c.kind === 'xc' },
  { key: 'p-bike-bikes', group: 'pack', text: 'Kola a přilby', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-clothes', group: 'pack', text: 'Cyklo oblečení, rukavice, větrovka', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-repair', group: 'pack', text: 'Náhradní duše, lepení, pumpička, multiklíč', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-lights', group: 'pack', text: 'Světla a nabíječky (i k elektrokolům)', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-lock', group: 'pack', text: 'Zámky na kola', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-water', group: 'pack', text: 'Lahve / camelbak, tyčinky', when: (c) => c.kind === 'bike' },
  { key: 'p-bike-glasses', group: 'pack', text: 'Cyklo brýle a opalovací krém', when: (c) => c.kind === 'bike' },
  { key: 'p-kite-kites', group: 'pack', text: 'Kity a bar s lajnami', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-board', group: 'pack', text: 'Prkno, ploutvičky, footstrapy', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-harness', group: 'pack', text: 'Trapéz (harness)', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-wetsuit', group: 'pack', text: 'Neopren a boty do vody', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-safety', group: 'pack', text: 'Helma a impact vesta', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-pump', group: 'pack', text: 'Pumpa na kite a opravná sada', when: (c) => c.kind === 'kite' },
  { key: 'p-kite-sun', group: 'pack', text: 'Lycra / UV triko, opalovací krém, brýle s páskem', when: (c) => c.kind === 'kite' },
  { key: 'p-sum-swim', group: 'pack', text: 'Plavky (2×)', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-sun', group: 'pack', text: 'Opalovací krém a krém po opalování', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-hat', group: 'pack', text: 'Sluneční brýle, kšiltovky / klobouky', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-towel', group: 'pack', text: 'Plážové osušky', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-shoes', group: 'pack', text: 'Boty do vody', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-repel', group: 'pack', text: 'Repelent', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-snorkel', group: 'pack', text: 'Šnorchl a brýle do vody', when: (c) => c.kind === 'summer' },
  { key: 'p-sum-kids', group: 'pack', text: 'Rukávky / kruh a hračky na pláž', when: (c) => c.kind === 'summer' && c.kids },
  { key: 'p-sum-evening', group: 'pack', text: 'Mikina na večer', when: (c) => c.kind === 'summer' },
];

export function age(birth: string | undefined, on: string) {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--;
  return a;
}
const CHILD_ROLE = /dcer|syn|dít|dite|děti|deti|vnuk|vnučk|kid|child/i;
export function isChild(m: Member, on: string) {
  const a = age(m.birthDate, on);
  if (a !== null) return a < 18;
  return CHILD_ROLE.test(m.role ?? '');
}

export function buildChecklist(trip: Pick<Trip, 'kind' | 'transportMode' | 'place' | 'startDate' | 'checklist'>, members: Member[], tolls: TripToll[] = []): TripTask[] {
  const kind = trip.kind ?? 'other';
  const cc = trip.place?.countryCode;
  const ctx: Ctx = {
    kind, mode: trip.transportMode, kids: members.some((m) => isChild(m, trip.startDate)),
    outsideEu: !!cc && !EU.has(cc), outsideIdZone: !inIdZone(cc), winter: kind === 'ski' || kind === 'xc',
  };
  const wanted: Tpl[] = T.filter((t) => !t.when || t.when(ctx));
  if (trip.transportMode === 'car') {
    for (const t of tolls.filter((x) => x.kind === 'vignette' && x.included)) {
      wanted.splice(wanted.findIndex((w) => w.key === 'a-car-service'), 0, { key: `a-vignette-${t.countryCode}`, group: 'arrange', text: `${t.title} – koupit na oficiálním e-shopu`, url: t.url });
    }
  }
  const old = trip.checklist ?? [];
  const oldByKey = new Map(old.filter((x) => x.key).map((x) => [x.key!, x]));
  const wantedKeys = new Set(wanted.map((w) => w.key));
  const result: TripTask[] = wanted.map((w) => {
    const o = oldByKey.get(w.key);
    return o ? { ...o, text: w.text, url: w.url, group: w.group } : { id: uid(), key: w.key, text: w.text, group: w.group, url: w.url, done: false };
  });
  // hotové automatické položky, které už nejsou potřeba, a všechny vlastní položky zůstávají
  for (const o of old) if (!o.key || (!wantedKeys.has(o.key) && o.done)) result.push(o);
  return result;
}

// ---------- Cestovní doklady ----------
export type DocKind = 'id' | 'passport';
const PASSPORT_RE = /\bpas\b|\bpasu\b|\bpasy\b|cestovn[ií] pas|passport|reisepass/i;
const ID_RE = /ob[cč]ansk|\bOP\b|identity card|personalausweis/i;

export function docKindOf(d: Pick<DocumentRecord, 'title' | 'tags'>): DocKind | null {
  const s = [d.title, ...(d.tags ?? [])].join(' ');
  if (PASSPORT_RE.test(s)) return 'passport';
  if (ID_RE.test(s)) return 'id';
  return null;
}

export type DocNeed = {
  member: Member;
  need: DocKind;
  child: boolean;
  doc?: DocumentRecord;
  /** Druhý doklad, který člen má (např. pas, když stačí občanka). */
  alt?: DocumentRecord;
  status: 'ok' | 'missing' | 'expired' | 'expiring';
  message?: string;
};

/**
 * EU / Schengen: dospělí občanka, děti pas. Mimo EU: pasy pro všechny.
 * Mimo EU se kontroluje i platnost 6 měsíců po návratu (vyžaduje řada zemí).
 */
export function travelDocNeeds(trip: Pick<Trip, 'place' | 'startDate' | 'endDate'>, members: Member[], docs: DocumentRecord[]): DocNeed[] {
  const idZone = inIdZone(trip.place?.countryCode);
  const plus6 = new Date(trip.endDate); plus6.setMonth(plus6.getMonth() + 6);
  const sixMonths = plus6.toISOString().slice(0, 10);
  return members.map((m) => {
    const child = isChild(m, trip.startDate);
    const need: DocKind = idZone && !child ? 'id' : 'passport';
    const mine = docs.filter((d) => !d.archived && d.memberIds.includes(m.id));
    const pick = (k: DocKind): DocumentRecord | undefined => mine.filter((d) => docKindOf(d) === k).sort((a, b) => (b.expiryDate ?? '9999').localeCompare(a.expiryDate ?? '9999'))[0];
    let doc = pick(need);
    let alt = pick(need === 'id' ? 'passport' : 'id');
    // dospělý v EU bez občanky, ale s platným pasem – pas stačí
    if (!doc && need === 'id' && alt) { doc = alt; alt = undefined; }
    let status: DocNeed['status'] = 'ok';
    let message: string | undefined;
    if (!doc) { status = 'missing'; message = need === 'passport' ? 'Chybí cestovní pas' : 'Chybí občanský průkaz'; }
    else if (doc.expiryDate && doc.expiryDate < trip.endDate) { status = 'expired'; message = 'Platnost skončí před návratem'; }
    else if (!idZone && doc.expiryDate && doc.expiryDate < sixMonths) { status = 'expiring'; message = 'Méně než 6 měsíců platnosti po návratu'; }
    return { member: m, need, child, doc, alt, status, message };
  });
}
