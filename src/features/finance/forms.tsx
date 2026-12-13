import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import type { Account, AccountType, Liability, LiabilityType, RecurringPayment, Transaction } from '../../db/types';
import { nextOnOrAfter } from '../../lib/finance';
import { FREQUENCY_LABEL } from '../../lib/format';
import { todayStr } from '../../lib/id';
import { Field, FormGrid, FormSection, Input, MoneyInput, Segmented, Select, TextArea, Toggle } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CategorySelect, CustomFieldInputs, MemberPicker, MemberSelect } from '../../components/pickers';
import { EditorSheet } from '../../components/records';

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  bank: 'Běžný účet', savings: 'Spořicí účet', investment: 'Investiční účet', pension: 'Penzijní spoření',
  'building-savings': 'Stavební spoření', insurance: 'Životní pojištění', card: 'Platební karta', cash: 'Hotovost', other: 'Ostatní',
};
export const LIABILITY_TYPES: Record<LiabilityType, string> = {
  mortgage: 'Hypotéka', loan: 'Úvěr', 'consumer-loan': 'Spotřebitelský úvěr', leasing: 'Leasing', 'credit-card': 'Kreditní karta', other: 'Ostatní závazek',
};

const num = (v: unknown) => (v === '' || v === undefined || v === null ? NaN : Number(v));
const positive = (v: unknown) => Number.isFinite(num(v)) && num(v) > 0;
const nonNeg = (v: unknown) => Number.isFinite(num(v)) && num(v) >= 0;
const optNum = (v: unknown) => (v === '' || v === undefined || v === null ? undefined : Number(v));

function AccountSelect({ value, onChange }: { value?: string | null; onChange: (v: string | null) => void }) {
  const accounts = useLiveQuery(() => db.accounts.filter((a) => !a.archived).toArray(), []) ?? [];
  return (
    <Field label="Účet">
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
    </Field>
  );
}

export function TransactionForm({ initial, onClose, onSaved }: { initial: Partial<Transaction>; onClose: () => void; onSaved?: (id: string) => void }) {
  return (
    <EditorSheet<Transaction> entity="transactions" open onClose={onClose} allowDelete onSaved={onSaved}
      initial={{ direction: 'expense', date: todayStr(), paymentType: 'one-time', attachments: [], ...initial }}
      title={initial.id ? 'Upravit záznam' : 'Nový finanční záznam'}
      transform={(v) => ({ ...v, title: v.title?.trim(), amount: Number(v.amount) })}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title) e.title = 'Zadejte název.';
        if (!positive(v.amount)) e.amount = 'Zadejte kladnou částku.';
        if (!v.date) e.date = 'Zadejte datum.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <Segmented className="mb-5 w-full" value={v.direction ?? 'expense'} onChange={(direction) => set({ direction, categoryId: null })}
            options={[{ value: 'expense', label: 'Výdaj' }, { value: 'income', label: 'Příjem' }]} />
          <FormSection>
            <Field label="Název" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Nákup potravin, Výplata" /></Field>
            <FormGrid>
              <Field label="Částka" error={err.amount} required><MoneyInput value={v.amount as number} onChange={(amount) => set({ amount: amount as number })} invalid={!!err.amount} /></Field>
              <Field label="Datum" error={err.date} required><Input type="date" value={v.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
              <CategorySelect scope="finance" direction={v.direction} value={v.categoryId} onChange={(categoryId) => set({ categoryId })} />
              <Field label="Typ platby">
                <Select value={v.paymentType ?? 'one-time'} onChange={(e) => set({ paymentType: e.target.value as Transaction['paymentType'] })}>
                  <option value="one-time">Jednorázová</option>
                  <option value="recurring">Pravidelná</option>
                </Select>
              </Field>
              <MemberSelect value={v.memberId} onChange={(memberId) => set({ memberId })} />
              <AccountSelect value={v.accountId} onChange={(accountId) => set({ accountId })} />
            </FormGrid>
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
            <CustomFieldInputs entity="transactions" value={v.custom} onChange={(custom) => set({ custom })} />
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Faktura, účtenka, smlouva" />
        </>
      )}
    </EditorSheet>
  );
}

