/**
 * Dálniční poplatky pro osobní auto (do 3,5 t).
 * Ceny platné v roce 2026 podle oficiálních ceníků / přehledů; slouží jako odhad – před cestou ověřit.
 * Přepočet na Kč orientačním kurzem.
 */
import type { TripRoute, TripToll } from '../../db/types';
import { uid } from '../../lib/id';
import { countryName, haversine } from './geo';

export const PRICES_YEAR = 2026;
export const RATES: Record<string, number> = { CZK: 1, EUR: 24.3, HUF: 0.063, CHF: 26.0 };
export const toCzk = (amount: number, cur: string) => Math.round(amount * (RATES[cur] ?? 1));

type Vignette = { name: string; url: string; currency: string; options: { days: number; price: number; label: string }[] };

export const VIGNETTES: Record<string, Vignette> = {
  CZ: { name: 'Česká dálniční známka', url: 'https://edalnice.cz', currency: 'CZK', options: [
    { days: 1, price: 230, label: '1denní' }, { days: 10, price: 300, label: '10denní' }, { days: 30, price: 480, label: '30denní' }, { days: 365, price: 2570, label: 'roční' }] },
  SK: { name: 'Slovenská e-známka', url: 'https://eznamka.sk', currency: 'EUR', options: [
    { days: 1, price: 8.1, label: '1denní' }, { days: 10, price: 10.8, label: '10denní' }, { days: 30, price: 17.1, label: '30denní' }, { days: 365, price: 90, label: 'roční' }] },
  AT: { name: 'Rakouská digitální známka', url: 'https://shop.asfinag.at', currency: 'EUR', options: [
    { days: 1, price: 9.6, label: '1denní' }, { days: 10, price: 12.8, label: '10denní' }, { days: 61, price: 32, label: '2měsíční' }, { days: 365, price: 106.8, label: 'roční' }] },
  SI: { name: 'Slovinská e-vinětka', url: 'https://evinjeta.dars.si', currency: 'EUR', options: [
    { days: 7, price: 16, label: 'týdenní' }, { days: 30, price: 32, label: 'měsíční' }, { days: 365, price: 117.5, label: 'roční' }] },
  HU: { name: 'Maďarská e-matrica (D1)', url: 'https://nemzetiutdij.hu', currency: 'HUF', options: [
    { days: 1, price: 5550, label: '1denní' }, { days: 10, price: 6900, label: '10denní' }, { days: 30, price: 11170, label: 'měsíční' }, { days: 365, price: 61760, label: 'roční' }] },
  CH: { name: 'Švýcarská e-vigneta', url: 'https://via.admin.ch', currency: 'CHF', options: [{ days: 365, price: 40, label: 'roční' }] },
  BG: { name: 'Bulharská e-vinětka', url: 'https://web.bgtoll.bg', currency: 'EUR', options: [
    { days: 1, price: 5.3, label: '1denní' }, { days: 7, price: 10, label: 'týdenní' }, { days: 30, price: 19.9, label: 'měsíční' }] },
  RO: { name: 'Rumunská rovinieta', url: 'https://www.erovinieta.ro', currency: 'EUR', options: [
    { days: 1, price: 3.5, label: '1denní' }, { days: 10, price: 6, label: '10denní' }, { days: 30, price: 9.5, label: '30denní' }, { days: 365, price: 50, label: 'roční' }] },
};

/** Mýto podle ujetých km: sazba €/km a odhad podílu zpoplatněných dálnic na trase v zemi. */
export const DISTANCE: Record<string, { rate: number; share: number; note: string }> = {
  IT: { rate: 0.075, share: 0.85, note: 'Mýtné brány na autostrádách (platba kartou).' },
  FR: { rate: 0.11, share: 0.8, note: 'Mýtné na autoroutes (péage).' },
  HR: { rate: 0.07, share: 0.85, note: 'Mýtné na dálnicích (HAC), v létě může být příplatek.' },
  ES: { rate: 0.1, share: 0.35, note: 'Část autopist je zpoplatněná.' },
  PT: { rate: 0.1, share: 0.7, note: 'Část úseků jen elektronicky (registrace karty).' },
  PL: { rate: 0.06, share: 0.3, note: 'Zpoplatněné jsou jen některé úseky A1, A2, A4.' },
  GR: { rate: 0.065, share: 0.7, note: 'Mýtné brány na dálnicích.' },
  RS: { rate: 0.05, share: 0.85, note: 'Mýtné na dálnicích.' },
  BA: { rate: 0.05, share: 0.4, note: 'Mýtné jen na dálnici A1.' },
  MK: { rate: 0.03, share: 0.6, note: 'Mýtné brány.' },
  TR: { rate: 0.02, share: 0.5, note: 'Elektronické mýto HGS.' },
  NO: { rate: 0.1, share: 0.5, note: 'Automatické mýto AutoPASS – odhad.' },
};

