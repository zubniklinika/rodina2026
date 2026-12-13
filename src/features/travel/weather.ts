/**
 * Počasí v destinaci (Open-Meteo, bez klíče; volá se jen na vyžádání).
 *  - do 16 dní dopředu: předpověď po dnech,
 *  - dál: obvyklé počasí ve stejném období za posledních 5 let.
 */
import type { TripPlace } from '../../db/types';

export type WeatherDay = { date: string; tmax: number; tmin: number; precip: number; snow: number; wind: number; code?: number };
/** Vítr v uzlech (kn). `windyShare` = podíl dní s maximem větru aspoň 12 kn (vhodné pro kite). */
export type Climate = { years: number; tmax: number; tmin: number; precipPerDay: number; rainyShare: number; snowPerDay: number; days: number; wind: number; windyShare: number };
export type WeatherResult =
  | { type: 'forecast'; days: WeatherDay[]; partial: boolean }
  | { type: 'climate'; climate: Climate };

const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max';
export const KITE_KN = 12;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const addYears = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() + n); return iso(d); };

type Daily = { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; precipitation_sum: (number | null)[]; snowfall_sum: (number | null)[]; wind_speed_10m_max?: (number | null)[]; weather_code?: (number | null)[] };

function base(p: TripPlace) {
  return `latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}${p.elevation != null ? `&elevation=${Math.round(p.elevation)}` : ''}&timezone=auto&wind_speed_unit=kn`;
}

export async function tripWeather(place: TripPlace, start: string, end: string, today = iso(new Date()), signal?: AbortSignal): Promise<WeatherResult> {
  const lastForecast = addDays(today, 15);
  if (end >= today && start <= lastForecast) {
    const s = start < today ? today : start;
    const e = end > lastForecast ? lastForecast : end;
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${base(place)}&daily=weather_code,${DAILY}&start_date=${s}&end_date=${e}`, { signal });
    if (!r.ok) throw new Error('Předpověď počasí není dostupná.');
    const d = (await r.json()).daily as Daily;
    return { type: 'forecast', partial: e < end, days: d.time.map((t, i) => ({ date: t, tmax: d.temperature_2m_max[i] ?? NaN, tmin: d.temperature_2m_min[i] ?? NaN, precip: d.precipitation_sum[i] ?? 0, snow: d.snowfall_sum[i] ?? 0, wind: d.wind_speed_10m_max?.[i] ?? 0, code: d.weather_code?.[i] ?? undefined })) };
  }
  // obvyklé počasí: stejné dny v posledních 5 letech (data archivu mají zpoždění několik dní)
  const windows: [string, string][] = [];
  for (let y = 1; y < 12 && windows.length < 5; y++) {
    const ws = addYears(start, -y), we = addYears(end, -y);
    if (we < addDays(today, -6)) windows.push([ws, we]);
  }
  if (!windows.length) throw new Error('Pro toto období nejsou data.');
  const from = windows[windows.length - 1][0], to = windows[0][1];
  const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?${base(place)}&daily=${DAILY}&start_date=${from}&end_date=${to}`, { signal });
  if (!r.ok) throw new Error('Údaje o počasí nejsou dostupné.');
  const d = (await r.json()).daily as Daily;
  return { type: 'climate', climate: summarize(d, windows) };
}

export function summarize(d: Daily, windows: [string, string][]): Climate {
  const idx = d.time.map((t, i) => (windows.some(([a, b]) => t >= a && t <= b) ? i : -1)).filter((i) => i >= 0 && d.temperature_2m_max[i] != null);
  const avg = (arr: (number | null)[]) => idx.reduce((s, i) => s + (arr[i] ?? 0), 0) / (idx.length || 1);
  return {
    years: windows.length, days: idx.length,
    tmax: avg(d.temperature_2m_max), tmin: avg(d.temperature_2m_min),
    precipPerDay: avg(d.precipitation_sum), snowPerDay: avg(d.snowfall_sum),
    rainyShare: idx.filter((i) => (d.precipitation_sum[i] ?? 0) >= 1).length / (idx.length || 1),
    wind: d.wind_speed_10m_max ? avg(d.wind_speed_10m_max) : 0,
    windyShare: d.wind_speed_10m_max ? idx.filter((i) => (d.wind_speed_10m_max![i] ?? 0) >= KITE_KN).length / (idx.length || 1) : 0,
  };
}

/** WMO kód počasí → popis a emoji. */
export function weatherInfo(code?: number): { label: string; icon: string } {
  if (code === undefined) return { label: '', icon: '🌡️' };
  if (code === 0) return { label: 'Jasno', icon: '☀️' };
  if (code <= 2) return { label: 'Polojasno', icon: '🌤️' };
  if (code === 3) return { label: 'Zataženo', icon: '☁️' };
  if (code <= 48) return { label: 'Mlha', icon: '🌫️' };
  if (code <= 57) return { label: 'Mrholení', icon: '🌦️' };
  if (code <= 67) return { label: 'Déšť', icon: '🌧️' };
  if (code <= 77) return { label: 'Sněžení', icon: '🌨️' };
  if (code <= 82) return { label: 'Přeháňky', icon: '🌦️' };
  if (code <= 86) return { label: 'Sněhové přeháňky', icon: '🌨️' };
  return { label: 'Bouřky', icon: '⛈️' };
}

/* ---------- mezipaměť a hook ---------- */

const memo = new Map<string, WeatherResult>();
const LS = 'rodina:weather:';
/** Předpověď platí 3 hodiny, obvyklé počasí týden. */
const ttl = (r: WeatherResult) => (r.type === 'forecast' ? 3 : 24 * 7) * 3600_000;
const weatherKey = (p: TripPlace, start: string, end: string) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)},${start},${end}`;

export function cachedWeather(p: TripPlace, start: string, end: string): WeatherResult | null {
  const k = weatherKey(p, start, end);
  const m = memo.get(k);
  if (m) return m;
  try {
    const raw = localStorage.getItem(LS + k);
    if (raw) {
      const { at, r } = JSON.parse(raw) as { at: number; r: WeatherResult };
      if (Date.now() - at < ttl(r)) { memo.set(k, r); return r; }
      localStorage.removeItem(LS + k);
    }
  } catch { /* ignore */ }
  return null;
}

export async function loadWeather(p: TripPlace, start: string, end: string, force = false): Promise<WeatherResult> {
  if (!force) { const c = cachedWeather(p, start, end); if (c) return c; }
  const r = await tripWeather(p, start, end);
  const k = weatherKey(p, start, end);
  memo.set(k, r);
  try { localStorage.setItem(LS + k, JSON.stringify({ at: Date.now(), r })); } catch { /* plné úložiště – nevadí */ }
  return r;
}
