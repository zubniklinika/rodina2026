import type { Trip, TripKind, TripPlace, TripTransport } from '../../db/types';
import { Field, FormGrid, FormSection, Input, MoneyInput, Segmented, TextArea } from '../../ui';
import { CustomFieldInputs, MemberPicker } from '../../components/pickers';
import { EditorSheet } from '../../components/records';
import { useMembers } from '../../lib/hooks';
import { useState, type ReactNode } from 'react';
import { PRAGUE, placeLabel } from './geo';
import { MapPreview } from './MapPreview';
import { PlaceInput } from './PlaceInput';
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
  return (
    <EditorSheet<Trip> entity="trips" open onClose={onClose}
      onSaved={(id) => { void syncTrip(id); onSaved?.(id); }}
      initial={{ memberIds: [], bookings: [], itinerary: [], expenses: [], contacts: [], photoIds: [], attachments: [], kind: initial.id ? initial.kind : 'summer', ...initial }}
      title={initial.id ? 'Upravit cestu' : 'Nová cesta'}
      transform={(v) => {
        if (v.transportMode === 'car' && v.origin) { try { localStorage.setItem(ORIGIN_KEY, JSON.stringify(v.origin)); } catch { /* ignore */ } }
        return {
          ...v, title: v.title?.trim(), destination: v.destination?.trim() ?? '',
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
            <Segmented className="w-full" value={v.kind ?? 'other'} onChange={(kind: TripKind) => set({ kind })}
              options={[{ value: 'summer', label: '☀️ Léto' }, { value: 'ski', label: '⛷️ Lyže' }, { value: 'xc', label: '🎿 Běžky' }, { value: 'other', label: 'Jiná' }]} />
          </Labeled>
          <FormGrid>
            <Field label="Název cesty" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder={v.kind === 'ski' ? 'např. Hory 2027' : 'např. Léto u moře 2027'} /></Field>
            <PlaceInput label="Destinace" required error={err.destination} value={v.destination ?? ''} place={v.place} kind={v.kind}
              placeholder={v.kind === 'ski' || v.kind === 'xc' ? 'Středisko, město…' : 'Město, letovisko, země…'}
              onChange={(destination, place) => set({ destination, place })} />
          </FormGrid>
          {v.place && <MapPreview place={v.place} height={150} />}
          <FormGrid>
            <Field label="Odjezd" error={err.startDate} required><Input type="date" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value, endDate: v.endDate && v.endDate >= e.target.value ? v.endDate : e.target.value })} /></Field>
            <Field label="Návrat" error={err.endDate} required><Input type="date" value={v.endDate ?? ''} min={v.startDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
          </FormGrid>
          <Labeled label="Doprava">
            <Segmented className="w-full" value={v.transportMode ?? 'other'} onChange={(transportMode: TripTransport) => set({ transportMode, ...(transportMode === 'car' && !v.origin ? { origin: lastOrigin() } : {}) })}
              options={[{ value: 'car', label: '🚗 Autem' }, { value: 'plane', label: '✈️ Letecky' }, { value: 'other', label: 'Jinak' }]} />
          </Labeled>
          {v.transportMode === 'car' && (
            <div>
              <OriginInput value={v.origin} onChange={(origin) => set({ origin })} />
              <p className="mt-1 px-1 text-[12px] text-tertiary">Po uložení se spočítá trasa, průjezdné země a dálniční poplatky – započtou se do nákladů.</p>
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

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label}><span className="mb-1 block px-1 text-[13px] font-medium text-secondary">{label}</span>{children}</div>;
}

function OriginInput({ value, onChange }: { value?: TripPlace; onChange: (p?: TripPlace) => void }) {
  const [text, setText] = useState(value ? placeLabel(value) : '');
  return <PlaceInput label="Odkud" value={text} place={value} placeholder="Místo odjezdu" onChange={(t, p) => { setText(t); onChange(p); }} />;
}

export { KIND_LABEL };
