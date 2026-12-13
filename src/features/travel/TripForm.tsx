import type { FuelType, Trip, TripCar, TripKind, TripPlace, TripTransport } from '../../db/types';
import { db } from '../../db/db';
import { Field, FormGrid, FormSection, Input, MoneyInput, Segmented, Select, TextArea } from '../../ui';
import { CustomFieldInputs, MemberPicker } from '../../components/pickers';
import { EditorSheet } from '../../components/records';
import { useMembers, useSetting } from '../../lib/hooks';
import { clsx } from 'clsx';
import { useState, type ReactNode } from 'react';
import { HOME_KEY, PRAGUE, placeLabel } from './geo';
import { MapPreview } from './MapPreview';
import { PlaceInput } from './PlaceInput';
import { CAR_KEY, DEFAULT_CAR, FUELS, parseDecimal } from './fuel';
import { KIND_LABEL, TRANSPORT_LABEL } from './prep';
import { syncTrip } from './sync';
import { TravelDocs } from './TravelDocs';

const ORIGIN_KEY = 'rodina:trip-origin';
function lastOrigin(): TripPlace {
  try { const s = localStorage.getItem(ORIGIN_KEY); if (s) return JSON.parse(s) as TripPlace; } catch { /* ignore */ }
  return PRAGUE;
}

export function normalizeUrl(u?: string) {
  const s = u?.trim();
  if (!s) return undefined;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

export function TripForm({ initial, onClose, onSaved }: { initial: Partial<Trip>; onClose: () => void; onSaved?: (id: string) => void }) {
  const members = useMembers(true);
  const [home] = useSetting<TripPlace | null>(HOME_KEY, null);
  const [savedCar] = useSetting<TripCar>(CAR_KEY, DEFAULT_CAR);
  return (
    <EditorSheet<Trip> entity="trips" open onClose={onClose}
      onSaved={(id) => { void syncTrip(id); onSaved?.(id); }}
      initial={{ memberIds: [], bookings: [], itinerary: [], expenses: [], contacts: [], photoIds: [], attachments: [], kind: initial.id ? initial.kind : 'summer', ...initial }}
      title={initial.id ? 'Upravit cestu' : 'Nová cesta'}
      transform={(v) => {
        if (v.transportMode === 'car' && v.origin) { try { localStorage.setItem(ORIGIN_KEY, JSON.stringify(v.origin)); } catch { /* ignore */ } }
        // spotřebu a cenu si pamatujeme jako výchozí pro další cesty
        if (v.transportMode === 'car' && v.car?.consumption) void db.settings.put({ key: CAR_KEY, value: v.car });
        return {
          ...v, car: v.transportMode === 'car' ? v.car ?? savedCar : v.car, title: v.title?.trim(), destination: v.destination?.trim() ?? '',
          accommodationUrl: normalizeUrl(v.accommodationUrl),
          transport: v.transportMode && v.transportMode !== 'other' ? TRANSPORT_LABEL[v.transportMode] : v.transport,
          budget: v.budget === undefined || (v.budget as unknown) === '' ? undefined : Number(v.budget),
        };
      }}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title) e.title = 'Zadejte název cesty.';
        if (!v.destination) e.destination = 'Zadejte destinaci.';
        if (!v.startDate) e.startDate = 'Zadejte datum odjezdu.';
        if (!v.endDate) e.endDate = 'Zadejte datum návratu.';
        if (v.startDate && v.endDate && v.endDate < v.startDate) e.endDate = 'Návrat musí být po odjezdu.';
        return e;
      }}>
      {(v, set, err) => (
        <FormSection>
          <Labeled label="Typ cesty">
            <KindPicker value={v.kind ?? 'other'} onChange={(kind) => set({ kind })} />
          </Labeled>
          <FormGrid>
            <Field label="Název cesty" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder={v.kind === 'ski' ? 'např. Hory 2027' : 'např. Léto u moře 2027'} /></Field>
            <PlaceInput label="Destinace" required error={err.destination} value={v.destination ?? ''} place={v.place} kind={v.kind}
              placeholder={v.kind === 'ski' || v.kind === 'xc' ? 'Středisko, město…' : 'Město, hotel, ulice, adresa…'}
              onChange={(destination, place) => set({ destination, place })} />
          </FormGrid>
          {v.place && <MapPreview place={v.place} height={150} />}
          <FormGrid>
            <Field label="Odjezd" error={err.startDate} required><Input type="date" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value, endDate: v.endDate && v.endDate >= e.target.value ? v.endDate : e.target.value })} /></Field>
            <Field label="Návrat" error={err.endDate} required><Input type="date" value={v.endDate ?? ''} min={v.startDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
          </FormGrid>
          <Labeled label="Doprava">
            <Segmented className="w-full" value={v.transportMode ?? 'other'} onChange={(transportMode: TripTransport) => set({ transportMode, ...(transportMode === 'car' && !v.origin ? { origin: home ?? lastOrigin() } : {}), ...(transportMode === 'car' && !v.car ? { car: savedCar } : {}) })}
              options={[{ value: 'car', label: '🚗 Autem' }, { value: 'plane', label: '✈️ Letecky' }, { value: 'other', label: 'Jinak' }]} />
          </Labeled>
          {v.transportMode === 'car' && (
            <div>
              <OriginInput value={v.origin} home={home} onChange={(origin) => set({ origin })} />
              {!home && <p className="mt-1 px-1 text-[12px] text-tertiary">Tip: adresu domova nastavíte v Nastavení → Domov a cestování.</p>}
              <CarInputs value={v.car ?? savedCar} onChange={(car) => set({ car })} />
              <p className="mt-1 px-1 text-[12px] text-tertiary">Po uložení se spočítá trasa, průjezdné země, palivo a dálniční poplatky – vše se započte do nákladů.</p>
            </div>
          )}
          {v.transportMode === 'plane' && <p className="-mt-2 px-1 text-[12px] text-tertiary">Letenky a čísla letů přidáte v detailu cesty v záložce Rezervace.</p>}
          {(v.transportMode ?? 'other') === 'other' && (
            <Field label="Popis dopravy"><Input value={v.transport ?? ''} onChange={(e) => set({ transport: e.target.value })} placeholder="Vlak, autobus, loď…" /></Field>
          )}
          <FormGrid>
            <Field label="Ubytování"><Input value={v.accommodation ?? ''} onChange={(e) => set({ accommodation: e.target.value })} placeholder="Hotel, apartmán…" /></Field>
            <Field label="Web ubytování"><Input type="url" inputMode="url" autoCapitalize="none" value={v.accommodationUrl ?? ''} onChange={(e) => set({ accommodationUrl: e.target.value })} placeholder="https://…" /></Field>
            <Field label="Rozpočet"><MoneyInput value={v.budget as number} onChange={(b) => set({ budget: b === '' ? undefined : (b as number) })} /></Field>
          </FormGrid>
          <MemberPicker label="Kdo jede" value={v.memberIds ?? []} onChange={(memberIds) => set({ memberIds })} />
          <TravelDocs links={false} trip={{ place: v.place, startDate: v.startDate ?? '', endDate: v.endDate ?? '' }} members={members.filter((m) => (v.memberIds ?? []).includes(m.id))} />
          <Field label="Poznámky"><TextArea rows={3} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          <CustomFieldInputs entity="trips" value={v.custom} onChange={(custom) => set({ custom })} />
        </FormSection>
      )}
    </EditorSheet>
  );
}

