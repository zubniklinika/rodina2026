/**
 * Rozpoznání údajů z textu účtenky, faktury nebo potvrzovacího e-mailu.
 *
 * Vstupem je text z OCR (sken), z PDF nebo z e-mailu. Výsledkem je návrh:
 * obchod, datum, celková částka, způsob platby, IČO, číslo dokladu a položky
 * rozdělené do kategorií. Uživatel návrh vždy zkontroluje před uložením.
 * Vše běží lokálně v zařízení.
 */

export type PaymentMethod = 'card' | 'cash' | 'transfer' | 'other';

export interface ParsedItem { name: string; qty: number; price: number; categoryId: string }

export interface ParsedReceipt {
  merchant?: string;
  date?: string; // YYYY-MM-DD
  total?: number;
  currency: string;
  paymentMethod?: PaymentMethod;
  ico?: string;
  invoiceNumber?: string;
  items: ParsedItem[];
  categoryId: string;
  /** 0–1: jak moc parser věří výsledku (počet nalezených údajů). */
  confidence: number;
}

// ---------- Kategorie účtenek (id odpovídají výchozím kategoriím v seed.ts) ----------

export const RC = {
  groceries: 'rcp-groceries', drugstore: 'rcp-drugstore', household: 'rcp-household', electronics: 'rcp-electronics', furniture: 'rcp-furniture',
  clothing: 'rcp-clothing', health: 'rcp-health', children: 'rcp-children', car: 'rcp-car', services: 'rcp-services',
  construction: 'rcp-construction', garden: 'rcp-garden', leisure: 'rcp-leisure', restaurant: 'rcp-restaurant', other: 'rcp-other',
} as const;

