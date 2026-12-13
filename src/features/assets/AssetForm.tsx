import type { Asset, AssetType } from '../../db/types';
import { todayStr, uid } from '../../lib/id';
import { Field, FormGrid, FormSection, Input, MoneyInput, Select, TextArea } from '../../ui';
import { Attachments, Photos } from '../../components/Attachments';
import { CategorySelect, CustomFieldInputs, MemberPicker } from '../../components/pickers';
import { EditorSheet } from '../../components/records';
import { useMembers } from '../../lib/hooks';
import { memberName } from '../../components/pickers';
import { ASSET_TYPES } from './shared';

function SharesInput({ ownerIds, shares, onChange }: { ownerIds: string[]; shares: Record<string, number>; onChange: (s: Record<string, number>) => void }) {
  const members = useMembers();
  if (ownerIds.length < 2) return null;
  const total = ownerIds.reduce((s, id) => s + (shares[id] ?? 0), 0);
  return (
    <Field label="Podíly spoluvlastníků (%)" error={total && total !== 100 ? `Součet podílů je ${total} % (má být 100 %).` : null}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ownerIds.map((id) => (
          <label key={id} className="flex items-center gap-2 rounded-[10px] bg-fill px-3 py-1.5 text-[14px]">
            <span className="min-w-0 flex-1 truncate">{memberName(members.find((m) => m.id === id))}</span>
            <input type="number" min={0} max={100} className="w-14 bg-transparent text-right outline-none" value={shares[id] ?? ''}
              onChange={(e) => onChange({ ...shares, [id]: Number(e.target.value) })} aria-label="Podíl v %" />
          </label>
        ))}
      </div>
    </Field>
  );
}

export function AssetForm({ initial, onClose, onSaved }: { initial: Partial<Asset>; onClose: () => void; onSaved?: (id: string) => void }) {
  return (
    <EditorSheet<Asset> entity="assets" open onClose={onClose} onSaved={onSaved} size="lg"
      initial={{ type: 'real-estate', ownerIds: [], photoIds: [], attachments: [], valuations: [], categoryId: ASSET_TYPES['real-estate'].category, ...initial }}
      title={initial.id ? 'Upravit majetek' : 'Nový majetek'}
      transform={(v) => {
        const currentValue = Number(v.currentValue);
        const valuations = [...(v.valuations ?? [])];
        // Při změně aktuální hodnoty se automaticky zapíše ocenění do historie.
        if (!initial.id || currentValue !== initial.currentValue) {
          const today = todayStr();
          const idx = valuations.findIndex((x) => x.date === today);
          if (idx >= 0) valuations[idx] = { ...valuations[idx], value: currentValue };
          else valuations.push({ id: uid(), date: today, value: currentValue, note: initial.id ? 'Aktualizace hodnoty' : 'Počáteční ocenění' });
          if (!initial.id && v.acquiredDate && v.purchasePrice && v.acquiredDate < today) valuations.push({ id: uid(), date: v.acquiredDate, value: Number(v.purchasePrice), note: 'Pořizovací cena' });
        }
        return { ...v, name: v.name?.trim(), currentValue, purchasePrice: v.purchasePrice === undefined || (v.purchasePrice as unknown) === '' ? undefined : Number(v.purchasePrice), valuations: valuations.sort((a, b) => a.date.localeCompare(b.date)) };
      }}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.name) e.name = 'Zadejte název.';
        if (!Number.isFinite(v.currentValue) || (v.currentValue ?? -1) < 0) e.currentValue = 'Zadejte odhadovanou hodnotu.';
        if (v.purchasePrice !== undefined && (!Number.isFinite(v.purchasePrice) || v.purchasePrice < 0)) e.purchasePrice = 'Neplatná částka.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <FormSection title="Základní údaje">
            <FormGrid>
              <Field label="Název" error={err.name} required><Input value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="např. Byt Praha, Škoda Octavia" /></Field>
              <Field label="Typ majetku">
                <Select value={v.type} onChange={(e) => { const type = e.target.value as AssetType; set({ type, categoryId: ASSET_TYPES[type].category }); }}>
                  {Object.entries(ASSET_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
                </Select>
              </Field>
              <CategorySelect scope="asset" value={v.categoryId} onChange={(categoryId) => set({ categoryId })} />
              <Field label="Datum pořízení"><Input type="date" value={v.acquiredDate ?? ''} onChange={(e) => set({ acquiredDate: e.target.value })} /></Field>
              <Field label="Pořizovací cena" error={err.purchasePrice}><MoneyInput value={v.purchasePrice as number} onChange={(p) => set({ purchasePrice: p === '' ? undefined : (p as number) })} /></Field>
              <Field label="Aktuální odhadovaná hodnota" error={err.currentValue} required hint="Změna se zapíše do historie ocenění"><MoneyInput value={v.currentValue as number} onChange={(c) => set({ currentValue: c as number })} invalid={!!err.currentValue} /></Field>
            </FormGrid>
          </FormSection>
          <FormSection title="Vlastnictví">
            <MemberPicker label="Vlastník / spoluvlastníci" value={v.ownerIds ?? []} onChange={(ownerIds) => set({ ownerIds })} />
            <SharesInput ownerIds={v.ownerIds ?? []} shares={v.ownerShares ?? {}} onChange={(ownerShares) => set({ ownerShares })} />
          </FormSection>
          <FormSection title="Poznámky">
            <TextArea rows={3} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="Adresa, VIN, SPZ, číslo LV, pojištění…" />
            <CustomFieldInputs entity="assets" value={v.custom} onChange={(custom) => set({ custom })} />
          </FormSection>
          <div className="space-y-6">
            <Photos ids={v.photoIds ?? []} onChange={(photoIds) => set({ photoIds })} />
            <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Dokumenty" />
          </div>
        </>
      )}
    </EditorSheet>
  );
}