function CarInputs({ value, onChange }: { value: TripCar; onChange: (c: TripCar) => void }) {
  const unit = FUELS[value.fuel].unit;
  return (
    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Field label="Palivo">
        <Select value={value.fuel} onChange={(e) => { const fuel = e.target.value as FuelType; onChange({ ...value, fuel, price: FUELS[fuel].price }); }}>
          {(Object.keys(FUELS) as FuelType[]).map((f) => <option key={f} value={f}>{FUELS[f].label}</option>)}
        </Select>
      </Field>
      <Field label={`Spotřeba (${unit}/100 km)`}>
        <DecimalInput value={value.consumption} onChange={(consumption) => onChange({ ...value, consumption })} placeholder={unit === 'kWh' ? 'např. 18' : 'např. 6,5'} />
      </Field>
      <Field label={`Cena (Kč/${unit})`}>
        <DecimalInput value={value.price} onChange={(price) => onChange({ ...value, price })} placeholder={String(FUELS[value.fuel].price)} />
      </Field>
    </div>
  );
}

/** Desetinné číslo s českou čárkou; text si drží lokálně, aby šlo napsat „6,“. */
function DecimalInput({ value, onChange, placeholder }: { value?: number; onChange: (n?: number) => void; placeholder?: string }) {
  const fmt = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','));
  const [text, setText] = useState(fmt(value));
  const shown = parseDecimal(text) === value ? text : fmt(value);
  return <Input inputMode="decimal" className="tabular" value={shown} placeholder={placeholder} onChange={(e) => { setText(e.target.value); onChange(parseDecimal(e.target.value)); }} />;
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label}><span className="mb-1 block px-1 text-[13px] font-medium text-secondary">{label}</span>{children}</div>;
}

const originText = (p?: TripPlace) => (p ? (p.address ? `🏠 Domov – ${p.address}` : placeLabel(p)) : '');
function OriginInput({ value, home, onChange }: { value?: TripPlace; home: TripPlace | null; onChange: (p?: TripPlace) => void }) {
  const [text, setText] = useState(originText(value));
  return <PlaceInput label="Odkud" value={text} place={value} placeholder="Místo odjezdu" extra={home ? [{ ...home, name: '🏠 Domov', admin1: home.address, country: undefined }] : []}
    onChange={(t, p) => { const h = p && home && p.lat === home.lat && p.lon === home.lon ? home : p; setText(h ? originText(h) : t); onChange(h); }} />;
}

const KINDS: { value: TripKind; icon: string; label: string }[] = [
  { value: 'summer', icon: '☀️', label: 'Léto' }, { value: 'ski', icon: '⛷️', label: 'Lyže' }, { value: 'xc', icon: '🎿', label: 'Běžky' },
  { value: 'bike', icon: '🚴', label: 'Kolo' }, { value: 'kite', icon: '🪁', label: 'Kitesurfing' }, { value: 'other', icon: '🧳', label: 'Jiná' },
];
function KindPicker({ value, onChange }: { value: TripKind; onChange: (k: TripKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Typ cesty" className="grid grid-cols-3 gap-2">
      {KINDS.map((k) => (
        <button key={k.value} type="button" role="radio" aria-checked={value === k.value} onClick={() => onChange(k.value)}
          className={clsx('flex flex-col items-center gap-0.5 rounded-[12px] px-2 py-2 text-[13px] font-medium transition',
            value === k.value ? 'bg-accent text-white shadow-sm' : 'bg-fill text-label hover:bg-fill/70')}>
          <span className="text-[20px] leading-none" aria-hidden>{k.icon}</span>{k.label}
        </button>
      ))}
    </div>
  );
}

export { KIND_LABEL };
