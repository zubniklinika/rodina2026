import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Check, ChevronLeft, Clock, ExternalLink, Globe, Loader2, Mail, MapPin, Phone, Plus, RefreshCw, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { deleteFilesIfUnreferenced, updateRecord, updateWithFiles } from '../../db/repo';
import type { Booking, BookingType, ItineraryItem, Member, Trip, TripContact, TripExpense, TripTask, TripToll } from '../../db/types';
import { date, dateLong, daysUntil, money } from '../../lib/format';
import { uid } from '../../lib/id';
import { useMemberMap } from '../../lib/hooks';
import { Badge, Banner, Button, Card, EmptyState, Field, FormGrid, Group, Input, KV, MoneyInput, PageHeader, ProgressBar, Row, Segmented, Select, Sheet, Stat, TextArea, useConfirm, usePrompt } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CustomFieldRows, MemberAvatar, MemberSelect, memberName } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { TripForm } from './TripForm';
import { BOOKING_TYPES, tripCost, tripDays, tripPhase } from './shared';
import { countryName, flag } from './geo';
import { MapPreview } from './MapPreview';
import { KIND_COLOR, KIND_LABEL, TRANSPORT_LABEL } from './prep';
import { syncTrip, useTripSyncing } from './sync';
import { PRICES_YEAR, tollsTotal } from './tolls';
import { FUELS, fuelEstimate } from './fuel';
import { TravelDocs } from './TravelDocs';
import { WeatherCard } from './WeatherCard';

type ArrayKey = 'bookings' | 'itinerary' | 'expenses' | 'contacts';

