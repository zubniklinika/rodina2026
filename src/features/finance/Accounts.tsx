import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, Landmark } from 'lucide-react';
import { useMemo, useState } from 'react';
import { db } from '../../db/db';
import type { Account, Liability } from '../../db/types';
import { date, matches, money } from '../../lib/format';
import { useLocalState, useMemberMap } from '../../lib/hooks';
import { Button, Card, EmptyState, Group, ProgressBar, Row, Stat } from '../../ui';
import { MemberStack } from '../../components/pickers';
import { ListToolbar, RecordMenu } from '../../components/records';
import { ACCOUNT_TYPES, AccountForm, LIABILITY_TYPES, LiabilityForm } from './forms';

export function AccountsTab() {
  const [q, setQ] = useLocalState('acc.q', '');
  const [sort, setSort] = useLocalState('acc.sort', 'type');
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const members = useMemberMap();
  const all = useLiveQuery(() => db.accounts.toArray(), []);
  const list = useMemo(() => (all ?? [])
    .filter((a) => (archived ? a.archived : !a.archived) && matches(q, a.name, a.institution, a.number, ACCOUNT_TYPES[a.type]))
    .sort((a, b) => sort === 'balance' ? b.balance - a.balance : sort === 'name' ? a.name.localeCompare(b.name, 'cs') : a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'cs')), [all, archived, q, sort]);

  const byCurrency = new Map<string, number>();
  (all ?? []).filter((a) => !a.archived).forEach((a) => byCurrency.set(a.currency, (byCurrency.get(a.currency) ?? 0) + a.balance));

  return (
    <>
      <Card className="mb-5 grid grid-cols-2 gap-5 sm:grid-cols-4">
        {[...byCurrency.entries()].map(([cur, v]) => <Stat key={cur} label={`Celkem ${cur}`} value={money(v, cur)} />)}
        {byCurrency.size === 0 && <Stat label="Celkem" value={money(0)} />}
        <Stat label="Počet účtů" value={(all ?? []).filter((a) => !a.archived).length} />
      </Card>
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived}
        sortOptions={[{ value: 'type', label: 'Typ' }, { value: 'balance', label: 'Zůstatek' }, { value: 'name', label: 'Název' }]} />
      {all && list.length === 0 ? (
        <EmptyState icon={<Landmark size={26} />} title="Žádné účty" text="Běžné a spořicí účty, investice, penzijní a stavební spoření…"
          action={<Button variant="primary" onClick={() => setEditing({})}>Přidat účet</Button>} />
      ) : (
        <Group>
          {list.map((a) => (
            <Row key={a.id} onClick={() => setEditing(a)} chevron={false}
              icon={<span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent"><Landmark size={18} /></span>}
              title={a.name}
              subtitle={[ACCOUNT_TYPES[a.type], a.institution, a.number, a.balanceDate ? `k ${date(a.balanceDate)}` : null].filter(Boolean).join(' · ')}
              value={<span className="font-medium text-label">{money(a.balance, a.currency)}</span>}
              trailing={<span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <span className="hidden sm:inline-flex"><MemberStack members={a.ownerIds.map((id) => members.get(id))} size={22} /></span>
                <RecordMenu entity="accounts" record={a} onEdit={() => setEditing(a)} />
              </span>}
            />
          ))}
        </Group>
      )}
      {editing && <AccountForm initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function LiabilitiesTab() {
  const [q, setQ] = useLocalState('lia.q', '');
  const [sort, setSort] = useLocalState('lia.sort', 'balance');
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<Liability> | null>(null);
  const all = useLiveQuery(() => db.liabilities.toArray(), []);
  const list = useMemo(() => (all ?? [])
    .filter((l) => (archived ? l.archived : !l.archived) && matches(q, l.name, l.lender, LIABILITY_TYPES[l.type]))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'cs') : sort === 'end' ? (a.endDate ?? '9').localeCompare(b.endDate ?? '9') : b.balance - a.balance), [all, archived, q, sort]);
  const active = (all ?? []).filter((l) => !l.archived);
  const total = active.reduce((s, l) => s + l.balance, 0);
  const monthly = active.reduce((s, l) => s + (l.monthlyPayment ?? 0), 0);

  return (
    <>
      <Card className="mb-5 grid grid-cols-2 gap-5 sm:grid-cols-3">
        <Stat label="Zbývá splatit" value={money(total)} />
        <Stat label="Měsíční splátky" value={money(monthly)} />
        <Stat label="Počet závazků" value={active.length} />
      </Card>
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived}
        sortOptions={[{ value: 'balance', label: 'Zbývající částka' }, { value: 'end', label: 'Konec splácení' }, { value: 'name', label: 'Název' }]} />
      {all && list.length === 0 ? (
        <EmptyState icon={<Building2 size={26} />} title="Žádné úvěry ani závazky" text="Hypotéky, úvěry, leasingy, kreditní karty."
          action={<Button variant="primary" onClick={() => setEditing({})}>Přidat závazek</Button>} />
      ) : (
        <Group>
          {list.map((l) => {
            const paid = l.principal > 0 ? 1 - l.balance / l.principal : 0;
            return (
              <Row key={l.id} onClick={() => setEditing(l)} chevron={false}
                icon={<span className="flex h-9 w-9 items-center justify-center rounded-full bg-fill text-secondary"><Building2 size={18} /></span>}
                title={l.name}
                subtitle={<span className="block">
                  <span className="block truncate">{[LIABILITY_TYPES[l.type], l.lender, l.interestRate !== undefined ? `${l.interestRate} %` : null, l.monthlyPayment ? `${money(l.monthlyPayment)}/měs.` : null, l.endDate ? `do ${date(l.endDate)}` : null].filter(Boolean).join(' · ')}</span>
                  <span className="mt-1.5 flex items-center gap-2"><ProgressBar value={paid} /><span className="shrink-0 text-[12px]">splaceno {Math.round(paid * 100)} %</span></span>
                </span>}
                value={<span className="font-medium text-label">{money(l.balance)}</span>}
                trailing={<span onClick={(e) => e.stopPropagation()}><RecordMenu entity="liabilities" record={l} onEdit={() => setEditing(l)} /></span>}
              />
            );
          })}
        </Group>
      )}
      {editing && <LiabilityForm initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
