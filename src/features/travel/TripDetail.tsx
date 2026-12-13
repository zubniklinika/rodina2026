import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, ChevronLeft, Clock, Mail, MapPin, Phone, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { deleteFilesIfUnreferenced, updateRecord, updateWithFiles } from '../../db/repo';
import type { Booking, BookingType, ItineraryItem, Trip, TripContact, TripExpense } from '../../db/types';
import { date, dateLong, daysUntil, money } from '../../lib/format';
import { uid } from '../../lib/id';
import { useMemberMap } from '../../lib/hooks';
import { Badge, Button, Card, EmptyState, Field, FormGrid, Group, Input, KV, MoneyInput, PageHeader, ProgressBar, Row, Segmented, Select, Sheet, Stat, TextArea, useConfirm } from '../../ui';
import { Attachments, Photos } from '../../components/Attachments';
import { CustomFieldRows, MemberAvatar, MemberSelect, memberName } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { TripForm } from './TripForm';
import { BOOKING_TYPES, tripCost, tripDays, tripPhase } from './shared';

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
  const [tab, setTab] = useState<'plan' | 'bookings' | 'costs' | 'files'>('plan');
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

  const phase = tripPhase(t);
  const cost = tripCost(t);
  const until = daysUntil(t.startDate) ?? 0;
  const byDay = new Map<string, ItineraryItem[]>();
  [...t.itinerary].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))).forEach((i) => byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]));
  const bookingGroups = (Object.keys(BOOKING_TYPES) as BookingType[]).map((k) => ({ k, items: t.bookings.filter((b) => b.type === k).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')) })).filter((g) => g.items.length);

  return (
    <>
      <PageHeader title={t.title}
        subtitle={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1"><MapPin size={14} />{t.destination}</span>
          <span className="flex items-center gap-1"><Calendar size={14} />{date(t.startDate)} – {date(t.endDate)} ({tripDays(t)} d)</span>
          {phase === 'current' && <Badge color="#34c759">Probíhá</Badge>}
          {phase === 'upcoming' && <Badge color="#007aff">Odjezd za {until} d</Badge>}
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
        options={[{ value: 'plan', label: 'Plán' }, { value: 'bookings', label: `Rezervace (${t.bookings.length})` }, { value: 'costs', label: 'Náklady' }, { value: 'files', label: 'Fotky a dokumenty' }]} />

      {tab === 'plan' && (
        <div className="grid gap-x-6 lg:grid-cols-2 animate-fade">
          <div>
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
              <KV label="Doprava">{t.transport || '—'}</KV>
              <KV label="Ubytování">{t.accommodation || '—'}</KV>
              <KV label="Účastníci">{t.memberIds.map((m) => memberName(members.get(m))).join(', ') || '—'}</KV>
              <CustomFieldRows entity="trips" value={t.custom} />
              {t.note && <div className="whitespace-pre-line px-4 py-3 text-[15px]">{t.note}</div>}
            </Group>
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
          <Group title="Rezervace">
            {t.bookings.filter((b) => b.cost).map((b) => <Row key={b.id} title={b.title} subtitle={BOOKING_TYPES[b.type].label} value={money(b.cost)} onClick={() => setBooking(b)} />)}
            {!t.bookings.some((b) => b.cost) && <Row title="Žádné ceny u rezervací" muted />}
          </Group>
          <Group title="Další náklady" action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => setExpense({ id: uid(), title: '', amount: 0, date: t.startDate })}>Přidat</Button>}>
            {t.expenses.map((e) => <Row key={e.id} title={e.title} subtitle={[e.date ? date(e.date) : null, memberName(members.get(e.memberId ?? ''))].filter(Boolean).join(' · ')} value={money(e.amount)} onClick={() => setExpense(e)} />)}
            {!t.expenses.length && <Row title="Jídlo, výlety, suvenýry…" muted />}
          </Group>
          <Card className="flex items-center justify-between"><span className="font-semibold">Celkem</span><span className="tabular text-[20px] font-semibold">{money(cost)}</span></Card>
        </div>
      )}

      {tab === 'files' && (
        <div className="space-y-6 animate-fade">
          <Photos ids={t.photoIds} onChange={(photoIds) => updateWithFiles<Trip>('trips', t.id, { photoIds })} />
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