/** Klíčová slova položek (bez diakritiky, malými písmeny; stačí začátek slova). */
const ITEM_WORDS: [string, string[]][] = [
  [RC.children, ['plenk', 'pampers', 'huggies', 'detsk', 'hrack', 'lego', 'prikrm', 'hami ', 'nutrilon', 'beba', 'dudl', 'kojenec', 'pastelk', 'sesit', 'skolni', 'aktovk', 'penal']],
  [RC.health, ['ibalgin', 'paralen', 'nurofen', 'aspirin', 'vitamin', 'naplast', 'sirup', 'kapky', 'tablet', 'mast ', 'obvaz', 'teplomer', 'respirator', 'lek ', 'leky', 'probiotik', 'magnesium', 'hořčík', 'horcik', 'zinek', 'omega', 'kondom', 'test ', 'rouska', 'strepsils', 'olynth', 'muconasal', 'panadol', 'zodac', 'xyzal']],
  [RC.drugstore, ['praci', 'mydl', 'sampon', 'kondicioner', 'zubni', 'kartacek', 'toaletni', 'toal.', 'kapesnik', 'ubrous', 'jar ', 'savo', 'cistic', 'avivaz', 'deodorant', 'deo ', 'sprchov', 'krem', 'odlicov', 'vatov', 'tampon', 'vlozk', 'holic', 'zilet', 'pena ', 'gel ', 'pleny', 'domestos', 'persil', 'ariel', 'lenor', 'nivea', 'colgate', 'signal', 'tablety do mycky', 'kapsle', 'pytle', 'sacky', 'alobal', 'potravinova folie', 'pečící papír', 'peci papir', 'houbick']],
  [RC.car, ['natural', 'nafta', 'diesel', 'benzin', 'adblue', 'ad blue', 'lpg', 'cng', 'ostrikov', 'myti vozu', 'myti auta', 'autokosmetik', 'stěrač', 'sterac', 'motorovy olej', 'olej 5w', 'olej 0w', 'dalnicni', 'znamka', 'parkovn', 'pneu', 'verva', 'efecta', 'maxxmotion', 'evo ', 'v-power', 'super plus']],
  [RC.electronics, ['kabel', 'nabijeck', 'sluchatk', 'baterie', 'powerbank', 'usb', 'hdmi', 'mys ', 'klavesnic', 'monitor', 'notebook', 'tablet', 'iphone', 'samsung', 'televiz', 'reproduktor', 'pametova', 'sd karta', 'zarovk', 'led ', 'adapter', 'prodluzov']],
  [RC.clothing, ['tricko', 'triko', 'kalhot', 'mikin', 'bund', 'ponozk', 'boty', 'obuv', 'tenisk', 'saty', 'sukne', 'kosil', 'svetr', 'cepic', 'rukavic', 'spodni pradlo', 'podprsenk', 'pyzam', 'legin', 'jeans', 'dzin', 'plavk', 'sala ']],
  [RC.garden, ['hnojiv', 'substrat', 'semen', 'sazenic', 'kvetin', 'rostlin', 'travni', 'zahrad', 'kuru', 'postrik', 'kvetinac', 'mulc', 'hadice', 'sekack', 'bazen', 'chlor']],
  [RC.construction, ['barva', 'sroub', 'hmozdink', 'lepidl', 'silikon', 'tmel', 'stetec', 'valecek', 'penetrac', 'malt', 'cement', 'sadrokarton', 'vrtak', 'kabelaz', 'trubk', 'kolen', 'dlazb', 'obklad', 'lat ', 'prkno', 'osb', 'izolac', 'pasku', 'lepici paska', 'brusn', 'naradi']],
  [RC.furniture, ['stul', 'zidl', 'skrin', 'postel', 'matrac', 'polic', 'komod', 'sedack', 'kreslo', 'regal', 'lampa', 'zaclon', 'koberec', 'polstar', 'peřin', 'perin', 'povlec', 'deka', 'rucnik', 'zrcadl']],
  [RC.household, ['hrnek', 'talir', 'sklenic', 'hrnec', 'panev', 'nuz ', 'priborn', 'kos ', 'kbelik', 'mop', 'smetak', 'ramink', 'svick', 'dekorac', 'uloz', 'box ', 'dóza', 'doza', 'baterk']],
  [RC.leisure, ['vstupen', 'listek', 'kino', 'divadl', 'koncert', 'muzeum', 'bazen vstup', 'lanovk', 'skipas', 'knih', 'casopis', 'noviny', 'hra ', 'puzzle', 'spolecensk']],
  [RC.restaurant, ['menu', 'polevk', 'hlavni jidlo', 'dezert', 'espresso', 'cappuccino', 'latte', 'flat white', 'kava s', 'caj s', 'limonad', 'tocen', 'pivo 0,5', 'pivo 0.5', 'burger', 'pizza', 'kebab', 'obed', 'vecere', 'snidane', 'spropitne', 'dyško', 'dysko']],
  [RC.groceries, [
    'rohlik', 'chleb', 'chléb', 'bageta', 'houska', 'kolac', 'pecivo', 'mleko', 'mlek', 'jogurt', 'syr', 'eidam', 'gouda', 'mozzarell', 'tvaroh', 'smetan', 'maslo', 'margarin', 'vejce',
    'kure', 'kurec', 'veprov', 'hovezi', 'mlete', 'maso', 'sunk', 'salam', 'parky', 'klobas', 'slanin', 'ryb', 'losos', 'tunak',
    'banan', 'jablk', 'hrusk', 'pomeranc', 'mandarin', 'citron', 'hrozn', 'jahod', 'boruvk', 'meloun', 'avokad', 'kiwi', 'ovoce',
    'rajc', 'okurk', 'paprik', 'cibul', 'cesnek', 'mrkev', 'brambor', 'salat', 'zeli', 'brokolic', 'cuket', 'zelenin', 'zampion', 'houby',
    'testovin', 'spaget', 'ryze', 'mouk', 'cukr', 'sul ', 'olej', 'ocet', 'kecup', 'horcic', 'majonez', 'koreni', 'pepr', 'kava', 'caj ', 'kakao',
    'cokolad', 'susenk', 'oplatk', 'bonbon', 'zmrzlin', 'chips', 'brambur', 'orisk', 'musli', 'cornflakes', 'vlocky', 'med ', 'dzem', 'nutella',
    'voda', 'mattoni', 'magnesia', 'dzus', 'juice', 'limo', 'cola', 'sprite', 'fanta', 'pivo', 'plzen', 'kozel', 'radegast', 'budvar', 'vino', 'prosecco', 'rum', 'vodka', 'gin ',
    'pomazank', 'hummus', 'pesto', 'konzerv', 'polevka v sacku', 'bujon', 'kvasnic', 'drozd', 'prasek do peciva', 'vanilk', 'zakys', 'kefir', 'acidofil', 'pudink', 'smoothie',
  ]],
];

