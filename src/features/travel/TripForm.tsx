import type { Trip } from '../../db/types';
import { Field, FormGrid, FormSection, Input, MoneyInput, TextArea } from '../../ui';
import { CustomFieldInputs, MemberPicker } from '../../components/pickers';
import { EditorSheet } from '../../components/records';

export function TripForm({ initial, onClose, onSaved }: { initial: Partial<Trip>; onClose: () => void; onSaved?: (id: string) => void }) {
  return (
    <EditorSheet<Trip> entity="trips" open onClose={onClose} onSaved={onSaved}
      initial={{ memberIds: [], bookings: [], itinerary: [], expenses: [], contacts: [], photoIds: [], attachments: [], ...initial }}
      title={initial.id ? 'Upravit cestu' : 'Nová cesta'}
      transform={(v) => ({ ...v, title: v.title?.trim(), destination: v.destination?.trim() ?? '', budget: v.budget === undefined || (v.budget as unknown) === '' ? undefined : Number(v.budget) })}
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
          <FormGrid>
            <Field label="Název cesty" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Léto u moře 2027" /></Field>
            <Field label="Destinace" error={err.destination} required><Input value={v.destination ?? ''} onChange={(e) => set({ destination: e.target.value })} placeholder="Město, země" /></Field>
            <Field label="Odjezd" error={err.startDate} required><Input type="date" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value, endDate: v.endDate && v.endDate >= e.target.value ? v.endDate : e.target.value })} /></Field>
            <Field label="Návrat" error={err.endDate} required><Input type="date" value={v.endDate ?? ''} min={v.startDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
            <Field label="Doprava"><Input value={v.transport ?? ''} onChange={(e) => set({ transport: e.target.value })} placeholder="Letadlo, auto, vlak…" /></Field>
            <Field label="Ubytování"><Input value={v.accommodation ?? ''} onChange={(e) => set({ accommodation: e.target.value })} placeholder="Hotel, apartmán…" /></Field>
            <Field label="Rozpočet"><MoneyInput value={v.budget as number} onChange={(b) => set({ budget: b === '' ? undefined : (b as number) })} /></Field>
          </FormGrid>
          <MemberPicker label="Kdo jede" value={v.memberIds ?? []} onChange={(memberIds) => set({ memberIds })} />
          <Field label="Poznámky"><TextArea rows={3} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          <CustomFieldInputs entity="trips" value={v.custom} onChange={(custom) => set({ custom })} />
        </FormSection>
      )}
    </EditorSheet>
  );
}
