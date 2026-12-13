import type { DocumentRecord, Member } from '../../db/types';
import { ageOf } from '../../lib/finance';
import { todayStr } from '../../lib/id';

/** Osobní doklady, které by měl mít každý člen (podle věku). */
type Kind = 'id' | 'passport' | 'insurance' | 'birth';
const KINDS: { kind: Kind; label: string; re: RegExp; expires: boolean; needed: (age: number | null) => boolean }[] = [
  { kind: 'id', label: 'Občanský průkaz', re: /ob[cč]ansk|\bOP\b|identity card/i, expires: true, needed: (a) => a === null || a >= 15 },
  { kind: 'passport', label: 'Cestovní pas', re: /\bpas\b|\bpasu\b|cestovn[ií] pas|passport/i, expires: true, needed: () => true },
  { kind: 'insurance', label: 'Průkaz zdravotní pojišťovny', re: /pojiš[tť]ovn|zdravotn[ií] poji|kartička poji|průkaz poji|\bEHIC\b|\bVZP\b|\bZPMV\b|\bOZP\b|\bČPZP\b/i, expires: true, needed: () => true },
  { kind: 'birth', label: 'Rodný list', re: /rodn[ýy] list/i, expires: false, needed: () => true },
];
const TRAVEL_INSURANCE = /cestovn[ií] poji/i;

export type DocGap = { key: string; text: string; tone: 'missing' | 'expired' | 'expiring' | 'incomplete'; to: string };

function kindOf(d: DocumentRecord): Kind | null {
  const s = [d.title, ...(d.tags ?? [])].join(' ');
  for (const k of KINDS) {
    if (k.kind === 'insurance' && TRAVEL_INSURANCE.test(s)) continue;
    if (k.re.test(s)) return k.kind;
  }
  return null;
}

/** Co je potřeba doplnit z osobních dokladů člena: chybějící doklady, prošlé, bez čísla / platnosti / skenu. */
export function memberDocGaps(m: Member, docs: DocumentRecord[], today = todayStr()): DocGap[] {
  const age = ageOf(m.birthDate);
  const mine = docs.filter((d) => !d.archived && d.memberIds.includes(m.id));
  const in6m = new Date(today); in6m.setMonth(in6m.getMonth() + 6);
  const soon = in6m.toISOString().slice(0, 10);
  const out: DocGap[] = [];
  for (const k of KINDS) {
    const doc = mine.filter((d) => kindOf(d) === k.kind).sort((a, b) => (b.expiryDate ?? '9999').localeCompare(a.expiryDate ?? '9999'))[0];
    if (!doc) {
      if (k.needed(age)) out.push({ key: k.kind, text: `${k.label} – chybí`, tone: 'missing', to: `/dokumenty?new=1&member=${m.id}&folder=doc-id&title=${encodeURIComponent(k.label)}` });
      continue;
    }
    const to = `/dokumenty/${doc.id}`;
    if (k.expires && doc.expiryDate && doc.expiryDate < today) { out.push({ key: k.kind, text: `${k.label} – platnost skončila, obnovit`, tone: 'expired', to }); continue; }
    const missing = [!doc.number && 'číslo', k.expires && !doc.expiryDate && 'platnost', !doc.attachments?.length && 'sken'].filter(Boolean);
    const fill = missing.length ? `doplnit ${missing.join(', ')}` : '';
    if (k.expires && doc.expiryDate && doc.expiryDate < soon) { out.push({ key: k.kind, text: `${k.label} – platnost končí do 6 měsíců${fill ? `; ${fill}` : ''}`, tone: 'expiring', to }); continue; }
    if (fill) out.push({ key: k.kind, text: `${k.label} – ${fill}`, tone: 'incomplete', to });
  }
  return out;
}

/** „1 rok“, „3 roky“, „41 let“; do roka v měsících. */
export function ageLabel(birth?: string): string | null {
  const a = ageOf(birth);
  if (a === null) return null;
  if (a === 0 && birth) {
    const b = new Date(birth), t = new Date();
    const mo = Math.max(0, (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth() - (t.getDate() < b.getDate() ? 1 : 0));
    return `${mo} ${mo === 1 ? 'měsíc' : mo >= 2 && mo <= 4 ? 'měsíce' : 'měsíců'}`;
  }
  return `${a} ${a === 1 ? 'rok' : a >= 2 && a <= 4 ? 'roky' : 'let'}`;
}