/** Úsekové mýto (tunely, průsmyky) – započte se, pokud trasa vede v okruhu `r` km od bodu. */
export const SECTIONS: { key: string; code: string; title: string; lat: number; lon: number; r: number; price: number }[] = [
  { key: 'A13', code: 'AT', title: 'Brennerská dálnice A13', lat: 47.188, lon: 11.405, r: 3, price: 12.5 },
  { key: 'A10', code: 'AT', title: 'Taurská dálnice A10 (Tauern + Katschberg)', lat: 47.159, lon: 13.505, r: 4, price: 15 },
  { key: 'A11', code: 'AT', title: 'Karawanken tunel A11', lat: 46.51, lon: 14.02, r: 4, price: 9 },
  { key: 'S16', code: 'AT', title: 'Arlberský tunel S16', lat: 47.13, lon: 10.19, r: 3, price: 13 },
  { key: 'A9B', code: 'AT', title: 'Tunel Bosruck A9', lat: 47.58, lon: 14.40, r: 3, price: 7 },
  { key: 'A9G', code: 'AT', title: 'Tunel Gleinalm A9', lat: 47.24, lon: 15.08, r: 3, price: 11 },
];

const money = (n: number, cur: string) => cur === 'CZK' ? `${n} Kč` : cur === 'EUR' ? `${n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} €` : `${n.toLocaleString('cs-CZ')} ${cur}`;

/**
 * Nejlevnější pokrytí známkou.
 * - cílová země: celý pobyt (výlety po okolí),
 * - průjezd: jen den cesty tam a zpět → buď 2 krátké známky, nebo jedna na celé období.
 */
export function cheapestVignette(v: Vignette, tripDays: number, transit: boolean) {
  const opts = [...v.options].sort((a, b) => a.price - b.price);
  const single = opts.filter((o) => o.days >= tripDays).sort((a, b) => a.price - b.price)[0];
  const candidates: { price: number; label: string }[] = [];
  if (single) candidates.push({ price: single.price, label: single.label });
  if (transit && tripDays > 1) {
    const shortest = opts[0];
    candidates.push({ price: shortest.price * 2, label: `2× ${shortest.label} (tam a zpět)` });
  }
  if (!candidates.length) {
    const longest = [...v.options].sort((a, b) => b.days - a.days)[0];
    const n = Math.ceil(tripDays / longest.days);
    candidates.push({ price: longest.price * n, label: `${n}× ${longest.label}` });
  }
  return candidates.sort((a, b) => a.price - b.price)[0];
}

export function tripDaysBetween(start: string, end: string) {
  return Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1);
}

/** Spočítá poplatky pro trasu (cesta tam i zpět). */
export function computeTolls(route: Pick<TripRoute, 'countries' | 'line' | 'source'>, ctx: { startDate: string; endDate: string; destCode?: string; homeCode?: string }): TripToll[] {
  const days = tripDaysBetween(ctx.startDate, ctx.endDate);
  const out: TripToll[] = [];
  for (const { code, km } of route.countries) {
    const isDest = code === ctx.destCode;
    const v = VIGNETTES[code];
    if (v) {
      const best = cheapestVignette(v, days, !isDest);
      const home = code === (ctx.homeCode ?? 'CZ');
      out.push({
        id: uid(), key: `vignette:${code}`, countryCode: code, kind: 'vignette', title: `${countryName(code)} – dálniční známka`,
        detail: `${best.label} · ${money(Math.round(best.price * 100) / 100, v.currency)}${home ? ' · nezapočítáno, pokud máte roční' : ''}`,
        amount: toCzk(best.price, v.currency), included: !home, url: v.url,
      });
    }
    const d = DISTANCE[code];
    if (d && km > 0) {
      const eur = km * d.share * d.rate * 2;
      out.push({
        id: uid(), key: `distance:${code}`, countryCode: code, kind: 'distance', title: `${countryName(code)} – mýtné podle km`,
        detail: `cca ${km} km v zemi, tam i zpět · ${money(Math.round(eur), 'EUR')} · ${d.note}`,
        amount: toCzk(eur, 'EUR'), included: true,
      });
    }
  }
  if (route.line?.length && route.source === 'route') {
    for (const s of SECTIONS) {
      if (!route.countries.some((c) => c.code === s.code)) continue;
      if (route.line.some((p) => haversine(p, [s.lat, s.lon]) <= s.r)) {
        out.push({ id: uid(), key: `section:${s.key}`, countryCode: s.code, kind: 'section', title: s.title, detail: `úsekové mýto tam i zpět · ${money(s.price * 2, 'EUR')}`, amount: toCzk(s.price * 2, 'EUR'), included: true });
      }
    }
  }
  return out;
}

/** Zachová ruční úpravy: zapnutí/vypnutí a ručně přidané poplatky. */
export function mergeTolls(fresh: TripToll[], old: TripToll[] = []): TripToll[] {
  const prev = new Map(old.map((t) => [t.key, t]));
  return [...fresh.map((t) => (prev.has(t.key) ? { ...t, id: prev.get(t.key)!.id, included: prev.get(t.key)!.included } : t)), ...old.filter((t) => t.kind === 'manual')];
}

export const tollsTotal = (tolls?: TripToll[]) => (tolls ?? []).filter((t) => t.included).reduce((s, t) => s + t.amount, 0);
