import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import { updateWithFiles } from '../../db/repo';
import type { Transaction } from '../../db/types';
import { MONTHS, date, matches, money } from '../../lib/format';
import { useCategoryMap, useLocalState, useMemberMap, useMembers } from '../../lib/hooks';
import { Badge, Button, EmptyState, Group, KV, Row, Sheet } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CustomFieldRows, categoryPath, categoryTree, memberName } from '../../components/pickers';
import { FilterSelect, ListToolbar, RecordMenu } from '../../components/records';
import { TransactionForm } from './forms';

export function TransactionsTab() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useLocalState('tx.q', '');
  const [sort, setSort] = useLocalState('tx.sort', 'date-desc');
  const [dir, setDir] = useLocalState('tx.dir', '');
  const [cat, setCat] = useLocalState('tx.cat', '');
  const [period, setPeriod] = useLocalState('tx.period', '');
  const [archived, setArchived] = useState(false);
  const member = params.get('member') ?? '';
  const openId = params.get('id');
  const [editing, setEditing] = useState<Partial<Transaction> | null>(null);
  // ?new=1 (rychlé přidání z Přehledu)
  useEffect(() => { if (params.get('new')) { setEditing({}); params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = useCategoryMap('finance');
  const members = useMembers();
  const memberMap = useMemberMap();
  const all = useLiveQuery(() => db.transactions.toArray(), []);

  const periods = useMemo(() => {
    const s = new Set<string>();
    (all ?? []).forEach((t) => { s.add(t.date.slice(0, 4)); s.add(t.date.slice(0, 7)); });
    return [...s].sort().reverse();
  }, [all]);

  const list = useMemo(() => {
    const l = (all ?? []).filter((t) =>
      (archived ? t.archived : !t.archived) &&
      (!dir || t.direction === dir) &&
      (!cat || t.categoryId === cat || cats.get(t.categoryId ?? '')?.parentId === cat) &&
      (!member || t.memberId === member) &&
      (!period || t.date.startsWith(period)) &&
      matches(q, t.title, t.note, cats.get(t.categoryId ?? '')?.name, String(t.amount)),
    );
    const [key, order] = sort.split('-');
    l.sort((a, b) => {
      const r = key === 'amount' ? a.amount - b.amount : key === 'title' ? a.title.localeCompare(b.title, 'cs') : a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
      return order === 'desc' ? -r : r;
    });
    return l;
  }, [all, archived, dir, cat, member, period, q, sort, cats]);

  const groups = useMemo(() => {
    if (!sort.startsWith('date')) return [{ key: 'all', items: list }];
    const m = new Map<string, Transaction[]>();
    list.forEach((t) => { const k = t.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), t]); });
    return [...m.entries()].map(([key, items]) => ({ key, items }));
  }, [list, sort]);

  const totalIn = list.filter((t) => t.direction === 'income').reduce((s, t) => s + t.amount, 0);
  const totalOut = list.filter((t) => t.direction === 'expense').reduce((s, t) => s + t.amount, 0);
  const detail = openId ? all?.find((t) => t.id === openId) : undefined;
  const closeDetail = () => { params.delete('id'); setParams(params, { replace: true }); };
  const setMember = (v: string) => { if (v) params.set('member', v); else params.delete('member'); setParams(params, { replace: true }); };

  return (
    <>
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived} placeholder="Hledat platby"
        sortOptions={[
          { value: 'date-desc', label: 'Nejnovější' }, { value: 'date-asc', label: 'Nejstarší' },
          { value: 'amount-desc', label: 'Nejvyšší částka' }, { value: 'amount-asc', label: 'Nejnižší částka' }, { value: 'title-asc', label: 'Název A–Z' },
        ]}>
        <FilterSelect label="Typ" value={dir} onChange={setDir}>
          <option value="">Příjmy i výdaje</option><option value="income">Příjmy</option><option value="expense">Výdaje</option>
        </FilterSelect>
        <FilterSelect label="Období" value={period} onChange={setPeriod}>
          <option value="">Celé období</option>
          {periods.map((p) => <option key={p} value={p}>{p.length === 4 ? `Rok ${p}` : `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`}</option>)}
        </FilterSelect>
        <FilterSelect label="Kategorie" value={cat} onChange={setCat}>
          <option value="">Všechny kategorie</option>
          {categoryTree([...cats.values()].filter((c) => !c.archived)).map(({ cat: c, depth }) => <option key={c.id} value={c.id}>{'  '.repeat(depth) + c.name}</option>)}
        </FilterSelect>
        {members.length > 0 && (
          <FilterSelect label="Člen rodiny" value={member} onChange={setMember}>
            <option value="">Všichni členové</option>
            {members.map((m) => <option key={m.id} value={m.id}>{memberName(m)}</option>)}
          </FilterSelect>
        )}
      </ListToolbar>

      {list.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 px-1 text-[14px] text-secondary">
          <span>{list.length} záznamů</span>
          <span>Příjmy <b className="tabular font-semibold text-success">{money(totalIn)}</b></span>
          <span>Výdaje <b className="tabular font-semibold text-label">{money(totalOut)}</b></span>
          <span>Bilance <b className="tabular font-semibold text-label">{money(totalIn - totalOut, 'CZK', { sign: true })}</b></span>
        </div>
      )}

      {all && list.length === 0 ? (
        <EmptyState icon={<Wallet size={26} />} title="Žádné záznamy" text={q || dir || cat || period || member ? 'Zkuste upravit filtry.' : 'Přidejte první příjem nebo výdaj.'}
          action={<Button variant="primary" onClick={() => setEditing({})}>Přidat záznam</Button>} />
      ) : groups.map((g) => {
        const sumIn = g.items.filter((t) => t.direction === 'income').reduce((s, t) => s + t.amount, 0);
        const sumOut = g.items.filter((t) => t.direction === 'expense').reduce((s, t) => s + t.amount, 0);
        return (
          <Group key={g.key} title={g.key === 'all' ? undefined : `${MONTHS[Number(g.key.slice(5)) - 1]} ${g.key.slice(0, 4)}`}
            action={g.key !== 'all' && <span className="tabular text-[13px] text-secondary">+{money(sumIn)} · −{money(sumOut)}</span>}>
            {g.items.map((t) => {
              const c = cats.get(t.categoryId ?? '');
              return (
                <Row key={t.id} onClick={() => { params.set('id', t.id); setParams(params); }} chevron={false}
                  icon={<span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: (c?.color ?? '#8e8e93') + '22', color: c?.color ?? '#8e8e93' }}>
                    {t.direction === 'income' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>}
                  title={t.title}
                  subtitle={[date(t.date), c?.name, memberName(memberMap.get(t.memberId ?? '')), t.attachments.length ? `📎 ${t.attachments.length}` : null].filter(Boolean).join(' · ')}
                  value={<span className={t.direction === 'income' ? 'font-medium text-success' : 'font-medium text-label'}>{t.direction === 'income' ? '+' : '−'}{money(t.amount)}</span>}
                />
              );
            })}
          </Group>
        );
      })}

      {detail && (
        <Sheet open onClose={closeDetail} title={detail.direction === 'income' ? 'Příjem' : 'Výdaj'}
          trailing={<div className="flex items-center"><Button variant="plain" onClick={() => setEditing(detail)}>Upravit</Button>
            <RecordMenu entity="transactions" record={detail} onEdit={() => setEditing(detail)} afterDelete={closeDetail}
              afterDuplicate={(id) => { params.set('id', id); setParams(params, { replace: true }); }} /></div>}>
          <div className="mb-5 text-center">
            <p className={`tabular text-[34px] font-bold tracking-tight ${detail.direction === 'income' ? 'text-success' : ''}`}>{detail.direction === 'income' ? '+' : '−'}{money(detail.amount)}</p>
            <p className="text-[17px] font-medium">{detail.title}</p>
            {detail.archived ? <Badge className="mt-1">Archivováno</Badge> : null}
          </div>
          <Group>
            <KV label="Datum">{date(detail.date)}</KV>
            <KV label="Kategorie">{categoryPath(detail.categoryId, cats) || '—'}</KV>
            <KV label="Typ platby">{detail.paymentType === 'recurring' ? 'Pravidelná' : 'Jednorázová'}</KV>
            <KV label="Člen rodiny">{memberName(memberMap.get(detail.memberId ?? '')) || 'Celá rodina'}</KV>
            <CustomFieldRows entity="transactions" value={detail.custom} />
            {detail.note && <KV label="Poznámka"><span className="whitespace-pre-line">{detail.note}</span></KV>}
          </Group>
          <Attachments ids={detail.attachments} onChange={(ids) => updateWithFiles<Transaction>('transactions', detail.id, { attachments: ids })} title="Faktura, účtenka, smlouva" />
        </Sheet>
      )}
      {editing && <TransactionForm initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
