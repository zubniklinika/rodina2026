import type { DocumentRecord } from '../../db/types';
import { Field, FormGrid, FormSection, Input, TextArea } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CategorySelect, CustomFieldInputs, MemberPicker } from '../../components/pickers';
import { EditorSheet } from '../../components/records';

export function DocumentForm({ initial, onClose, onSaved }: { initial: Partial<DocumentRecord>; onClose: () => void; onSaved?: (id: string) => void }) {
  return (
    <EditorSheet<DocumentRecord> entity="documents" open onClose={onClose} onSaved={onSaved}
      initial={{ memberIds: [], attachments: [], remindDays: 60, tags: [], ...initial }}
      title={initial.id ? 'Upravit dokument' : 'Nový dokument'}
      transform={(v) => ({ ...v, title: v.title?.trim(), tags: (v.tags ?? []).map((t) => t.trim()).filter(Boolean) })}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title) e.title = 'Zadejte název dokumentu.';
        if (v.expiryDate && v.issueDate && v.expiryDate < v.issueDate) e.expiryDate = 'Platnost musí končit po vydání.';
        if (v.remindDays !== undefined && (v.remindDays < 0 || v.remindDays > 730)) e.remindDays = '0–730 dní.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <FormSection>
            <Field label="Název" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Cestovní pas – Jana" /></Field>
            <FormGrid>
              <CategorySelect scope="document" label="Složka" emptyLabel="Nezařazeno" value={v.categoryId} onChange={(categoryId) => set({ categoryId })} />
              <Field label="Číslo dokladu / smlouvy"><Input value={v.number ?? ''} onChange={(e) => set({ number: e.target.value })} /></Field>
              <Field label="Datum vydání / podpisu"><Input type="date" value={v.issueDate ?? ''} onChange={(e) => set({ issueDate: e.target.value })} /></Field>
              <Field label="Platnost do" error={err.expiryDate}><Input type="date" value={v.expiryDate ?? ''} onChange={(e) => set({ expiryDate: e.target.value })} /></Field>
              <Field label="Upozornit dní předem" error={err.remindDays} hint="Upozornění na přehledu před koncem platnosti">
                <Input type="number" min={0} max={730} value={v.remindDays ?? ''} onChange={(e) => set({ remindDays: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </Field>
              <Field label="Štítky" hint="oddělte čárkou"><Input value={(v.tags ?? []).join(',')} onChange={(e) => set({ tags: e.target.value.split(',') })} /></Field>
            </FormGrid>
            <MemberPicker label="Týká se" value={v.memberIds ?? []} onChange={(memberIds) => set({ memberIds })} />
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
            <CustomFieldInputs entity="documents" value={v.custom} onChange={(custom) => set({ custom })} />
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Soubory (PDF, fotografie…)" />
        </>
      )}
    </EditorSheet>
  );
}
