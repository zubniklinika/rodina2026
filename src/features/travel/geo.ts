/**
 * Místa, trasa a průjezdné země.
 *
 * Online služby (volají se jen na vyžádání, posílá se pouze název nebo souřadnice místa):
 *  - našeptávání míst: Open-Meteo Geocoding (bez klíče),
 *  - trasa autem: veřejný server OSRM; bez internetu se trasa odhadne přímou čarou.
 * Hranice států jsou přibalené v aplikaci (Natural Earth, zjednodušené).
 */
import type { TripKind, TripPlace } from '../../db/types';

/** `what` = druh místa pro našeptávač (Hotel, Ulice…); do cesty se neukládá. */
export type Suggestion = TripPlace & { kinds?: TripKind[]; hint?: string; what?: string };

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['cs'], { type: 'region' }) : null;
export function countryName(code?: string) {
  if (!code) return '';
  if (code === 'XK') return 'Kosovo';
  try { return regionNames?.of(code) ?? code; } catch { return code; }
}
export function flag(code?: string) {
  if (!code || code.length !== 2) return '';
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

/** Země, kde stačí dospělým občanský průkaz (EU, Schengen mimo EU, mikrostáty). */
export const ID_CARD_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO', 'CH', 'AD', 'MC', 'SM', 'VA',
]);
export const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE']);
export const inIdZone = (code?: string) => !code || ID_CARD_COUNTRIES.has(code);

export const PRAGUE: TripPlace = { name: 'Praha', country: 'Česko', countryCode: 'CZ', lat: 50.0755, lon: 14.4378 };

