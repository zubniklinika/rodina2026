import { useLiveQuery } from 'dexie-react-hooks';
import { Car, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import type { AssetType } from '../../db/types';
import { matches, money } from '../../lib/format';
import { useCategoryMap, useLocalState, useMemberMap } from '../../lib/hooks';
import { Button, Card, EmptyState, Group, PageHeader, Row, SectionTitle, Stat } from '../../ui';
import { StructureChart } from '../../components/charts';
import { MemberStack } from '../../components/pickers';
import { FilterSelect, ListToolbar } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { AssetForm } from './AssetForm';
import { ASSET_TYPES } from './shared';

export default function AssetsPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [q, setQ] = useLocalState('assets.q', '');
  const [sort, setSort] = useLocalState('assets.sort', 'value');
  const [type, setType] = useLocalState('assets.type', '');
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const members = useMemberMap();
  const cats = useCategoryMap('asset');
  const all = useLiveQuery(() => db.assets.toArray(), []);
  const active = (all ?? []).filter((a) => !a.archived);
  const total = active.reduce((s, a) => s + a.currentValue, 0);
  const purchase = active.reduce((s, a) => s + (a.purchasePrice ?? 0), 0);

  const list = useMemo(() => (all ?? [])
    .filter((a) => (archived ? a.archived : !a.archived) && (!type || a.type === type) && matches(q, a.name, a.note, ASSET_TYPES[a.type].label, cats.get(a.categoryId ?? '')?.name))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'cs') : sort === 'date' ? (b.acquiredDate ?? '').localeCompare(a.acquiredDate ?? '') : b.currentValue - a.currentValue), [all, archived, type, q, sort, cats]);

  const groups = (Object.keys(ASSET_TYPES) as AssetType[]).map((t) => ({ type: t, items: list.filter((a) => a.type === t) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title={label(navItem('assets'))} subtitle="Významný rodinný majetek"
        actions={<Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Přidat</Button>} />

      {active.length > 0 && (
        <div className="mb-6 grid gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <div className="grid grid-cols-2 gap-5">
              <div className="col-span-2"><Stat label="Celková hodnota majetku" value={money(total)} /></div>
              <Stat label="Pořizovací ceny" value={money(purchase)} />
              <Stat label="Změna hodnoty" value={money(total - purchase, 'CZK', { sign: true })} tone={total - purchase >= 0 ? 'positive' : 'negative'} />
              <Stat label="Položek" value={active.length} />
            </div>
          </Card>
          <Card className="lg:col-span-3">
            <SectionTitle className="!px-0">Struktura majetku</SectionTitle>
            <StructureChart data={(Object.keys(ASSET_TYPES) as AssetType[]).map((t) => ({ key: t, name: ASSET_TYPES[t].label, color: ASSET_TYPES[t].color, value: active.filter((a) => a.type === t).reduce((s, a) => s + a.currentValue, 0) }))} />
          </Card>
        </div>
      )}

      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived}
        sortOptions={[{ value: 'value', label: 'Hodnota' }, { value: 'name', label: 'Název' }, { value: 'date', label: 'Datum pořízení' }]}>
        <FilterSelect label="Typ" value={type} onChange={setType}>
          <option value="">Všechny typy</option>
          {Object.entries(ASSET_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </FilterSelect>
      </ListToolbar>

      {all && list.length === 0 ? (
        <EmptyState icon={<Car size={26} />} title={archived ? 'Archiv je prázdný' : 'Žádný majetek'} text={archived ? undefined : 'Nemovitosti, automobily, investice a další významný majetek. Vybavení domácnosti patří do aplikace DOMÁCNOST.'}
          action={!archived && <Button variant="primary" onClick={() => setAdding(true)}>Přidat majetek</Button>} />
      ) : groups.map((g) => {
        const T = ASSET_TYPES[g.type];
        return (
          <Group key={g.type} title={T.label} action={<span className="tabular text-[13px] text-secondary">{money(g.items.reduce((s, a) => s + a.currentValue, 0))}</span>}>
            {g.items.map((a) => {
              const diff = a.purchasePrice ? a.currentValue - a.purchasePrice : null;
              return (
                <Row key={a.id} to={`/majetek/${a.id}`}
                  icon={<span className="flex h-10 w-10 items-center justify-center rounded-[10px]" style={{ backgroundColor: T.color + '1f', color: T.color }}><T.icon size={20} /></span>}
                  title={a.name}
                  subtitle={[cats.get(a.categoryId ?? '')?.name, diff !== null ? `${diff >= 0 ? '+' : ''}${money(diff)} od pořízení` : null].filter(Boolean).join(' · ')}
                  value={<span className="font-medium text-label">{money(a.currentValue)}</span>}
                  trailing={<span className="hidden sm:inline-flex"><MemberStack members={a.ownerIds.map((id) => members.get(id))} size={22} /></span>}
                />
              );
            })}
          </Group>
        );
      })}
      <p className="mt-2 px-1 text-[13px] text-tertiary">Detailní inventář vybavení domu patří do samostatné aplikace DOMÁCNOST.</p>
      {adding && <AssetForm initial={{}} onClose={() => setAdding(false)} onSaved={(id) => nav(`/majetek/${id}`)} />}
    </>
  );
}
