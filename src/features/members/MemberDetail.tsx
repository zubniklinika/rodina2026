import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarPlus, ChevronLeft, FileText, Mail, MapPin, Phone, Plane, Plus, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { updateWithFiles } from '../../db/repo';
import type { EventRecord, Member } from '../../db/types';
import { ageOf, nextAnniversary, sumBy } from '../../lib/finance';
import { date, dateLong, money, relativeDays } from '../../lib/format';
import { Badge, Button, Card, EmptyState, Group, KV, PageHeader, Row, Stat } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CustomFieldRows, MemberAvatar } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { EventForm } from '../../components/EventForm';
import { MemberForm } from './MemberForm';

export default function MemberDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = useBack('/clenove');
  const m = useLiveQuery(() => db.members.get(id), [id]);
  const [editing, setEditing] = useState(false);
  const [eventForm, setEventForm] = useState<Partial<EventRecord> | null>(null);

  const data = useLiveQuery(async () => {
    const [events, docs, txs, trips] = await Promise.all([
      db.events.where('memberId').equals(id).filter((e) => !e.archived).toArray(),
      db.documents.where('memberIds').equals(id).filter((d) => !d.archived).toArray(),
      db.transactions.where('memberId').equals(id).filter((t) => !t.archived).toArray(),
      db.trips.where('memberIds').equals(id).filter((t) => !t.archived).toArray(),
    ]);
    return { events, docs, txs: txs.sort((a, b) => b.date.localeCompare(a.date)), trips: trips.sort((a, b) => b.startDate.localeCompare(a.startDate)) };
  }, [id]);

  if (m === undefined) return null;
  if (!m) return <EmptyState title="Člen nebyl nalezen" action={<Button onClick={() => nav('/clenove')}>Zpět na seznam</Button>} />;

  const age = ageOf(m.birthDate);
  const year = new Date().getFullYear().toString();
  const yearTx = data?.txs.filter((t) => t.date.startsWith(year)) ?? [];
  const bday = m.birthDate ? nextAnniversary(m.birthDate) : null;

  return (
    <>
      <PageHeader title=""
        back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={back}>Členové</Button>}
        actions={<>
          <Button size="sm" onClick={() => setEditing(true)}>Upravit</Button>
          <RecordMenu entity="members" record={m} onEdit={() => setEditing(true)} afterDelete={() => nav('/clenove')} afterDuplicate={(nid) => nav(`/clenove/${nid}`)} />
        </>} />

      <div className="mb-6 flex flex-col items-center text-center">
        <MemberAvatar member={m} size={104} />
        <h1 className="mt-3 text-[28px] font-bold tracking-tight">{m.firstName} {m.lastName}</h1>
        <p className="text-[15px] text-secondary">{[m.role, age !== null ? `${age} let` : null].filter(Boolean).join(' · ')}</p>
        {m.archived ? <Badge className="mt-2">Archivováno</Badge> : null}
      </div>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <div>
          <Group title="Kontakt">
            {m.phone && <Row icon={<Phone size={18} className="text-accent" />} title={<a href={`tel:${m.phone}`} className="text-accent">{m.phone}</a>} />}
            {m.email && <Row icon={<Mail size={18} className="text-accent" />} title={<a href={`mailto:${m.email}`} className="text-accent">{m.email}</a>} />}
            {m.address && <Row icon={<MapPin size={18} className="text-accent" />} title={<span className="whitespace-pre-line">{m.address}</span>} />}
            {m.birthDate && <KV label="Datum narození">{dateLong(m.birthDate)}</KV>}
            <CustomFieldRows entity="members" value={m.custom} />
            {!m.phone && !m.email && !m.address && !m.birthDate && <Row title="Žádné kontaktní údaje" muted onClick={() => setEditing(true)} />}
          </Group>

          <Group title="Důležité termíny" action={<Button size="sm" variant="plain" icon={<CalendarPlus size={15} />} onClick={() => setEventForm({ memberId: m.id })}>Přidat</Button>}>
            {bday && <Row title="Narozeniny" subtitle={`${date(bday.date)} · ${bday.years}. narozeniny`} value={relativeDays(bday.date)} />}
            {data?.events.sort((a, b) => a.date.localeCompare(b.date)).map((e) => (
              <Row key={e.id} title={e.title} subtitle={`${date(e.date)}${e.yearly ? ' · každý rok' : ''}`} value={relativeDays(e.yearly ? nextAnniversary(e.date).date : e.date)} onClick={() => setEventForm(e)} />
            ))}
            {!bday && !data?.events.length && <Row title="Žádné termíny" muted />}
          </Group>

          <Group title="Poznámky">
            <div className="whitespace-pre-line px-4 py-3 text-[15px]">{m.note || <span className="text-tertiary">Bez poznámek</span>}</div>
          </Group>
        </div>

        <div>
          <Card className="mb-6">
            <div className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><Wallet size={18} className="text-success" />Finance {year}</div>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Příjmy" value={money(sumBy(yearTx, 'income'))} tone="positive" />
              <Stat label="Výdaje" value={money(sumBy(yearTx, 'expense'))} />
            </div>
          </Card>
          <Group title="Finanční záznamy" action={<Button size="sm" variant="plain" onClick={() => nav(`/finance/transakce?member=${m.id}`)}>Vše</Button>}>
            {data?.txs.slice(0, 5).map((t) => (
              <Row key={t.id} to={`/finance/transakce?id=${t.id}`} title={t.title} subtitle={date(t.date)}
                value={<span className={t.direction === 'income' ? 'text-success' : ''}>{t.direction === 'income' ? '+' : '−'}{money(t.amount)}</span>} />
            ))}
            {!data?.txs.length && <Row title="Žádné záznamy" muted />}
          </Group>

          <Group title="Osobní dokumenty" action={<Button size="sm" variant="plain" icon={<Plus size={15} />} onClick={() => nav(`/dokumenty?new=1&member=${m.id}`)}>Přidat</Button>}>
            {data?.docs.map((d) => (
              <Row key={d.id} to={`/dokumenty/${d.id}`} icon={<FileText size={18} className="text-warning" />} title={d.title} subtitle={d.expiryDate ? `Platí do ${date(d.expiryDate)}` : undefined} />
            ))}
            {!data?.docs.length && <Row title="Žádné dokumenty" muted />}
          </Group>

          <Group title="Cesty">
            {data?.trips.map((t) => (
              <Row key={t.id} to={`/cestovani/${t.id}`} icon={<Plane size={18} className="text-[#30b0c7]" />} title={t.title} subtitle={`${t.destination} · ${date(t.startDate)}`} />
            ))}
            {!data?.trips.length && <Row title="Žádné cesty" muted />}
          </Group>

          <Attachments ids={m.attachments} title="Soubory člena"
            onChange={(ids) => updateWithFiles<Member>('members', m.id, { attachments: ids })} />
        </div>
      </div>

      {editing && <MemberForm open initial={m} onClose={() => setEditing(false)} />}
      {eventForm && <EventForm open initial={eventForm} onClose={() => setEventForm(null)} />}
    </>
  );
}
