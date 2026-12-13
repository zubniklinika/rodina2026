import type { EventRecord } from '../db/types';
import { todayStr } from '../lib/id';
import { Field, FormGrid, Input, TextArea, Toggle } from '../ui';
import { MemberSelect } from './pickers';
import { EditorSheet } from './records';

export function EventForm({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: Partial<EventRecord> }) {
  return (
    <EditorSheet<EventRecord> entity="events" open={open} onClose={onClose} initial={{ yearly: 0, date: todayStr(), ...initial }} size="sm" allowDelete
      title={initial.id ? 'Upravit termín' : 'Nový termín'}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title?.trim()) e.title = 'Zadejte název.';
        if (!v.date) e.date = 'Zadejte datum.';
        return e;
      }}>
      {(v, set, err) => (
        <div className="space-y-4">
          <Field label="Název" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Výročí svatby, STK, Očkování" /></Field>
          <FormGrid>
            <Field label="Datum" error={err.date} required><Input type="date" value={v.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
            <MemberSelect value={v.memberId} onChange={(memberId) => set({ memberId })} />
          </FormGrid>
          <Toggle checked={!!v.yearly} onChange={(b) => set({ yearly: b ? 1 : 0 })} label="Opakovat každý rok" description="Výročí, svátky, pravidelné kontroly" />
          <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
        </div>
      )}
    </EditorSheet>
  );
}
