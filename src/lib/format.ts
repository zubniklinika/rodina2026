import type { Frequency } from '../db/types';

const currencyFmt = new Map<string, Intl.NumberFormat>();
export function money(v: number | undefined | null, currency = 'CZK', opts: { sign?: boolean; compact?: boolean } = {}) {
  let value = Number(v ?? 0);
  if (!Number.isFinite(value)) value = 0;
  if (Object.is(value, -0) || Math.abs(value) < 0.005) value = 0;
  const decimals = opts.compact ? 1 : Number.isInteger(Math.round(value * 100) / 100) ? 0 : 2;
  const key = `${currency}|${opts.compact ? 'c' : ''}|${decimals}`;
  let f = currencyFmt.get(key);
  if (!f) {
    f = new Intl.NumberFormat('cs-CZ', {
      style: 'currency', currency, maximumFractionDigits: decimals, minimumFractionDigits: opts.compact ? 0 : decimals,
      notation: opts.compact ? 'compact' : 'standard',
    });
    currencyFmt.set(key, f);
  }
  const s = f.format(value);
  return opts.sign && value > 0 ? '+' + s : s;
}

export function num(v: number) {
  return new Intl.NumberFormat('cs-CZ').format(v);
}

export function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function date(s?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric', year: 'numeric' }) {
  const d = parseDate(s);
  return d ? d.toLocaleDateString('cs-CZ', opts) : '—';
}

export function dateLong(s?: string | null) {
  return date(s, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function dateTime(s?: string | null) {
  if (!s) return '—';
  const d = new Date(s);
  return d.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function relativeDays(s?: string | null): string {
  const d = parseDate(s);
  if (!d) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'dnes';
  if (diff === 1) return 'zítra';
  if (diff === -1) return 'včera';
  if (diff > 0) return `za ${diff} ${plural(diff, 'den', 'dny', 'dní')}`;
  return `před ${-diff} ${plural(-diff, 'dnem', 'dny', 'dny')}`;
}

export function daysUntil(s?: string | null): number | null {
  const d = parseDate(s);
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} kB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Týdně', monthly: 'Měsíčně', quarterly: 'Čtvrtletně', 'half-yearly': 'Pololetně', yearly: 'Ročně',
};

export const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
export const MONTHS_SHORT = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];

/** Vyhledávání bez ohledu na diakritiku a velikost písmen. */
export function norm(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
export function matches(query: string, ...fields: unknown[]) {
  const q = norm(query).trim();
  if (!q) return true;
  const hay = fields.map(norm).join(' ');
  return q.split(/\s+/).every((t) => hay.includes(t));
}