export function RecurringForm({ initial, onClose }: { initial: Partial<RecurringPayment>; onClose: () => void }) {
  return (
    <EditorSheet<RecurringPayment> entity="recurring" open onClose={onClose} allowDelete
      initial={{ direction: 'expense', frequency: 'monthly', startDate: todayStr(), active: 1, attachments: [], ...initial }}
      title={initial.id ? 'Upravit pravidelnou platbu' : 'Nová pravidelná platba'}
      transform={(v) => {
        const amount = Number(v.amount);
        // nextDate se přepočítá, pokud se změnil začátek nebo frekvence
        const changedSchedule = !initial.id || v.startDate !== initial.startDate || v.frequency !== initial.frequency;
        const nextDate = changedSchedule && v.startDate && v.frequency ? nextOnOrAfter(v.startDate, v.frequency, todayStr()) : v.nextDate;
        return { ...v, title: v.title?.trim(), amount, nextDate };
      }}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.title) e.title = 'Zadejte název.';
        if (!positive(v.amount)) e.amount = 'Zadejte kladnou částku.';
        if (!v.startDate) e.startDate = 'Zadejte datum první platby.';
        if (v.endDate && v.startDate && v.endDate < v.startDate) e.endDate = 'Konec musí být po začátku.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <Segmented className="mb-5 w-full" value={v.direction ?? 'expense'} onChange={(direction) => set({ direction, categoryId: null })}
            options={[{ value: 'expense', label: 'Výdaj' }, { value: 'income', label: 'Příjem' }]} />
          <FormSection>
            <Field label="Název" error={err.title} required><Input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="např. Nájem, Elektřina, Netflix" /></Field>
            <FormGrid>
              <Field label="Částka" error={err.amount} required><MoneyInput value={v.amount as number} onChange={(amount) => set({ amount: amount as number })} invalid={!!err.amount} /></Field>
              <Field label="Frekvence">
                <Select value={v.frequency} onChange={(e) => set({ frequency: e.target.value as RecurringPayment['frequency'] })}>
                  {Object.entries(FREQUENCY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <Field label="První platba" error={err.startDate} required hint="Další termíny se počítají od tohoto dne"><Input type="date" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value })} /></Field>
              <Field label="Konec (volitelné)" error={err.endDate}><Input type="date" value={v.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value })} /></Field>
              <CategorySelect scope="finance" direction={v.direction} value={v.categoryId} onChange={(categoryId) => set({ categoryId })} />
              <MemberSelect value={v.memberId} onChange={(memberId) => set({ memberId })} />
              <AccountSelect value={v.accountId} onChange={(accountId) => set({ accountId })} />
            </FormGrid>
            <Toggle checked={!!v.active} onChange={(b) => set({ active: b ? 1 : 0 })} label="Aktivní" description="Neaktivní platby se nezobrazují v přehledu nejbližších plateb" />
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Smlouva, podklady" />
        </>
      )}
    </EditorSheet>
  );
}

export function AccountForm({ initial, onClose }: { initial: Partial<Account>; onClose: () => void }) {
  return (
    <EditorSheet<Account> entity="accounts" open onClose={onClose} allowDelete
      initial={{ type: 'bank', currency: 'CZK', balance: 0, ownerIds: [], attachments: [], balanceDate: todayStr(), ...initial }}
      title={initial.id ? 'Upravit účet' : 'Nový účet / produkt'}
      transform={(v) => ({ ...v, name: v.name?.trim(), balance: Number(v.balance) })}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.name) e.name = 'Zadejte název.';
        if (!Number.isFinite(num(v.balance))) e.balance = 'Zadejte zůstatek (může být 0).';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <FormSection>
            <FormGrid>
              <Field label="Název" error={err.name} required><Input value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="např. Společný účet" /></Field>
              <Field label="Typ">
                <Select value={v.type} onChange={(e) => set({ type: e.target.value as AccountType })}>
                  {Object.entries(ACCOUNT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <Field label="Instituce"><Input value={v.institution ?? ''} onChange={(e) => set({ institution: e.target.value })} placeholder="Banka, pojišťovna…" /></Field>
              <Field label="Číslo účtu / smlouvy"><Input value={v.number ?? ''} onChange={(e) => set({ number: e.target.value })} /></Field>
              <Field label="Zůstatek" error={err.balance}><MoneyInput value={v.balance as number} onChange={(balance) => set({ balance: balance as number })} currency={v.currency} /></Field>
              <Field label="Ke dni"><Input type="date" value={v.balanceDate ?? ''} onChange={(e) => set({ balanceDate: e.target.value })} /></Field>
              <Field label="Měna">
                <Select value={v.currency} onChange={(e) => set({ currency: e.target.value })}>
                  {['CZK', 'EUR', 'USD', 'GBP', 'CHF', 'PLN'].map((c) => <option key={c}>{c}</option>)}
                </Select>
              </Field>
            </FormGrid>
            <MemberPicker label="Vlastníci" value={v.ownerIds ?? []} onChange={(ownerIds) => set({ ownerIds })} />
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Smlouvy a výpisy" />
        </>
      )}
    </EditorSheet>
  );
}

