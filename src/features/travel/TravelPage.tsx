import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, MapPin, Plane, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import type { Trip } from '../../db/types';
import { date, daysUntil, matches, money } from '../../lib/format';
import { useLocalState, useMemberMap } from '../../lib/hooks';
import { Badge, Banner, Button, Card, EmptyState, PageHeader, SectionTitle } from '../../ui';
import { MemberStack } from '../../components/pickers';
import { FilterSelect, ListToolbar } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { TripForm } from './TripForm';
import { WeatherStrip } from './WeatherCard';
import { flag, HOME_KEY } from './geo';
import { KIND_LABEL } from './prep';
import { tripCost, tripDays, tripPhase, type TripPhase } from './shared';

export function TripCard({ t, onClick, weather }: { t: Trip; onClick: () => void; weather?: boolean }) {
  const members = useMemberMap();
  const phase = tripPhase(t);
  const until = daysUntil(t.startDate) ?? 0;
  const cost = tripCost(t);
  return (
    <Card className="cursor-pointer transition hover:shadow-md active:scale-[.99]" onClick={onClick} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onClick()}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold">{t.title}</p>
          <p className="flex items-center gap-1 truncate text-[14px] text-secondary"><MapPin size={13} />{t.place ? `${flag(t.place.countryCode)} ` : ''}{t.destination}{t.kind && t.kind !== 'other' ? ` · ${KIND_LABEL[t.kind]}` : ''}</p>
        </div>
        {phase === 'current' && <Badge color="#34c759">Probíhá</Badge>}
        {phase === 'upcoming' && <Badge color="#007aff">za {until} d</Badge>}
      </div>
      <p className="flex items-center gap-1.5 text-[14px]"><Calendar size={14} className="text-secondary" />{date(t.startDate)} – {date(t.endDate)} <span className="text-secondary">· {tripDays(t)} d</span></p>
      {(t.memberIds.length > 0 || cost > 0 || !!t.budget) && <div className="mt-3 flex items-center justify-between">
        <MemberStack members={t.memberIds.map((id) => members.get(id))} size={24} />
        <span className="tabular text-[14px] text-secondary">{cost > 0 ? money(cost) : ''}{t.budget ? ` / ${money(t.budget)}` : ''}</span>
      </div>}
      {weather && t.place && <div className="mt-3 border-t border-separator pt-3"><WeatherStrip trip={t} /></div>}
    </Card>
  );
}

const PHASE_TITLE: Record<TripPhase, string> = { current: 'Probíhající', upcoming: 'Nadcházející', past: 'Minulé' };

export default function TravelPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [q, setQ] = useLocalState('trips.q', '');
  const [phase, setPhase] = useLocalState('trips.phase', '');
  const [sort, setSort] = useLocalState('trips.sort', 'date');
  const [archived, setArchived] = useState(false);
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(() => params.get('new') === '1');
  useEffect(() => { if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useLiveQuery(() => db.trips.toArray(), []);
  const homeLoaded = useLiveQuery(() => db.settings.get(HOME_KEY).then((r) => r ?? null), []);

  const list = useMemo(() => (all ?? [])
    .filter((t) => (archived ? t.archived : !t.archived) && (!phase || tripPhase(t) === phase) && matches(q, t.title, t.destination, t.note, t.transport, t.accommodation))
    .sort((a, b) => sort === 'name' ? a.title.localeCompare(b.title, 'cs') : sort === 'cost' ? tripCost(b) - tripCost(a) : a.startDate.localeCompare(b.startDate)), [all, archived, phase, q, sort]);

  const groups: { phase: TripPhase; items: Trip[] }[] = (['current', 'upcoming', 'past'] as TripPhase[]).map((p) => ({
    phase: p, items: list.filter((t) => tripPhase(t) === p).sort((a, b) => sort === 'date' && p === 'past' ? b.startDate.localeCompare(a.startDate) : 0),
  })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title={label(navItem('travel'))} actions={<Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Nová cesta</Button>} />
      {homeLoaded === null && (
        <Banner tone="info" action={<Button size="sm" onClick={() => nav('/nastaveni/domov')}>Nastavit</Button>}>Zadejte adresu domova – cesty autem pak budou počítat trasu a poplatky od vás z domu.</Banner>
      )}
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived} placeholder="Hledat cesty"
        sortOptions={[{ value: 'date', label: 'Datum' }, { value: 'name', label: 'Název' }, { value: 'cost', label: 'Náklady' }]}>
        <FilterSelect label="Období" value={phase} onChange={setPhase}>
          <option value="">Všechny cesty</option><option value="current">Probíhající</option><option value="upcoming">Nadcházející</option><option value="past">Minulé</option>
        </FilterSelect>
      </ListToolbar>
      {all && list.length === 0 ? (
        <EmptyState icon={<Plane size={26} />} title="Žádné cesty" text="Naplánujte cestu a mějte letenky, rezervace, itinerář i náklady na jednom místě."
          action={<Button variant="primary" onClick={() => setAdding(true)}>Přidat cestu</Button>} />
      ) : groups.map((g) => (
        <section key={g.phase} className="mb-6">
          <SectionTitle>{PHASE_TITLE[g.phase]}</SectionTitle>
          {g.phase === 'past' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.items.map((t) => <TripCard key={t.id} t={t} onClick={() => nav(`/cestovani/${t.id}`)} />)}
            </div>
          ) : (
            <div className="space-y-3">
              {g.items.map((t) => <TripCard key={t.id} t={t} weather onClick={() => nav(`/cestovani/${t.id}`)} />)}
            </div>
          )}
        </section>
      ))}
      {adding && <TripForm initial={{}} onClose={() => setAdding(false)} onSaved={(id) => nav(`/cestovani/${id}`)} />}
    </>
  );
}
