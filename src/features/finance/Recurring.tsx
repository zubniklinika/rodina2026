import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, Check, Repeat } from 'lucide-react';
import { useMemo, useState } from 'react';
import { db } from '../../db/db';
import { createRecord, updateRecord } from '../../db/repo';
import type { RecurringPayment, Transaction } from '../../db/types';
import { advanceDate, monthlyEquivalent } from '../../lib/finance';
import { FREQUENCY_LABEL, date, daysUntil, matches, money, parseDate, relativeDays } from '../../lib/format';
import { useCategoryMap, useLocalState, useMemberMap } from '../../lib/hooks';
import { Badge, Button, Card, EmptyState, Group, IconButton, Row, Stat, useToast } from '../../ui';
import { memberName } from '../../components/pickers';
import { FilterSelect, ListToolbar, RecordMenu } from '../../components/records';
import { RecurringForm } from './forms';

/** Zaúčtuje platbu jako finanční záznam a posune termín na další období. */
export async function markRecurringPaid(r: RecurringPayment) {
  await createRecord<Transaction>('transactions', {
    title: r.title, amount: r.amount, date: r.nextDate, direction: r.direction, categoryId: r.categoryId, memberId: r.memberId,
    accountId: r.accountId, recurringId: r.id, paymentType: 'recurring', note: r.note, attachments: [],
  });
  const next = advanceDate(r.nextDate, r.frequency, parseDate(r.startDate)?.getDate());
  const ended = !!r.endDate && next > r.endDate;
  await updateRecord<RecurringPayment>('recurring', r.id, { nextDate: next, active: ended ? 0 : r.active });
}

export function RecurringTab() {
  const [q, setQ] = useLocalState('rec.q', '');
  const [sort, setSort] = useLocalState('rec.sort', 'next');
  const [dir, setDir] = useLocalState('rec.dir', '');
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<RecurringPayment> | null>(null);
  const cats = useCategoryMap('finance');
  const members = useMemberMap();
  const toast = useToast();
  const all = useLiveQuery(() => db.recurring.toArray(), []);

  const list = useMemo(() => (all ?? [])
    .filter((r) => (archived ? r.archived : !r.archived) && (!dir || r.direction === dir) && matches(q, r.title, r.note, cats.get(r.categoryId ?? '')?.name))
    .sort((a, b) => sort === 'amount' ? monthlyEquivalent(b) - monthlyEquivalent(a) : sort === 'title' ? a.title.localeCompare(b.title, 'cs') : (b.active - a.active) || a.nextDate.localeCompare(b.nextDate)),
  [all, archived, dir, q, sort, cats]);

  const active = (all ?? []).filter((r) => !r.archived && r.active);
  const outM = active.filter((r) => r.direction === 'expense').reduce((s, r) => s + monthlyEquivalent(r), 0);
  const inM = active.filter((r) => r.direction === 'income').reduce((s, r) => s + monthlyEquivalent(r), 0);

  const pay = async (r: RecurringPayment) => {
    await markRecurringPaid(r);
    toast.show(`Zaúčtováno: ${r.title}`);
  };

  return (
    <>
      <Card className="mb-5 grid grid-cols-2 gap-5 sm:grid-cols-3">
        <Stat label="Výdaje měsíčně" value={money(outM)} hint={`${money(outM * 12)} ročně`} />
        <Stat label="Příjmy měsíčně" value={money(inM)} hint={`${money(inM * 12)} ročně`} />
        <Stat label="Aktivních plateb" value={active.length} />
      </Card>
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived}
        sortOptions={[{ value: 'next', label: 'Nejbližší termín' }, { value: 'amount', label: 'Nejvyšší částka' }, { value: 'title', label: 'Název' }]}>
        <FilterSelect label="Typ" value={dir} onChange={setDir}>
          <option value="">Příjmy i výdaje</option><option value="income">Příjmy</option><option value="expense">Výdaje</option>
        </FilterSelect>
      </ListToolbar>
      {all && list.length === 0 ? (
        <EmptyState icon={<Repeat size={26} />} title="Žádné pravidelné platby" text="Nájem, energie, pojištění, předplatné, výplata…"
          action={<Button variant="primary" onClick={() => setEditing({})}>Přidat pravidelnou platbu</Button>} />
      ) : (
        <Group>
          {list.map((r) => {
            const d = daysUntil(r.nextDate) ?? 0;
            const c = cats.get(r.categoryId ?? '');
            return (
              <Row key={r.id} onClick={() => setEditing(r)} chevron={false} muted={!r.active}
                icon={<span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: (c?.color ?? '#8e8e93') + '22', color: c?.color ?? '#8e8e93' }}><CalendarClock size={18} /></span>}
                title={<span className="flex items-center gap-2">{r.title}{!r.active && <Badge>neaktivní</Badge>}{r.active && d < 0 ? <Badge color="#ff3b30">po splatnosti</Badge> : null}</span>}
                subtitle={[FREQUENCY_LABEL[r.frequency], r.active ? `další ${date(r.nextDate)} (${relativeDays(r.nextDate)})` : null, memberName(members.get(r.memberId ?? ''))].filter(Boolean).join(' · ')}
                value={<span className={r.direction === 'income' ? 'font-medium text-success' : 'font-medium text-label'}>{r.direction === 'income' ? '+' : '−'}{money(r.amount)}</span>}
                trailing={
                  <span className="flex items-center" onClick={(e) => e.stopPropagation()}>
                    {r.active ? <IconButton label="Označit jako zaplacené" onClick={() => pay(r)}><Check size={18} /></IconButton> : null}
                    <RecordMenu entity="recurring" record={r} onEdit={() => setEditing(r)} />
                  </span>
                }
              />
            );
          })}
        </Group>
      )}
      <p className="px-1 text-[13px] text-secondary">Tlačítkem ✓ zaúčtujete platbu do pohybů a termín se posune na další období.</p>
      {editing && <RecurringForm initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