export function LiabilityForm({ initial, onClose }: { initial: Partial<Liability>; onClose: () => void }) {
  return (
    <EditorSheet<Liability> entity="liabilities" open onClose={onClose} allowDelete
      initial={{ type: 'loan', ownerIds: [], attachments: [], ...initial }}
      title={initial.id ? 'Upravit závazek' : 'Nový úvěr / závazek'}
      transform={(v) => ({ ...v, name: v.name?.trim(), principal: Number(v.principal), balance: Number(v.balance), monthlyPayment: optNum(v.monthlyPayment), interestRate: optNum(v.interestRate) })}
      validate={(v) => {
        const e: Record<string, string> = {};
        if (!v.name) e.name = 'Zadejte název.';
        if (!nonNeg(v.principal)) e.principal = 'Zadejte výši úvěru.';
        if (!nonNeg(v.balance)) e.balance = 'Zadejte zbývající částku.';
        if (v.interestRate !== undefined && (Number(v.interestRate) < 0 || Number(v.interestRate) > 100)) e.interestRate = 'Sazba musí být 0–100 %.';
        if (v.endDate && v.startDate && v.endDate < v.startDate) e.endDate = 'Konec musí být po začátku.';
        return e;
      }}>
      {(v, set, err) => (
        <>
          <FormSection>
            <FormGrid>
              <Field label="Název" error={err.name} required><Input value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} placeholder="např. Hypotéka byt" /></Field>
              <Field label="Typ">
                <Select value={v.type} onChange={(e) => set({ type: e.target.value as LiabilityType })}>
                  {Object.entries(LIABILITY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </Select>
              </Field>
              <Field label="Věřitel"><Input value={v.lender ?? ''} onChange={(e) => set({ lender: e.target.value })} /></Field>
              <Field label="Úroková sazba (% p.a.)" error={err.interestRate}><Input inputMode="decimal" type="number" step="0.01" value={v.interestRate ?? ''} onChange={(e) => set({ interestRate: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
              <Field label="Výše úvěru" error={err.principal} required><MoneyInput value={v.principal as number} onChange={(principal) => set({ principal: principal as number })} /></Field>
              <Field label="Zbývá splatit" error={err.balance} required><MoneyInput value={v.balance as number} onChange={(balance) => set({ balance: balance as number })} /></Field>
              <Field label="Měsíční splátka"><MoneyInput value={v.monthlyPayment as number} onChange={(m) => set({ monthlyPayment: m as number })} /></Field>
              <div />
              <Field label="Začátek"><Input type="date" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value })} /></Field>
              <Field label="Konec splácení" error={err.endDate}><Input type="date" value={v.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value })} /></Field>
            </FormGrid>
            <MemberPicker label="Dlužníci" value={v.ownerIds ?? []} onChange={(ownerIds) => set({ ownerIds })} />
            <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
          </FormSection>
          <Attachments ids={v.attachments ?? []} onChange={(attachments) => set({ attachments })} title="Smlouvy" />
        </>
      )}
    </EditorSheet>
  );
}