/** Obchod → výchozí kategorie (bez diakritiky, malými písmeny). */
const MERCHANTS: [string, string, string][] = [
  // [hledaný text, zobrazovaný název, kategorie]
  ['albert', 'Albert', RC.groceries], ['lidl', 'Lidl', RC.groceries], ['kaufland', 'Kaufland', RC.groceries], ['billa', 'Billa', RC.groceries],
  ['penny', 'Penny', RC.groceries], ['tesco', 'Tesco', RC.groceries], ['globus', 'Globus', RC.groceries], ['coop', 'COOP', RC.groceries],
  ['norma', 'Norma', RC.groceries], ['makro', 'Makro', RC.groceries], ['rohlik.cz', 'Rohlik.cz', RC.groceries], ['rohlik', 'Rohlik.cz', RC.groceries],
  ['kosik', 'Košík.cz', RC.groceries], ['zabka', 'Žabka', RC.groceries], ['hruska', 'Hruška', RC.groceries], ['flop', 'Flop', RC.groceries],
  ['tamda', 'Tamda', RC.groceries], ['jip', 'JIP', RC.groceries], ['bila', 'BILLA', RC.groceries],
  ['rossmann', 'Rossmann', RC.drugstore], ['dm drogerie', 'dm drogerie', RC.drugstore], ['dm-drogerie', 'dm drogerie', RC.drugstore], ['teta', 'TETA drogerie', RC.drugstore],
  ['notino', 'Notino', RC.drugstore],
  ['dr.max', 'Dr. Max', RC.health], ['dr. max', 'Dr. Max', RC.health], ['drmax', 'Dr. Max', RC.health], ['benu', 'BENU', RC.health], ['lekarna', 'Lékárna', RC.health],
  ['pilulka', 'Pilulka', RC.health], ['ordinace', 'Ordinace', RC.health], ['zubni', 'Zubní ordinace', RC.health],
  ['shell', 'Shell', RC.car], ['omv', 'OMV', RC.car], ['mol ', 'MOL', RC.car], ['benzina', 'Benzina', RC.car], ['orlen', 'Orlen', RC.car],
  ['eurooil', 'EuroOil', RC.car], ['tank ono', 'Tank ONO', RC.car], ['globus cs', 'Globus ČS', RC.car], ['autoservis', 'Autoservis', RC.car], ['pneuservis', 'Pneuservis', RC.car],
  ['alza', 'Alza.cz', RC.electronics], ['datart', 'Datart', RC.electronics], ['electro world', 'Electro World', RC.electronics], ['czc', 'CZC.cz', RC.electronics],
  ['okay', 'OKAY', RC.electronics], ['euronics', 'Euronics', RC.electronics], ['istyle', 'iStyle', RC.electronics], ['mall.cz', 'Mall.cz', RC.electronics], ['apple', 'Apple', RC.electronics],
  ['ikea', 'IKEA', RC.furniture], ['jysk', 'JYSK', RC.furniture], ['xxxlutz', 'XXXLutz', RC.furniture], ['mobelix', 'Möbelix', RC.furniture], ['sconto', 'Sconto', RC.furniture], ['asko', 'ASKO', RC.furniture],
  ['hornbach', 'Hornbach', RC.construction], ['obi', 'OBI', RC.construction], ['bauhaus', 'Bauhaus', RC.construction], ['baumax', 'Baumax', RC.construction], ['uni hobby', 'UNI HOBBY', RC.construction], ['mountfield', 'Mountfield', RC.garden],
  ['decathlon', 'Decathlon', RC.leisure], ['sportisimo', 'Sportisimo', RC.leisure], ['a3 sport', 'A3 Sport', RC.leisure], ['hervis', 'Hervis', RC.leisure], ['cinema city', 'Cinema City', RC.leisure],
  ['luxor', 'Luxor', RC.leisure], ['knihy dobrovsky', 'Knihy Dobrovský', RC.leisure], ['kosmas', 'Kosmas', RC.leisure],
  ['h&m', 'H&M', RC.clothing], ['zara', 'Zara', RC.clothing], ['reserved', 'Reserved', RC.clothing], ['c&a', 'C&A', RC.clothing], ['ccc', 'CCC', RC.clothing],
  ['deichmann', 'Deichmann', RC.clothing], ['primark', 'Primark', RC.clothing], ['lindex', 'Lindex', RC.clothing], ['kik', 'KiK', RC.clothing], ['zalando', 'Zalando', RC.clothing], ['about you', 'About You', RC.clothing],
  ['pepco', 'Pepco', RC.household], ['action', 'Action', RC.household], ['tedi', 'TEDi', RC.household], ['tchibo', 'Tchibo', RC.household], ['kika', 'Kika', RC.household],
  ['dracik', 'Dráčik', RC.children], ['bambule', 'Bambule', RC.children], ['mojehracky', 'Mojehračky', RC.children], ['baby center', 'Baby Center', RC.children],
  ['mcdonald', "McDonald's", RC.restaurant], ['kfc', 'KFC', RC.restaurant], ['burger king', 'Burger King', RC.restaurant], ['starbucks', 'Starbucks', RC.restaurant],
  ['costa coffee', 'Costa Coffee', RC.restaurant], ['bageterie', 'Bageterie Boulevard', RC.restaurant], ['restaurace', 'Restaurace', RC.restaurant], ['kavarna', 'Kavárna', RC.restaurant],
  ['bistro', 'Bistro', RC.restaurant], ['pizzerie', 'Pizzerie', RC.restaurant], ['hospoda', 'Hospoda', RC.restaurant], ['wolt', 'Wolt', RC.restaurant], ['bolt food', 'Bolt Food', RC.restaurant], ['foodora', 'Foodora', RC.restaurant],
  ['ceske drahy', 'České dráhy', RC.services], ['regiojet', 'RegioJet', RC.services], ['leo express', 'Leo Express', RC.services], ['flixbus', 'FlixBus', RC.services],
  ['cez', 'ČEZ', RC.services], ['pre ', 'PRE', RC.services], ['innogy', 'innogy', RC.services], ['o2', 'O2', RC.services], ['t-mobile', 'T-Mobile', RC.services], ['vodafone', 'Vodafone', RC.services],
  ['ceska posta', 'Česká pošta', RC.services], ['zasilkovna', 'Zásilkovna', RC.services], ['ppl', 'PPL', RC.services], ['kadernic', 'Kadeřnictví', RC.services], ['cistirna', 'Čistírna', RC.services],
];