// Oblíbené destinace – fungují i bez internetu.
type P = [string, string, number, number, TripKind[], string?];
const RAW: P[] = [
  // lyže
  ['Špindlerův Mlýn', 'CZ', 50.726, 15.609, ['ski']], ['Pec pod Sněžkou', 'CZ', 50.692, 15.733, ['ski']], ['Harrachov', 'CZ', 50.772, 15.431, ['ski', 'xc']],
  ['Klínovec', 'CZ', 50.396, 12.968, ['ski']], ['Jasná – Chopok', 'SK', 48.958, 19.584, ['ski']], ['Hochficht', 'AT', 48.737, 13.938, ['ski']],
  ['Schladming', 'AT', 47.394, 13.687, ['ski']], ['Saalbach Hinterglemm', 'AT', 47.391, 12.637, ['ski', 'bike']], ['Zell am See – Kaprun', 'AT', 47.324, 12.797, ['ski', 'summer']],
  ['Obertauern', 'AT', 47.250, 13.559, ['ski']], ['Bad Kleinkirchheim', 'AT', 46.814, 13.797, ['ski']], ['Nassfeld', 'AT', 46.560, 13.280, ['ski']],
  ['Kitzbühel', 'AT', 47.446, 12.392, ['ski']], ['Ischgl', 'AT', 47.012, 10.292, ['ski']], ['Sölden', 'AT', 46.965, 11.008, ['ski']],
  ['St. Anton am Arlberg', 'AT', 47.128, 10.264, ['ski']], ['Mayrhofen', 'AT', 47.167, 11.865, ['ski']], ['Hintertux', 'AT', 47.109, 11.681, ['ski']],
  ['Stuhleck', 'AT', 47.580, 15.750, ['ski']], ['Lachtal', 'AT', 47.250, 14.383, ['ski']], ['Kreischberg', 'AT', 47.090, 14.110, ['ski']],
  ['Livigno', 'IT', 46.538, 10.135, ['ski', 'xc', 'bike']], ['Val di Fiemme – Cavalese', 'IT', 46.291, 11.459, ['ski']], ['Madonna di Campiglio', 'IT', 46.229, 10.826, ['ski']],
  ['Kronplatz – Brunico', 'IT', 46.796, 11.936, ['ski']], ['Val Gardena – Selva', 'IT', 46.556, 11.758, ['ski']], ['Val di Sole – Folgarida', 'IT', 46.300, 10.870, ['ski']],
  ['Bormio', 'IT', 46.467, 10.371, ['ski']], ['Zermatt', 'CH', 46.020, 7.749, ['ski']], ['Davos', 'CH', 46.802, 9.836, ['ski']], ['Val Thorens', 'FR', 45.298, 6.580, ['ski']],
  // běžky
  ['Bedřichov – Jizerská magistrála', 'CZ', 50.791, 15.141, ['xc']], ['Kvilda – Šumava', 'CZ', 49.019, 13.580, ['xc']], ['Nové Město na Moravě', 'CZ', 49.561, 16.074, ['xc']],
  ['Deštné v Orlických horách', 'CZ', 50.307, 16.352, ['xc', 'ski']], ['Lipno nad Vltavou', 'CZ', 48.638, 14.222, ['xc', 'ski', 'summer', 'kite', 'bike']], ['Štrbské Pleso', 'SK', 49.120, 20.063, ['xc', 'ski']],
  ['Ramsau am Dachstein', 'AT', 47.421, 13.656, ['xc']], ['Seefeld in Tirol', 'AT', 47.330, 11.188, ['xc']], ['Lago di Tesero', 'IT', 46.290, 11.510, ['xc']],
  ['Pontresina – Engadin', 'CH', 46.494, 9.901, ['xc']], ['Dobbiaco – Toblach', 'IT', 46.733, 12.221, ['xc']],
  // kolo
  ['Mikulov – Pálava', 'CZ', 48.806, 16.638, ['bike']], ['Lednice', 'CZ', 48.799, 16.803, ['bike']], ['Třeboň', 'CZ', 49.004, 14.770, ['bike']],
  ['Rychlebské stezky', 'CZ', 50.293, 17.135, ['bike']], ['Singltrek pod Smrkem', 'CZ', 50.889, 15.257, ['bike']], ['Bikepark Špičák', 'CZ', 49.168, 13.226, ['bike']],
  ['Pasov – Dunajská cyklostezka', 'DE', 48.575, 13.461, ['bike']], ['Wachau – Melk', 'AT', 48.227, 15.333, ['bike']], ['Leogang', 'AT', 47.437, 12.762, ['bike']],
  ['Val Venosta – Malles', 'IT', 46.687, 10.548, ['bike']], ['Girona', 'ES', 41.979, 2.821, ['bike']],
  // kitesurfing
  ['Tarifa', 'ES', 36.013, -5.604, ['kite']], ['Fuerteventura – Sotavento', 'ES', 28.130, -14.230, ['kite']], ['Podersdorf am See', 'AT', 47.855, 16.840, ['kite']],
  ['Campione del Garda', 'IT', 45.755, 10.749, ['kite']], ['Silvaplana', 'CH', 46.459, 9.795, ['kite']], ['Fehmarn', 'DE', 54.446, 11.165, ['kite']],
  ['Rømø', 'DK', 55.144, 8.490, ['kite']], ['Chałupy – Hel', 'PL', 54.761, 18.521, ['kite']], ['Prasonisi – Rhodos', 'GR', 35.881, 27.763, ['kite']],
  ['Marmari – Kos', 'GR', 36.900, 27.180, ['kite']], ['El Gouna', 'EG', 27.395, 33.678, ['kite']], ['Viganj – Pelješac', 'HR', 42.983, 17.110, ['kite']],
  ['Nin', 'HR', 44.242, 15.181, ['kite']],
  // léto
  ['Makarska', 'HR', 43.297, 17.017, ['summer']], ['Baška Voda', 'HR', 43.357, 16.950, ['summer']], ['Split', 'HR', 43.508, 16.440, ['summer']],
  ['Vodice', 'HR', 43.760, 15.778, ['summer']], ['Zadar', 'HR', 44.119, 15.232, ['summer']], ['Poreč', 'HR', 45.227, 13.595, ['summer']],
  ['Pula', 'HR', 44.866, 13.850, ['summer']], ['Krk', 'HR', 45.026, 14.575, ['summer']], ['Dubrovnik', 'HR', 42.650, 18.094, ['summer']],
  ['Lignano Sabbiadoro', 'IT', 45.676, 13.123, ['summer']], ['Bibione', 'IT', 45.636, 13.053, ['summer']], ['Caorle', 'IT', 45.600, 12.887, ['summer']],
  ['Jesolo', 'IT', 45.508, 12.645, ['summer']], ['Rimini', 'IT', 44.060, 12.566, ['summer']], ['Riva del Garda', 'IT', 45.886, 10.842, ['summer', 'bike']],
  ['Piran', 'SI', 45.528, 13.568, ['summer']], ['Budva', 'ME', 42.287, 18.840, ['summer']], ['Chania – Kréta', 'GR', 35.514, 24.018, ['summer']],
  ['Rhodos', 'GR', 36.434, 28.217, ['summer']], ['Korfu', 'GR', 39.624, 19.922, ['summer']], ['Zakynthos', 'GR', 37.787, 20.900, ['summer']],
  ['Thassos', 'GR', 40.778, 24.709, ['summer']], ['Palma de Mallorca', 'ES', 39.570, 2.650, ['summer', 'bike']], ['Tenerife – Costa Adeje', 'ES', 28.093, -16.727, ['summer']],
  ['Lloret de Mar', 'ES', 41.700, 2.845, ['summer']], ['Albufeira – Algarve', 'PT', 37.089, -8.250, ['summer']], ['Slunečné pobřeží', 'BG', 42.695, 27.710, ['summer']],
  ['Antalya', 'TR', 36.897, 30.713, ['summer']], ['Hurghada', 'EG', 27.258, 33.812, ['summer']], ['Sousse', 'TN', 35.826, 10.637, ['summer']],
  ['Larnaka', 'CY', 34.917, 33.630, ['summer']], ['Sarandë', 'AL', 39.875, 20.005, ['summer']],
];
export const PRESETS: Suggestion[] = RAW.map(([name, cc, lat, lon, kinds]) => ({ name, countryCode: cc, country: countryName(cc), lat, lon, kinds }));

