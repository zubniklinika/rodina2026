import { Camera } from 'lucide-react';
import { useRef } from 'react';
import type { Member } from '../../db/types';
import { addFile } from '../../lib/files';
import { useFileUrl } from '../../lib/hooks';
import { Avatar, ColorPicker, Field, FormGrid, FormSection, Input, PALETTE, TextArea, useToast } from '../../ui';
import { CustomFieldInputs } from '../../components/pickers';
import { EditorSheet } from '../../components/records';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyMember(): Partial<Member> {
  return { firstName: '', lastName: '', color: PALETTE[Math.floor(Math.random() * PALETTE.length)], attachments: [], photoId: null };
}

function PhotoInput({ value, onChange, name, color }: { value?: string | null; onChange: (id: string | null) => void; name: string; color?: string }) {
  const url = useFileUrl(value);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  return (
    <div className="mb-6 flex flex-col items-center gap-2">
      <button type="button" onClick={() => input.current?.click()} className="relative">
        <Avatar name={name || '?'} color={color} src={url} size={96} />
        <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white ring-4 ring-bg"><Camera size={15} /></span>
      </button>
      <div className="flex gap-3 text-[14px]">
        <button type="button" className="text-accent" onClick={() => input.current?.click()}>{value ? 'Změnit fotografii' : 'Přidat fotografii'}</button>
        {value && <button type="button" className="text-danger" onClick={() => onChange(null)}>Odebrat</button>}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try { onChange((await addFile(f)).id); } catch (err) { toast.show((err as Error).message, 'error'); }
      }} />
    </div>
  );
}

export function MemberForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial: Partial<Member>; onSaved?: (id: string) => void }) {
  return (
    <EditorSheet<Member>
      entity="members" open={open} onClose={onClose} initial={initial} onSaved={onSaved}
      title={initial.id ? 'Upravit člena' : 'Nový člen rodiny'}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.firstName?.trim()) e.firstName = 'Zadejte jméno.';
        if (v.email && !EMAIL.test(v.email)) e.email = 'Neplatný e-mail.';
        if (v.birthDate && v.birthDate > new Date().toISOString().slice(0, 10)) e.birthDate = 'Datum narození nemůže být v budoucnosti.';
        return e;
      }}
      transform={(v) => ({ ...v, firstName: v.firstName?.trim(), lastName: v.lastName?.trim() ?? '' })}
    >
      {(v, set, err) => (
        <>
          <PhotoInput value={v.photoId} onChange={(photoId) => set({ photoId })} name={`${v.firstName ?? ''} ${v.lastName ?? ''}`} color={v.color} />
          <FormSection title="Základní údaje">
            <FormGrid>
              <Field label="Jméno" error={err.firstName} required><Input value={v.firstName ?? ''} onChange={(e) => set({ firstName: e.target.value })} autoComplete="off" /></Field>
              <Field label="Příjmení"><Input value={v.lastName ?? ''} onChange={(e) => set({ lastName: e.target.value })} autoComplete="off" /></Field>
              <Field label="Přezdívka / zobrazované jméno"><Input value={v.nickname ?? ''} onChange={(e) => set({ nickname: e.target.value })} /></Field>
              <Field label="Role v rodině" hint="např. otec, matka, syn, babička"><Input value={v.role ?? ''} onChange={(e) => set({ role: e.target.value })} /></Field>
              <Field label="Datum narození" error={err.birthDate}><Input type="date" value={v.birthDate ?? ''} onChange={(e) => set({ birthDate: e.target.value })} /></Field>
            </FormGrid>
            <Field label="Barva"><ColorPicker value={v.color ?? PALETTE[0]} onChange={(color) => set({ color })} /></Field>
          </FormSection>
          <FormSection title="Kontakt">
            <FormGrid>
              <Field label="Telefon"><Input type="tel" value={v.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
              <Field label="E-mail" error={err.email}><Input type="email" value={v.email ?? ''} onChange={(e) => set({ email: e.target.value })} /></Field>
            </FormGrid>
            <Field label="Adresa"><TextArea rows={2} value={v.address ?? ''} onChange={(e) => set({ address: e.target.value })} /></Field>
          </FormSection>
          <FormSection title="Poznámky">
            <TextArea rows={4} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="Osobní poznámky, alergie, velikosti…" />
            <CustomFieldInputs entity="members" value={v.custom} onChange={(custom) => set({ custom })} />
          </FormSection>
        </>
      )}
    </EditorSheet>
  );
}
