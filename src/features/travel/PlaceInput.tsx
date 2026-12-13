import { clsx } from 'clsx';
import { Loader2, MapPin, Star } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { TripKind, TripPlace } from '../../db/types';
import { flag, fold, placeLabel, presetSuggestions, searchPlaces, type Suggestion } from './geo';

/** Pole s našeptáváním míst: oblíbené destinace (offline) + vyhledávání online. */
export function PlaceInput({ label, value, place, onChange, kind, placeholder, error, required, extra = [] }: {
  label: string; value: string; place?: TripPlace; kind?: TripKind; placeholder?: string; error?: string; required?: boolean;
  onChange: (text: string, place?: TripPlace) => void;
  /** Návrhy navíc nahoře (např. domov). */
  extra?: Suggestion[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const q = typed ? value : '';

  useEffect(() => {
    if (!open || q.trim().length < 2) { setOnline([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      searchPlaces(q, ctrl.signal).then(setOnline).catch(() => setOnline([])).finally(() => setLoading(false));
    }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, open]);

  useEffect(() => {
    const close = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const presets = presetSuggestions(q, kind, q ? 4 : 8);
  const seen = new Set(presets.map((p) => `${p.name}|${p.countryCode}`));
  const list: (Suggestion & { preset?: boolean })[] = [
    ...extra.filter((e) => !q || fold(e.name + ' ' + (e.admin1 ?? '')).includes(fold(q))),
    ...presets.map((p) => ({ ...p, preset: true })),
    ...online.filter((o) => !seen.has(`${o.name}|${o.countryCode}`) && !presets.some((p) => Math.abs(p.lat - o.lat) < 0.05 && Math.abs(p.lon - o.lon) < 0.05)),
  ].slice(0, 12);

  const pick = (s: Suggestion) => {
    const { kinds: _k, hint: _h, what: _w, ...p } = s;
    onChange(placeLabel(p), p);
    setOpen(false); setTyped(false); setActive(-1);
  };

  return (
    <div className="relative" ref={boxRef}>
      <label htmlFor={id} className="mb-1 block px-1 text-[13px] font-medium text-secondary">{label}{required && <span className="text-danger"> *</span>}</label>
      <div className="relative">
        <input id={id} className={clsx('ds-input pr-9', error && 'ring-2 ring-danger/50')} value={value} placeholder={placeholder} autoComplete="off"
          role="combobox" aria-expanded={open} aria-controls={id + '-list'} aria-autocomplete="list"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setTyped(true); setOpen(true); setActive(-1); onChange(e.target.value, undefined); }}
          onKeyDown={(e) => {
            if (!open || !list.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(list.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(list[active]); }
            else if (e.key === 'Escape') setOpen(false);
          }} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-tertiary">
          {loading ? <Loader2 size={16} className="animate-spin" /> : place ? <span title="Místo upřesněno">{flag(place.countryCode) || <MapPin size={16} />}</span> : <MapPin size={16} />}
        </span>
      </div>
      {error ? <span className="mt-1 block px-1 text-[13px] text-danger" role="alert">{error}</span>
        : !place && value.trim() && !open ? <span className="mt-1 block px-1 text-[12px] text-warning">Vyberte místo ze seznamu – pak půjde mapa, trasa i počasí.</span> : null}
      {open && list.length > 0 && (
        <ul id={id + '-list'} role="listbox" className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-[14px] border border-separator bg-surface py-1 shadow-lg">
          {!q && kind && <li className="px-4 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wide text-tertiary">Oblíbené destinace</li>}
          {list.map((s, i) => (
            <li key={`${s.name}-${s.lat}-${s.lon}`} role="option" aria-selected={i === active}>
              <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => pick(s)}
                className={clsx('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-fill-2', i === active && 'bg-fill-2')}>
                <span className="w-6 text-center text-[18px]">{flag(s.countryCode)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{s.name}</span>
                  <span className="block truncate text-[12px] text-secondary">{[s.what, s.admin1 !== s.name ? s.admin1 : '', s.country].filter(Boolean).join(' · ')}</span>
                </span>
                {s.preset && s.kinds?.includes(kind as TripKind) && <Star size={13} className="text-warning" aria-label="Doporučeno" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