export function fold(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Offline návrhy: shoda v názvu nebo zemi; bez dotazu návrhy pro daný typ cesty. */
export function presetSuggestions(q: string, kind?: TripKind, limit = 6): Suggestion[] {
  const f = fold(q.trim());
  const list = f
    ? PRESETS.filter((p) => fold(p.name).split(/[\s–-]+/).some((w) => w.startsWith(f)) || fold(p.name).includes(f) || fold(p.country ?? '').startsWith(f))
    : PRESETS.filter((p) => kind && p.kinds?.includes(kind));
  return list.sort((a, b) => Number(!!b.kinds?.includes(kind as TripKind)) - Number(!!a.kinds?.includes(kind as TripKind))).slice(0, limit);
}

/** Města a obce (Open-Meteo Geocoding, česky). */
async function searchCities(name: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=cs&format=json`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('Vyhledávání míst neodpovídá.');
  const j = (await r.json()) as { results?: { name: string; latitude: number; longitude: number; elevation?: number; country_code?: string; country?: string; admin1?: string }[] };
  return (j.results ?? []).map((x) => ({
    name: x.name, lat: x.latitude, lon: x.longitude, elevation: x.elevation,
    countryCode: x.country_code?.toUpperCase(), country: x.country ?? countryName(x.country_code?.toUpperCase()), admin1: x.admin1,
  }));
}

type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: { name?: string; street?: string; housenumber?: string; postcode?: string; city?: string; district?: string; locality?: string; county?: string; state?: string; country?: string; countrycode?: string; osm_key?: string; osm_value?: string; type?: string } };

const WHAT: Record<string, string> = {
  'tourism:hotel': 'Hotel', 'tourism:motel': 'Motel', 'tourism:guest_house': 'Penzion', 'tourism:apartment': 'Apartmán', 'tourism:chalet': 'Chata',
  'tourism:hostel': 'Hostel', 'tourism:camp_site': 'Kemp', 'tourism:caravan_site': 'Kemp', 'tourism:alpine_hut': 'Horská chata', 'tourism:attraction': 'Atrakce',
  'tourism:museum': 'Muzeum', 'tourism:theme_park': 'Zábavní park', 'tourism:viewpoint': 'Vyhlídka', 'aeroway:aerodrome': 'Letiště', 'railway:station': 'Nádraží',
  'amenity:restaurant': 'Restaurace', 'amenity:ferry_terminal': 'Přístav', 'natural:beach': 'Pláž', 'natural:peak': 'Hora', 'leisure:marina': 'Přístav',
  'aerialway:station': 'Lanovka', 'landuse:winter_sports': 'Skiareál', 'leisure:sports_centre': 'Sportoviště',
};
function whatOf(p: PhotonFeature['properties']): string {
  const k = `${p.osm_key}:${p.osm_value}`;
  if (WHAT[k]) return WHAT[k];
  if (p.housenumber) return 'Adresa';
  if (p.osm_key === 'highway' || p.type === 'street') return 'Ulice';
  if (p.osm_key === 'place') return ['city', 'town'].includes(p.osm_value ?? '') ? 'Město' : ['village', 'hamlet'].includes(p.osm_value ?? '') ? 'Obec' : 'Místo';
  if (p.osm_key === 'tourism') return 'Turistické místo';
  return 'Místo';
}

/** Ulice, adresy, hotely a další místa (Photon nad OpenStreetMap, určený pro našeptávání). */
async function searchAddresses(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8`, { signal });
  if (!r.ok) throw new Error('Vyhledávání adres neodpovídá.');
  const j = (await r.json()) as { features?: PhotonFeature[] };
  return (j.features ?? []).map(({ geometry, properties: p }) => {
    const street = p.street ? `${p.street}${p.housenumber ? ' ' + p.housenumber : ''}` : '';
    const name = p.name || street || p.city || '';
    const town = p.city || p.locality || p.district || p.county;
    const code = p.countrycode?.toUpperCase();
    return {
      name, lat: geometry.coordinates[1], lon: geometry.coordinates[0], countryCode: code, country: countryName(code) || p.country,
      admin1: [p.name && street ? street : '', town && town !== name ? town : '', !town ? p.state : ''].filter(Boolean).join(', ') || undefined,
      what: whatOf(p),
    };
  }).filter((s) => s.name && Number.isFinite(s.lat));
}