/** Malý formulář pro položku uvnitř cesty (rezervace, bod itineráře, náklad, kontakt). */
function SubSheet<T extends { id: string }>({ title, initial, onSave, onDelete, onClose, validate, children }: {
  title: string; initial: T; onSave: (v: T) => Promise<void>; onDelete?: () => Promise<void>; onClose: () => void;
  validate: (v: T) => Record<string, string>; children: (v: T, set: (p: Partial<T>) => void, err: Record<string, string>) => ReactNode;
}) {
  const [v, setV] = useState<T>(initial);
  const [err, setErr] = useState<Record<string, string>>({});
  const confirm = useConfirm();
  const save = async () => {
    const e = validate(v);
    setErr(e);
    if (Object.keys(e).length) return;
    await onSave(v);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={title} size="md" leading={<Button variant="plain" onClick={onClose}>Zrušit</Button>}
      trailing={<Button variant="plain" className="font-semibold" onClick={save}>Uložit</Button>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        {children(v, (p) => setV((x) => ({ ...x, ...p })), err)}
        <button type="submit" className="hidden" />
        {onDelete && <Button variant="danger" block onClick={async () => { if (await confirm({ title: 'Smazat položku?', confirmLabel: 'Smazat', destructive: true })) { await onDelete(); onClose(); } }}>Smazat</Button>}
      </form>
    </Sheet>
  );
}

export default function TripDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = useBack('/cestovani');
  const t = useLiveQuery(() => db.trips.get(id), [id]);
  const members = useMemberMap();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'plan' | 'prep' | 'bookings' | 'costs' | 'files'>('plan');
  const syncing = useTripSyncing(id);
  const prompt = usePrompt();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [item, setItem] = useState<ItineraryItem | null>(null);
  const [expense, setExpense] = useState<TripExpense | null>(null);
  const [contact, setContact] = useState<TripContact | null>(null);

  if (t === undefined) return null;
  if (!t) return <EmptyState title="Cesta nebyla nalezena" action={<Button onClick={() => nav('/cestovani')}>Zpět</Button>} />;

  const upsert = async <K extends ArrayKey>(key: K, value: Trip[K][number]) => {
    const arr = [...(t[key] as { id: string }[])];
    const i = arr.findIndex((x) => x.id === value.id);
    if (i >= 0) arr[i] = value; else arr.push(value);
    if (key === 'bookings') await updateWithFiles<Trip>('trips', t.id, { [key]: arr } as Partial<Trip>);
    else await updateRecord<Trip>('trips', t.id, { [key]: arr } as Partial<Trip>);
  };
  const remove = async (key: ArrayKey, itemId: string) => {
    const arr = (t[key] as { id: string; attachments?: string[] }[]);
    const removed = arr.find((x) => x.id === itemId);
    await updateRecord<Trip>('trips', t.id, { [key]: arr.filter((x) => x.id !== itemId) } as Partial<Trip>);
    if (removed?.attachments?.length) await deleteFilesIfUnreferenced(removed.attachments);
  };

  const tripMembers = t.memberIds.map((m) => members.get(m)).filter(Boolean) as Member[];
  const checklist = t.checklist ?? [];
  const done = checklist.filter((c) => c.done).length;
  const isCar = t.transportMode === 'car';
  const tolls = isCar ? t.tolls ?? [] : [];
  const fuel = fuelEstimate(t);
  const num = (n: number, d = 1) => n.toLocaleString('cs-CZ', { maximumFractionDigits: d });
  const setTask = (taskId: string, p: Partial<TripTask>) => updateRecord<Trip>('trips', t.id, { checklist: checklist.map((c) => (c.id === taskId ? { ...c, ...p } : c)) });
  const addTask = async (group: TripTask['group']) => {
    const text = await prompt({ title: group === 'arrange' ? 'Co zařídit' : 'Co sbalit', placeholder: 'např. Vyzvednout klíče', confirmLabel: 'Přidat' });
    if (text?.trim()) await updateRecord<Trip>('trips', t.id, { checklist: [...checklist, { id: uid(), text: text.trim(), group, done: false }] });
  };
  const setToll = async (tollId: string, p: Partial<TripToll>) => {
    await updateRecord<Trip>('trips', t.id, { tolls: tolls.map((x) => (x.id === tollId ? { ...x, ...p } : x)) });
    void syncTrip(t.id);
  };
  const addToll = async () => {
    const title = await prompt({ title: 'Poplatek', placeholder: 'např. Trajekt, tunel, parkování', confirmLabel: 'Další' });
    if (!title?.trim()) return;
    const amount = Number((await prompt({ title: 'Částka v Kč', placeholder: '0', confirmLabel: 'Přidat' }))?.replace(/\s/g, '').replace(',', '.'));
    if (!(amount > 0)) return;
    await updateRecord<Trip>('trips', t.id, { tolls: [...tolls, { id: uid(), key: 'manual:' + uid(), kind: 'manual', title: title.trim(), amount: Math.round(amount), included: true }] });
  };

  const phase = tripPhase(t);
  const cost = tripCost(t);
  const costParts = ([
    ['rezervace', t.bookings.reduce((a, b) => a + (b.cost ?? 0), 0)],
    ['palivo', fuel?.cost ?? 0],
    ['poplatky', isCar ? tollsTotal(tolls) : 0],
    ['další', t.expenses.reduce((a, e) => a + e.amount, 0)],
  ] as [string, number][]).filter(([, v]) => v > 0);
  const transportBookings = t.bookings.filter((b) => TRANSPORT_BOOKINGS.includes(b.type));
  const otherBookings = t.bookings.filter((b) => !TRANSPORT_BOOKINGS.includes(b.type));
  const sumCost = (list: Booking[]) => list.reduce((a, b) => a + (b.cost ?? 0), 0);
  const transportBookingsTotal = sumCost(transportBookings);
  const otherBookingsTotal = sumCost(otherBookings);
  const expensesTotal = t.expenses.reduce((a, e) => a + e.amount, 0);
  const travelTotal = transportBookingsTotal + (fuel?.cost ?? 0) + (isCar ? tollsTotal(tolls) : 0);
  const otherTotal = otherBookingsTotal + expensesTotal;
  const until = daysUntil(t.startDate) ?? 0;
  const byDay = new Map<string, ItineraryItem[]>();
  [...t.itinerary].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))).forEach((i) => byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]));
  const bookingGroups = (Object.keys(BOOKING_TYPES) as BookingType[]).map((k) => ({ k, items: t.bookings.filter((b) => b.type === k).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title={t.title}
        subtitle={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1"><MapPin size={14} />{t.place ? flag(t.place.countryCode) + ' ' : ''}{t.destination}</span>
          <span className="flex items-center gap-1"><Calendar size={14} />{date(t.startDate)} – {date(t.endDate)} ({tripDays(t)} d)</span>
          {phase === 'current' && <Badge color="#34c759">Probíhá</Badge>}
          {phase === 'upcoming' && <Badge color="#007aff">Odjezd za {until} d</Badge>}
          {t.kind && t.kind !== 'other' && <Badge color={KIND_COLOR[t.kind]}>{KIND_LABEL[t.kind]}</Badge>}
          {t.archived ? <Badge>Archivováno</Badge> : null}
        </span>}
        back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={back}>Cestování</Button>}
        actions={<>
          <Button size="sm" onClick={() => setEditing(true)}>Upravit</Button>
          <RecordMenu entity="trips" record={t} onEdit={() => setEditing(true)} afterDelete={() => nav('/cestovani')} afterDuplicate={(nid) => nav(`/cestovani/${nid}`)} />
        </>} />

      <Card className="mb-5 grid grid-cols-2 gap-5 sm:grid-cols-4">
        <Stat label="Náklady" value={money(cost)} hint={t.budget ? `z rozpočtu ${money(t.budget)}` : undefined} />
        <Stat label="Rezervace" value={t.bookings.length} />
        <Stat label="Body itineráře" value={t.itinerary.length} />
        <div className="flex flex-col justify-center gap-1">
          <span className="text-[13px] text-secondary">Kdo jede</span>
          {t.memberIds.length ? <div className="flex flex-wrap gap-1">{t.memberIds.map((m) => <MemberAvatar key={m} member={members.get(m)} size={28} />)}</div> : <span className="text-tertiary">—</span>}
        </div>
        {t.budget ? <div className="col-span-2 sm:col-span-4"><ProgressBar value={cost / t.budget} color={cost > t.budget ? 'var(--ds-red)' : undefined} /></div> : null}
      </Card>

      <Segmented className="mb-5 w-full sm:w-auto" value={tab} onChange={setTab}
        options={[{ value: 'plan', label: 'Plán' }, { value: 'prep', label: checklist.length ? `Příprava ${done}/${checklist.length}` : 'Příprava' }, { value: 'bookings', label: `Rezervace (${t.bookings.length})` }, { value: 'costs', label: 'Náklady' }, { value: 'files', label: 'Dokumenty' }]} />

      {!t.place && t.destination && (
        <Banner tone="info" action={<Button size="sm" onClick={() => setEditing(true)}>Upřesnit</Button>}>
          Vyberte destinaci ze seznamu míst – zobrazí se mapa, počasí a u cesty autem i dálniční poplatky.
        </Banner>
      )}

      {tab === 'plan' && (
        <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2 animate-fade [&>*]:min-w-0">
          <div>
            {t.place && (
              <div className="mb-6 space-y-4">
                <MapPreview place={t.place} origin={isCar ? t.origin : undefined} line={t.route?.line} showRoute={isCar && !!t.origin} />
                <WeatherCard trip={t} place={t.place} />
              </div>
            )}
            <Group title="Itinerář" action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => setItem({ id: uid(), date: t.startDate, title: '' })}>Přidat</Button>}>
              {[...byDay.entries()].map(([d, items]) => (
                <div key={d}>
                  <div className="bg-fill-2 px-4 py-1.5 text-[13px] font-semibold text-secondary">{dateLong(d)}</div>
                  {items.map((i) => (
                    <Row key={i.id} onClick={() => setItem(i)} icon={<span className="tabular w-11 text-[13px] text-secondary">{i.time ?? ''}</span>}
                      title={i.title} subtitle={[i.place, i.note].filter(Boolean).join(' · ') || undefined} />
                  ))}
                </div>
              ))}
              {!t.itinerary.length && <Row title="Itinerář je prázdný" muted onClick={() => setItem({ id: uid(), date: t.startDate, title: '' })} />}
            </Group>
          </div>
          <div>
            <Group title="Základní informace">
              {t.kind && <KV label="Typ cesty">{KIND_LABEL[t.kind]}</KV>}
              <KV label="Doprava">{t.transportMode && t.transportMode !== 'other' ? TRANSPORT_LABEL[t.transportMode] : t.transport || '—'}{isCar && t.origin ? (t.origin.address ? ' z domova' : ` · odjezd ${t.origin.name}`) : ''}</KV>
              {isCar && (syncing ? <KV label="Trasa"><span className="flex items-center gap-1.5 text-secondary"><Loader2 size={14} className="animate-spin" />Počítám trasu…</span></KV>
                : t.route ? <>
                  <KV label="Trasa">{t.route.source === 'estimate' ? 'cca ' : ''}{t.route.km.toLocaleString('cs-CZ')} km · {Math.floor(t.route.hours)} h {Math.round((t.route.hours % 1) * 60)} min</KV>
                  <KV label="Palivo">{fuel ? `${money(fuel.cost)} · ${num(fuel.amount, 0)} ${fuel.unit} tam i zpět` : <button type="button" className="text-accent" onClick={() => setEditing(true)}>Doplnit spotřebu auta</button>}</KV>
                  <KV label="Přes země">{t.route.countries.map((c) => `${flag(c.code)} ${countryName(c.code)}`).join(' → ')}</KV>
                </> : null)}
              {(t.accommodation || !t.accommodationUrl) && <KV label="Ubytování">{t.accommodation || '—'}</KV>}
              {t.accommodationUrl && (
                <a href={t.accommodationUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-3 text-[15px] text-accent hover:bg-fill-2">
                  <Globe size={16} /><span className="min-w-0 flex-1 truncate">{t.accommodationUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span><ExternalLink size={14} />
                </a>
              )}
              <KV label="Účastníci">{t.memberIds.map((m) => memberName(members.get(m))).join(', ') || '—'}</KV>
              <button type="button" onClick={() => setTab('costs')} className="block w-full text-left hover:bg-fill-2">
                <KV label="Náklady celkem">
                  <span className="tabular font-semibold">{money(cost)}</span>
                  {costParts.length > 0 && <span className="block text-[12px] text-secondary">{costParts.map(([l, v]) => `${l} ${money(v)}`).join(' · ')}</span>}
                  {t.budget ? <span className={'block text-[12px] ' + (cost > t.budget ? 'text-danger' : 'text-secondary')}>rozpočet {money(t.budget)}{cost > t.budget ? ` – překročen o ${money(cost - t.budget)}` : ''}</span> : null}
                </KV>
              </button>
              <CustomFieldRows entity="trips" value={t.custom} />
              {t.note && <div className="whitespace-pre-line px-4 py-3 text-[15px]">{t.note}</div>}
            </Group>
            {tripMembers.length > 0 && <div className="mb-6"><TravelDocs trip={t} members={tripMembers} /></div>}
            <Group title="Kontakty" action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => setContact({ id: uid(), name: '' })}>Přidat</Button>}>
              {t.contacts.map((c) => (
                <Row key={c.id} onClick={() => setContact(c)} title={c.name} subtitle={c.note}
                  trailing={<span className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    {c.phone && <a href={`tel:${c.phone}`} className="rounded-full p-2 text-accent hover:bg-fill-2" aria-label="Volat"><Phone size={16} /></a>}
                    {c.email && <a href={`mailto:${c.email}`} className="rounded-full p-2 text-accent hover:bg-fill-2" aria-label="E-mail"><Mail size={16} /></a>}
                  </span>} />
              ))}
              {!t.contacts.length && <Row title="Hotel, průvodce, pojišťovna, ambasáda…" muted />}
            </Group>
          </div>
        </div>
      )}

      {tab === 'prep' && (
        <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2 animate-fade [&>*]:min-w-0">
          {(['arrange', 'pack'] as const).map((g) => {
            const items = checklist.filter((c) => c.group === g);
            return (
              <Group key={g} title={g === 'arrange' ? 'Zařídit' : 'Sbalit'}
                action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => addTask(g)}>Přidat</Button>}
                footer={g === 'arrange' ? 'Návrhy se upraví podle typu cesty, dopravy, destinace a toho, kdo jede.' : undefined}>
                {items.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                    <button type="button" role="checkbox" aria-checked={c.done} aria-label={c.text} onClick={() => setTask(c.id, { done: !c.done })}
                      className={'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ' + (c.done ? 'border-success bg-success text-white' : 'border-tertiary')}>
                      {c.done && <Check size={14} strokeWidth={3} />}
                    </button>
                    <span className={'min-w-0 flex-1 text-[15px] ' + (c.done ? 'text-tertiary line-through' : '')}>{c.text}</span>
                    {c.url && <a href={c.url} target="_blank" rel="noopener noreferrer" className="rounded-full p-1.5 text-accent hover:bg-fill-2" aria-label="Otevřít odkaz"><ExternalLink size={15} /></a>}
                    {!c.key && <button type="button" className="rounded-full p-1.5 text-tertiary hover:bg-fill-2" aria-label="Odebrat" onClick={() => updateRecord<Trip>('trips', t.id, { checklist: checklist.filter((x) => x.id !== c.id) })}><X size={15} /></button>}
                  </div>
                ))}
                {!items.length && <Row title={syncing ? 'Připravuji seznam…' : 'Zatím prázdné'} muted onClick={() => syncTrip(t.id)} />}
              </Group>
            );
          })}
        </div>
      )}

      {tab === 'bookings' && (
        <div className="animate-fade">
          <div className="mb-4 flex flex-wrap gap-2">
            {(Object.keys(BOOKING_TYPES) as BookingType[]).map((k) => {
              const B = BOOKING_TYPES[k];
              return <Button key={k} size="sm" icon={<B.icon size={15} style={{ color: B.color }} />} onClick={() => setBooking({ id: uid(), type: k, title: '', attachments: [], date: t.startDate })}>{B.label}</Button>;
            })}
          </div>
          {bookingGroups.map(({ k, items }) => {
            const B = BOOKING_TYPES[k];
            return (
              <Group key={k} title={B.plural}>
                {items.map((b) => (
                  <Row key={b.id} onClick={() => setBooking(b)}
                    icon={<span className="flex h-9 w-9 items-center justify-center rounded-[9px]" style={{ backgroundColor: B.color + '1f', color: B.color }}><B.icon size={18} /></span>}
                    title={b.title} subtitle={[b.provider, b.reference ? `č. ${b.reference}` : null, b.date ? date(b.date) + (b.endDate ? ` – ${date(b.endDate)}` : '') : null, b.attachments.length ? `📎 ${b.attachments.length}` : null].filter(Boolean).join(' · ')}
                    value={b.cost ? money(b.cost) : undefined} />
                ))}
              </Group>
            );
          })}
          {!t.bookings.length && <EmptyState title="Žádné rezervace" text="Přidejte letenky, ubytování, auto, vstupenky nebo pojištění včetně PDF dokladů." />}
        </div>
      )}

      {tab === 'costs' && (
        <div className="animate-fade">
          <div className="mb-6 grid grid-cols-2 gap-3">
            <CostTile title={isCar ? 'Cesta autem' : 'Doprava'} total={travelTotal}
              lines={isCar ? [['palivo', fuel?.cost ?? 0], ['dálniční poplatky', tollsTotal(tolls)], ...(transportBookingsTotal ? [['jízdenky a pronájem', transportBookingsTotal] as [string, number]] : [])] : transportBookings.filter((b) => b.cost).map((b) => [BOOKING_TYPES[b.type].label.toLowerCase(), b.cost ?? 0] as [string, number])}
              empty={isCar ? 'Doplňte spotřebu a trasu' : 'Přidejte ceny letenek nebo jízdenek'} />
            <CostTile title="Ostatní náklady" total={otherTotal}
              lines={[['ubytování a rezervace', otherBookingsTotal], ['další', expensesTotal]]}
              empty="Ubytování, jídlo, výlety…" />
          </div>
          <div className="grid gap-x-6 md:grid-cols-2">
            <div>
          {isCar && (
              <Group title="Palivo"
                action={<Button size="sm" variant="plain" onClick={() => setEditing(true)}>Upravit</Button>}
                footer={fuel ? `Cesta tam i zpět ${num(fuel.km, 0)} km${t.route?.source === 'estimate' ? ' (trasa odhadnutá)' : ''}. Cena paliva je orientační – upravte ji podle skutečnosti.` : undefined}>
                {fuel && t.car ? (
                  <Row title={`${FUELS[t.car.fuel].label} · ${num(t.car.consumption!)} ${fuel.unit}/100 km`}
                    subtitle={`${num(fuel.amount, 0)} ${fuel.unit} × ${num(t.car.price ?? FUELS[t.car.fuel].price, 2)} Kč`} value={money(fuel.cost)} />
                ) : (
                  <Row title={!t.route ? (syncing ? 'Počítám trasu…' : 'Doplňte destinaci a místo odjezdu ze seznamu míst') : 'Doplňte spotřebu auta'} muted onClick={t.route ? () => setEditing(true) : undefined} />
                )}
              </Group>
            )}
          {isCar && (
              <Group title="Dálniční poplatky"
                action={<span className="flex gap-1">
                  <Button size="sm" variant="plain" icon={syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} disabled={syncing || !t.place || !t.origin} onClick={() => syncTrip(t.id, { force: true })}>Přepočítat</Button>
                  <Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={addToll} aria-label="Přidat poplatek" />
                </span>}
                footer={`Cesta tam i zpět${t.route?.source === 'estimate' ? ', trasa odhadnutá bez internetu (přepočítejte online)' : ''}. Ceny ${PRICES_YEAR}, přepočet orientačním kurzem (1 € ≈ 24,3 Kč). Mýtné podle km je odhad. Známky kupujte jen na oficiálních e-shopech – odkazy u položek.`}>
                {tolls.map((x) => (
                  <div key={x.id} className="flex items-center gap-3 px-4 py-2.5">
                    <button type="button" role="checkbox" aria-checked={x.included} aria-label={`Započítat: ${x.title}`} onClick={() => setToll(x.id, { included: !x.included })}
                      className={'flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 transition ' + (x.included ? 'border-accent bg-accent text-white' : 'border-tertiary')}>
                      {x.included && <Check size={14} strokeWidth={3} />}
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className={'block text-[15px] ' + (x.included ? '' : 'text-tertiary')}>{x.countryCode ? flag(x.countryCode) + ' ' : ''}{x.title}</span>
                      {x.detail && <span className="block text-[12px] text-secondary">{x.detail}</span>}
                    </span>
                    {x.url && <a href={x.url} target="_blank" rel="noopener noreferrer" className="rounded-full p-1.5 text-accent hover:bg-fill-2" aria-label={`Koupit – ${x.title}`}><ExternalLink size={15} /></a>}
                    <span className={'tabular text-[15px] ' + (x.included ? '' : 'text-tertiary line-through')}>{money(x.amount)}</span>
                    {x.kind === 'manual' && <button type="button" className="rounded-full p-1.5 text-tertiary hover:bg-fill-2" aria-label="Odebrat" onClick={() => updateRecord<Trip>('trips', t.id, { tolls: tolls.filter((y) => y.id !== x.id) })}><X size={15} /></button>}
                  </div>
                ))}
                {!tolls.length && <Row title={syncing ? 'Počítám trasu a poplatky…' : !t.place || !t.origin ? 'Doplňte destinaci a místo odjezdu ze seznamu míst' : 'Na trase nejsou zpoplatněné dálnice'} muted />}
                {tolls.length > 0 && <Row title="Celkem poplatky" value={money(tollsTotal(tolls))} />}
              </Group>
            )}
              {(!isCar || transportBookings.some((b) => b.cost)) && (
                <Group title={isCar ? 'Jízdenky a pronájem' : 'Doprava'}>
                  {transportBookings.filter((b) => b.cost).map((b) => <Row key={b.id} title={b.title} subtitle={BOOKING_TYPES[b.type].label} value={money(b.cost)} onClick={() => setBooking(b)} />)}
                  {!transportBookings.some((b) => b.cost) && <Row title="Ceny letenek a jízdenek doplníte v Rezervacích" muted />}
                </Group>
              )}
            </div>
            <div>
              <Group title="Ubytování a rezervace">
                {otherBookings.filter((b) => b.cost).map((b) => <Row key={b.id} title={b.title} subtitle={BOOKING_TYPES[b.type].label} value={money(b.cost)} onClick={() => setBooking(b)} />)}
                {!otherBookings.some((b) => b.cost) && <Row title="Žádné ceny u rezervací" muted />}
              </Group>
          <Group title="Další náklady" action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => setExpense({ id: uid(), title: '', amount: 0, date: t.startDate })}>Přidat</Button>}>
              {t.expenses.map((e) => <Row key={e.id} title={e.title} subtitle={[e.date ? date(e.date) : null, memberName(members.get(e.memberId ?? ''))].filter(Boolean).join(' · ')} value={money(e.amount)} onClick={() => setExpense(e)} />)}
              {!t.expenses.length && <Row title="Jídlo, výlety, suvenýry…" muted />}
            </Group>
            </div>
          </div>
          <Card className="flex items-center justify-between"><span className="font-semibold">Celkem</span><span className="tabular text-[20px] font-semibold">{money(cost)}</span></Card>
        </div>
      )}

      {tab === 'files' && (
        <div className="space-y-6 animate-fade">
          <Attachments ids={t.attachments} onChange={(attachments) => updateWithFiles<Trip>('trips', t.id, { attachments })} title="Dokumenty k cestě" />
        </div>
      )}

      {editing && <TripForm initial={t} onClose={() => setEditing(false)} />}

      {booking && (
        <SubSheet title={BOOKING_TYPES[booking.type].label} initial={booking} onClose={() => setBooking(null)}
          onSave={(v) => upsert('bookings', { ...v, cost: v.cost === undefined || (v.cost as unknown) === '' ? undefined : Number(v.cost) })}
          onDelete={t.bookings.some((b) => b.id === booking.id) ? () => remove('bookings', booking.id) : undefined}
          validate={(v) => ({ ...(!v.title.trim() ? { title: 'Zadejte název.' } : {}), ...(v.endDate && v.date && v.endDate < v.date ? { endDate: 'Konec před začátkem.' } : {}) })}>
          {(v, set, err) => (
            <>
              <FormGrid>
                <Field label="Typ"><Select value={v.type} onChange={(e) => set({ type: e.target.value as BookingType })}>{Object.entries(BOOKING_TYPES).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}</Select></Field>
                <Field label="Název" error={err.title} required><Input value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="např. PRG → LIS, Hotel Mar" /></Field>
                <Field label="Poskytovatel"><Input value={v.provider ?? ''} onChange={(e) => set({ provider: e.target.value })} /></Field>
                <Field label="Číslo rezervace"><Input value={v.reference ?? ''} onChange={(e) => set({ reference: e.target.value })} /></Field>
                <Field label="Od / datum"><Input type="date" value={v.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
                <Field label="Do" error={err.endDate}><Input type="date" value={v.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value })} /></Field>
                <Field label="Cena"><MoneyInput value={v.cost as number} onChange={(c) => set({ cost: c === '' ? undefined : (c as number) })} /></Field>
              </FormGrid>
              <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
              <Attachments ids={v.attachments} onChange={(attachments) => set({ attachments })} title="Doklady (PDF, QR kód…)" />
            </>
          )}
        </SubSheet>
      )}

      {item && (
        <SubSheet title="Bod itineráře" initial={item} onClose={() => setItem(null)} onSave={(v) => upsert('itinerary', v)}
          onDelete={t.itinerary.some((i) => i.id === item.id) ? () => remove('itinerary', item.id) : undefined}
          validate={(v) => ({ ...(!v.title.trim() ? { title: 'Zadejte název.' } : {}), ...(!v.date ? { date: 'Zadejte datum.' } : {}) })}>
          {(v, set, err) => (
            <>
              <Field label="Co" error={err.title} required><Input value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="např. Prohlídka hradu" /></Field>
              <FormGrid>
                <Field label="Den" error={err.date} required><Input type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} /></Field>
                <Field label={<span className="flex items-center gap-1"><Clock size={12} />Čas</span>}><Input type="time" value={v.time ?? ''} onChange={(e) => set({ time: e.target.value })} /></Field>
              </FormGrid>
              <Field label="Místo"><Input value={v.place ?? ''} onChange={(e) => set({ place: e.target.value })} /></Field>
              <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
            </>
          )}
        </SubSheet>
      )}

      {expense && (
        <SubSheet title="Náklad" initial={expense} onClose={() => setExpense(null)} onSave={(v) => upsert('expenses', { ...v, amount: Number(v.amount) })}
          onDelete={t.expenses.some((e) => e.id === expense.id) ? () => remove('expenses', expense.id) : undefined}
          validate={(v) => ({ ...(!v.title.trim() ? { title: 'Zadejte název.' } : {}), ...(!(Number(v.amount) > 0) ? { amount: 'Zadejte částku.' } : {}) })}>
          {(v, set, err) => (
            <>
              <Field label="Název" error={err.title} required><Input value={v.title} onChange={(e) => set({ title: e.target.value })} /></Field>
              <FormGrid>
                <Field label="Částka" error={err.amount} required><MoneyInput value={v.amount || ''} onChange={(a) => set({ amount: a as number })} /></Field>
                <Field label="Datum"><Input type="date" value={v.date ?? ''} onChange={(e) => set({ date: e.target.value })} /></Field>
              </FormGrid>
              <MemberSelect label="Zaplatil" emptyLabel="—" value={v.memberId} onChange={(memberId) => set({ memberId })} />
            </>
          )}
        </SubSheet>
      )}

      {contact && (
        <SubSheet title="Kontakt" initial={contact} onClose={() => setContact(null)} onSave={(v) => upsert('contacts', v)}
          onDelete={t.contacts.some((c) => c.id === contact.id) ? () => remove('contacts', contact.id) : undefined}
          validate={(v): Record<string, string> => (!v.name.trim() ? { name: 'Zadejte jméno.' } : {})}>
          {(v, set, err) => (
            <>
              <Field label="Jméno / název" error={err.name} required><Input value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <FormGrid>
                <Field label="Telefon"><Input type="tel" value={v.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} /></Field>
                <Field label="E-mail"><Input type="email" value={v.email ?? ''} onChange={(e) => set({ email: e.target.value })} /></Field>
              </FormGrid>
              <Field label="Poznámka"><TextArea value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
            </>
          )}
        </SubSheet>
      )}
    </>
  );
}

const TRANSPORT_BOOKINGS: BookingType[] = ['flight', 'train', 'bus', 'car'];

function CostTile({ title, total, lines, empty }: { title: string; total: number; lines: [string, number][]; empty: string }) {
  const shown = lines.filter(([, v]) => v > 0);
  return (
    <div className="h-full rounded-card bg-surface p-4 shadow-card">
      <p className="text-[13px] text-secondary">{title}</p>
      <p className="tabular mt-0.5 text-[22px] font-semibold">{money(total)}</p>
      <p className="tabular mt-1 text-[12px] leading-snug text-secondary">
        {shown.length ? shown.map(([l, v]) => <span key={l} className="block">{l} {money(v)}</span>) : <span className="block">{empty}</span>}
      </p>
    </div>
  );
}