// ---------- Pomocné funkce ----------

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const MONEY_RE = /(?<![\d,.])-?\d{1,3}(?:[  .]\d{3})*(?:[,.]\d{2})(?![\d])|(?<![\d,.])-?\d+(?:[,.]\d{2})(?![\d])/g;

/** "1 234,50" / "1.234,50" / "1234.50" → 1234.5 */
export function parseAmount(s: string): number | null {
  let t = s.replace(/[\s ]/g, '').replace(/(kč|czk|,-|\.-)$/i, '');
  const neg = t.startsWith('-');
  t = t.replace(/^-/, '');
  if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+\.\d{2}$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

function amountsIn(line: string): number[] {
  // OCR čte desetinnou čárku někdy jako mezeru nebo tečku: „19 90“ u konce řádku necháme být (riziko záměny s tisíci).
  return [...line.matchAll(MONEY_RE)].map((m) => parseAmount(m[0])).filter((n): n is number => n !== null);
}

const MONTHS: Record<string, number> = {
  ledna: 1, leden: 1, unora: 2, unor: 2, brezna: 3, brezen: 3, dubna: 4, duben: 4, kvetna: 5, kveten: 5, cervna: 6, cerven: 6,
  cervence: 7, cervenec: 7, srpna: 8, srpen: 8, zari: 9, rijna: 10, rijen: 10, listopadu: 11, listopad: 11, prosince: 12, prosinec: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');
function validDate(y: number, m: number, d: number): string | undefined {
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return undefined;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  // Datum z budoucnosti (víc než 2 dny) je skoro jistě chyba čtení.
  if (dt.getTime() > Date.now() + 2 * 86400_000) return undefined;
  return iso;
}

export function findDates(text: string): { date: string; index: number; labeled: boolean }[] {
  const out: { date: string; index: number; labeled: boolean }[] = [];
  const f = fold(text);
  const labeledAt = (i: number) => /(datum|date|dne|vystaven|uskutec|prodeje|objednavk|duzp)[^\n]{0,25}$/.test(f.slice(Math.max(0, i - 40), i));
  for (const m of text.matchAll(/(?<!\d)(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})(?!\d)/g)) {
    const d = validDate(Number(m[3]), Number(m[2]), Number(m[1]));
    if (d) out.push({ date: d, index: m.index!, labeled: labeledAt(m.index!) });
  }
  for (const m of text.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    const d = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (d) out.push({ date: d, index: m.index!, labeled: labeledAt(m.index!) });
  }
  for (const m of f.matchAll(/(?<!\d)(\d{1,2})\.\s*([a-z]+)\s+(\d{4})/g)) {
    const mo = MONTHS[m[2]];
    const d = mo ? validDate(Number(m[3]), mo, Number(m[1])) : undefined;
    if (d) out.push({ date: d, index: m.index!, labeled: labeledAt(m.index!) });
  }
  return out;
}

const TOTAL_WORDS = /(celkem|k\s*uhrade|k\s*zaplaceni|k\s*platbe|celkova\s*castka|castka\s*celkem|suma|total|zaplaceno|uhrazeno|cena\s*celkem|celkem\s*k\s*uhrade|platba\s*kartou|platebni\s*karta|uhrada)/;
const NOT_TOTAL = /(bez\s*dph|zaklad|sazba|dph\s*\d|mezisoucet|pocet\s*polozek|celkem\s*polozek|sleva\s*celkem|uspora|usetril|vraceno|vratit|body|bonus)/;
const SKIP_ITEM = /(celkem|k\s*uhrade|k\s*zaplaceni|mezisoucet|zaokrouhl|dph|sazba|zaklad|ico|dic|tel[.:]|www\.|e-?mail|@|bkp|fik|eet|pokladn|uctenk|danovy\s*doklad|faktura|vraceno|hotovost|karta|kartou|visa|mastercard|maestro|terminal|transakc|autoriz|cislo\s*dokladu|dekujeme|tesime|provozovn|prodejn|vystaveno|datum|cas\s|platba|zaplaceno|suma|total|rekapitul|pocet\s*polozek|sleva\s*celkem|vernost|bod[yu]|clubcard|kupon|identifikac|reklamac|zakaznik|ucet\s*c|iban|var\.?\s*sym|\b(?:vs|ks|ss)\s*:|doprava\s*zdarma)/;

/** Kategorie podle názvu položky, nebo null. */
export function categorizeItem(name: string): string | null {
  const f = ` ${fold(name)} `;
  for (const [cat, words] of ITEM_WORDS) {
    for (const w of words) {
      const ww = fold(w);
      // Slovo musí začínat na hranici slova („kure“ ne v „sekure“).
      const i = f.indexOf(ww.startsWith(' ') ? ww : ww);
      if (i > 0 && /[\s(,./-]/.test(f[i - 1])) return cat;
    }
  }
  return null;
}

export function merchantInfo(text: string): { name: string; categoryId: string } | null {
  const f = fold(text);
  let best: { name: string; categoryId: string; index: number } | null = null;
  for (const [key, name, cat] of MERCHANTS) {
    const re = new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm');
    const m = re.exec(f);
    if (m && (!best || m.index < best.index)) best = { name, categoryId: cat, index: m.index };
  }
  return best && { name: best.name, categoryId: best.categoryId };
}

/** Řádek „2 x 19,90“ nebo „2 ks * 19.90“ → [množství, cena za kus]. */
function qtyLine(line: string): [number, number] | null {
  const m = fold(line).match(/(\d+(?:[,.]\d+)?)\s*(?:ks|kus[uy]?|kg)?\s*(?:x|\*|×)\s*(\d+[,.]\d{2})/);
  if (!m) return null;
  const q = Number(m[1].replace(',', '.'));
  const p = parseAmount(m[2]);
  return q > 0 && p != null ? [q, p] : null;
}

function cleanName(s: string): string {
  return s
    .replace(MONEY_RE, ' ')
    .replace(/\b\d+(?:[,.]\d+)?\s*(?:ks|kus[uy]?|x|\*|×)\s*(?:x|\*|×)?\s*/gi, ' ')
    .replace(/\s[A-D]\s*$/, ' ') // písmeno sazby DPH na konci řádku
    .replace(/\s\d{1,2}\s?%\s*$/, ' ')
    .replace(/(kč|czk)\b/gi, ' ')
    .replace(/^[\s\d*#.:-]+/, '')
    .replace(/[|_=~]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ---------- Hlavní funkce ----------

export function parseReceiptText(raw: string, opts: { merchantHint?: string; fallbackCategory?: string } = {}): ParsedReceipt {
  const text = raw.replace(/\r/g, '').replace(/[–—]/g, '-');
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const folded = lines.map(fold);
  let found = 0;

  // Obchod
  const known = merchantInfo([opts.merchantHint ?? '', ...lines.slice(0, 12)].join('\n')) ?? merchantInfo(text);
  let merchant = known?.name;
  if (!merchant && opts.merchantHint) merchant = opts.merchantHint.trim();
  if (!merchant) {
    const cand = lines.slice(0, 6).find((l, i) => /[a-zá-ž]{3,}/i.test(l) && !SKIP_ITEM.test(folded[i]) && !/^\d/.test(l) && l.length <= 40);
    if (cand) merchant = cand.replace(/[*#=_]+/g, '').trim();
  }
  if (merchant) found++;

  // IČO, číslo dokladu
  const ico = fold(text).match(/ic[o0]?\s*[:.]?\s*(\d{8})(?!\d)/)?.[1];
  const invoiceNumber = text.match(/(?:faktura|doklad|uctenk|účtenk|objednávk|objednavk|č\.\s*dokladu|číslo\s*dokladu|cislo\s*dokladu|order)[^\n\d]{0,20}([A-Z0-9][A-Z0-9/-]{3,})/i)?.[1];

  // Datum: přednostně s popiskem „Datum“, jinak první nalezené
  const dates = findDates(text);
  const date = (dates.find((d) => d.labeled) ?? dates[0])?.date;
  if (date) found++;

  // Celková částka: řádky s klíčovým slovem; bere se poslední částka na řádku (nebo na následujícím)
  const candidates: { v: number; score: number }[] = [];
  folded.forEach((f, i) => {
    if (!TOTAL_WORDS.test(f) || NOT_TOTAL.test(f)) return;
    let nums = amountsIn(lines[i]);
    if (!nums.length && lines[i + 1]) nums = amountsIn(lines[i + 1]);
    const v = nums.filter((n) => n > 0).pop();
    if (v == null) return;
    const strong = /(celkem\s*k\s*uhrade|k\s*uhrade|k\s*zaplaceni|celkem|total|suma|celkova)/.test(f) ? 2 : 1;
    candidates.push({ v, score: strong });
  });
  const strongest = Math.max(0, ...candidates.map((c) => c.score));
  let total = candidates.filter((c) => c.score === strongest).map((c) => c.v).sort((a, b) => b - a)[0];

  // Měna
  const ff = fold(text);
  const currency = /\beur\b|€/.test(ff) && !/\bkc\b|czk/.test(ff) ? 'EUR' : 'CZK';

  // Platba
  const paymentMethod: PaymentMethod | undefined =
    /(platebni\s*karta|platba\s*kartou|kartou|visa|mastercard|maestro|bezkontakt|apple\s*pay|google\s*pay|terminal)/.test(ff) ? 'card'
      : /(hotove|hotovost|v\s*hotovosti|prijato|vraceno)/.test(ff) ? 'cash'
        : /(prevodem|bankovnim\s*prevodem|platba\s*predem|variabilni)/.test(ff) ? 'transfer' : undefined;

  // Položky: řádky mezi hlavičkou a součtem, které končí cenou
  const totalIdx = folded.findIndex((f) => TOTAL_WORDS.test(f) && !NOT_TOTAL.test(f));
  const end = totalIdx > 0 ? totalIdx : lines.length;
  const items: ParsedItem[] = [];
  let pendingQty: [number, number] | null = null;
  for (let i = 0; i < end; i++) {
    const line = lines[i];
    const f = folded[i];
    if (SKIP_ITEM.test(f)) continue;
    const q = qtyLine(line);
    const nums = amountsIn(line);
    const name = cleanName(line);
    const hasName = /[a-zá-ž]{3,}/i.test(name.replace(/\b(kg|ks|kus|ml|g|l|x|cl|dl)\b/gi, ' '));
    if (q && !hasName) {
      // samostatný řádek množství – patří k předchozí položce (nebo k následující)
      const prev = items[items.length - 1];
      if (prev && Math.abs(prev.price - q[0] * q[1]) <= Math.max(0.06, prev.price * 0.01)) prev.qty = q[0];
      else pendingQty = q;
      continue;
    }
    if (!nums.length || !hasName || name.length < 2) continue;
    let price = nums[nums.length - 1];
    let qty = 1;
    if (q) {
      // „2 x 29,90“: cena řádku = množství × cena za kus (pokud na řádku není přímo součin)
      qty = q[0];
      const product = Math.round(q[0] * q[1] * 100) / 100;
      price = nums.find((n) => Math.abs(n - product) <= Math.max(0.06, product * 0.01)) ?? product;
    }
    else if (pendingQty && Math.abs(pendingQty[0] * pendingQty[1] - price) < 0.06) qty = pendingQty[0];
    pendingQty = null;
    if (/sleva|zlevnen|akce\s*-|kupon/.test(f) && price > 0) price = -price;
    if (Math.abs(price) > 1e6) continue;
    items.push({ name: name.slice(0, 120), qty, price, categoryId: '' });
  }

  // Bez součtu: součet položek, nebo největší částka v textu
  const itemsSum = Math.round(items.reduce((s, it) => s + it.price, 0) * 100) / 100;
  if (total == null) {
    if (items.length > 1) total = itemsSum;
    else {
      const all = lines.flatMap(amountsIn).filter((n) => n > 0);
      if (all.length) total = Math.max(...all);
    }
  } else found++;
  if (items.length) found++;

  // Kategorie položek: podle názvu, jinak podle obchodu
  const fallback = known?.categoryId ?? opts.fallbackCategory ?? RC.other;
  for (const it of items) it.categoryId = (it.price < 0 ? null : categorizeItem(it.name)) ?? fallback;
  // Sleva patří ke kategorii položky se stejným slovem v názvu (např. „Sleva Jar“), jinak předchozí položky
  items.forEach((it, i) => {
    if (it.price >= 0 || i === 0) return;
    const words = fold(it.name).split(/\W+/).filter((w) => w.length >= 3 && !/^(sleva|zlevneni|akce|kupon)$/.test(w));
    const match = items.slice(0, i).reverse().find((x) => x.price > 0 && words.some((w) => fold(x.name).includes(w)));
    it.categoryId = (match ?? items[i - 1]).categoryId;
  });

  // Hlavní kategorie = kategorie s největší útratou
  const byCat = new Map<string, number>();
  for (const it of items) byCat.set(it.categoryId, (byCat.get(it.categoryId) ?? 0) + it.price);
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const categoryId = known?.categoryId && (!top || byCat.get(known.categoryId)) ? (top && (byCat.get(top) ?? 0) > (byCat.get(known.categoryId) ?? 0) * 1.5 ? top : known.categoryId) : top ?? fallback;

  return {
    merchant, date, total: total != null ? Math.round(total * 100) / 100 : undefined, currency, paymentMethod, ico, invoiceNumber,
    items, categoryId, confidence: found / 4,
  };
}

/** Součty podle kategorií: položky + zbytek do hlavní kategorie účtenky. */
export function splitByCategory(r: { amount: number; categoryId?: string | null; items?: { price: number; qty?: number; categoryId?: string | null }[] }): Map<string, number> {
  const out = new Map<string, number>();
  const main = r.categoryId || RC.other;
  let rest = r.amount;
  for (const it of r.items ?? []) {
    const c = it.categoryId || main;
    out.set(c, (out.get(c) ?? 0) + it.price);
    rest -= it.price;
  }
  if (Math.abs(rest) >= 0.01) out.set(main, (out.get(main) ?? 0) + rest);
  for (const [k, v] of out) if (Math.abs(v) < 0.01) out.delete(k); else out.set(k, Math.round(v * 100) / 100);
  return out;
}