/** Online vyhledání: města (česky) + ulice, adresy, hotely a další místa. Selhání jedné služby nevadí. */
export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const name = q.trim();
  if (name.length < 2) return [];
  const [cities, places] = await Promise.allSettled([searchCities(name, signal), name.length >= 3 ? searchAddresses(name, signal) : Promise.resolve([])]);
  const c = cities.status === 'fulfilled' ? cities.value : [];
  const p = places.status === 'fulfilled' ? places.value : [];
  if (!c.length && !p.length && cities.status === 'rejected') throw cities.reason;
  // obce z Photonu, které už jsou mezi městy, vynecháme
  const dup = (x: Suggestion) => (x.what === 'Město' || x.what === 'Obec') && c.some((y) => haversine([x.lat, x.lon], [y.lat, y.lon]) < 5);
  return [...c.slice(0, 4), ...p.filter((x) => !dup(x)), ...c.slice(4)];
}

export function placeLabel(p: Pick<TripPlace, 'name' | 'country' | 'countryCode'>) {
  const c = p.country || countryName(p.countryCode);
  return c && !p.name.includes(c) ? `${p.name}, ${c}` : p.name;
}

// ---------- Apple Mapy ----------
export function appleMapsUrl(p: TripPlace) {
  return `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lon}&z=11`;
}
export function appleDirectionsUrl(from: TripPlace | undefined, to: TripPlace, mode: 'd' | 'w' | 'r' = 'd') {
  const s = from ? `&saddr=${from.address ? encodeURIComponent(from.address) : `${from.lat},${from.lon}`}` : '';
  return `https://maps.apple.com/?daddr=${to.lat},${to.lon}${s}&dirflg=${mode}`;
}

// ---------- Geometrie ----------
const R = 6371;
export function haversine(a: [number, number], b: [number, number]) {
  const [la1, lo1] = a.map((x) => (x * Math.PI) / 180), [la2, lo2] = b.map((x) => (x * Math.PI) / 180);
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Country = { c: string; b: [number, number, number, number]; p: [number, number][][] };
let countriesP: Promise<Country[]> | null = null;
export function loadCountries() {
  countriesP ??= import('./data/countries.json').then((m) => (m.default ?? m) as unknown as Country[]);
  return countriesP;
}

function inRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function countryOf(list: Country[], lat: number, lon: number, hint?: Country | null): Country | null {
  const test = (c: Country) => lon >= c.b[0] && lon <= c.b[2] && lat >= c.b[1] && lat <= c.b[3] && c.p.some((r) => inRing(lon, lat, r));
  if (hint && test(hint)) return hint;
  return list.find(test) ?? null;
}

export async function countryAt(lat: number, lon: number) {
  return countryOf(await loadCountries(), lat, lon)?.c ?? null;
}

/** Rozdělí linii [lat, lon] na kilometry v jednotlivých zemích (v pořadí průjezdu). */
export async function countriesAlong(line: [number, number][], factor = 1): Promise<{ code: string; km: number }[]> {
  const list = await loadCountries();
  const out: { code: string; km: number }[] = [];
  let hint: Country | null = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const d = haversine(a, b);
    const steps = Math.max(1, Math.ceil(d / 4));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const c = countryOf(list, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, hint);
      if (!c) continue; // moře / trajekt
      hint = c;
      const last = out[out.length - 1];
      const km = (d / steps) * factor;
      if (last?.code === c.c) last.km += km;
      else {
        const prev = out.find((x) => x.code === c.c);
        // krátký návrat do už projeté země (hranice kolem silnice) – připočíst k ní
        if (prev && last && last.km < 3) { prev.km += km; }
        else out.push({ code: c.c, km });
      }
    }
  }
  const list2 = out.filter((x) => x.km >= 2);
  // krátká „odbočka“ X → Y → X (např. přímá čára přes Bosnu cestou do Dalmácie) se připočte k X
  for (let i = 1; i < list2.length - 1; i++) {
    if (list2[i - 1].code === list2[i + 1].code && list2[i].km < 250) {
      list2[i - 1].km += list2[i].km + list2[i + 1].km;
      list2.splice(i, 2); i--;
    }
  }
  return list2.map((x) => ({ code: x.code, km: Math.round(x.km) }));
}

/** Přímá čára mezi dvěma body (velká kružnice), krok cca 10 km. */
export function straightLine(a: TripPlace, b: TripPlace): [number, number][] {
  const d = haversine([a.lat, a.lon], [b.lat, b.lon]);
  const n = Math.max(2, Math.ceil(d / 10));
  return Array.from({ length: n + 1 }, (_, i) => [a.lat + ((b.lat - a.lat) * i) / n, a.lon + ((b.lon - a.lon) * i) / n] as [number, number]);
}

/** Zmenší počet bodů linie (pro uložení a mapu). */
export function thinLine(line: [number, number][], max = 250): [number, number][] {
  if (line.length <= max) return line;
  const step = (line.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => line[Math.round(i * step)]);
}

export const ROAD_FACTOR = 1.25;

export type CarRoute = { km: number; hours: number; source: 'route' | 'estimate'; line: [number, number][]; countries: { code: string; km: number }[] };

/** Trasa autem: nejdřív skutečná trasa (OSRM), při chybě odhad přímou čarou × 1,25. */
export async function routeByCar(from: TripPlace, to: TripPlace, opts: { timeoutMs?: number } = {}): Promise<CarRoute> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 12000);
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
    const r = await fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
    if (!r.ok) throw new Error('route ' + r.status);
    const j = (await r.json()) as { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const route = j.routes?.[0];
    if (j.code !== 'Ok' || !route) throw new Error('no route');
    const line = route.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
    const countries = await countriesAlong(thinLine(line, 4000));
    // přepočet na skutečnou délku trasy (úsečky linie jsou kratší než silnice jen nepatrně)
    const sum = countries.reduce((s, c) => s + c.km, 0) || 1;
    const k = route.distance / 1000 / sum;
    return { km: Math.round(route.distance / 1000), hours: route.duration / 3600, source: 'route', line: thinLine(line), countries: countries.map((c) => ({ ...c, km: Math.round(c.km * k) })) };
  } catch {
    const line = straightLine(from, to);
    const countries = await countriesAlong(line, ROAD_FACTOR);
    const km = Math.round(haversine([from.lat, from.lon], [to.lat, to.lon]) * ROAD_FACTOR);
    return { km, hours: km / 85, source: 'estimate', line, countries };
  }
}

// ---------- Domov ----------
export const HOME_KEY = 'travel.home';

/**
 * Poloha adresy (OpenStreetMap Nominatim). Volá se jen ručně z Nastavení;
 * když se přesná adresa nenajde, zkusí se ulice bez čísla a nakonec obec.
 */
export async function geocodeAddress(address: string, signal?: AbortSignal): Promise<TripPlace | null> {
  const a = address.trim();
  const tries = [a, a.replace(/\s+\d+[a-z]?(\/\d+[a-z]?)?\s*,/i, ','), a.replace(/\s+\d+\s*$/, '').split(',').pop()!.replace(/\s+\d+$/, '').trim()];
  for (const q of [...new Set(tries)].filter(Boolean)) {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=cs&countrycodes=cz,sk,at,de,pl&q=${encodeURIComponent(q)}`, { signal });
    if (!r.ok) continue;
    const j = (await r.json()) as { lat: string; lon: string }[];
    if (j[0]) return { name: 'Domov', address: a, country: 'Česko', countryCode: 'CZ', lat: Number(j[0].lat), lon: Number(j[0].lon) };
  }
  return null;
}
