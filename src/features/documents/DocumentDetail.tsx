import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, FolderInput } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { updateWithFiles } from '../../db/repo';
import type { DocumentRecord } from '../../db/types';
import { dateLong, dateTime } from '../../lib/format';
import { useCategoryMap, useMemberMap } from '../../lib/hooks';
import { Badge, Button, EmptyState, Group, KV, PageHeader, Row } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { CustomFieldRows, MemberAvatar, categoryPath, memberName } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { DocumentForm } from './DocumentForm';
import { MoveSheet } from './DocumentsPage';
import { ExpiryBadge } from './shared';

export default function DocumentDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = useBack('/dokumenty');
  const d = useLiveQuery(() => db.documents.get(id), [id]);
  const cats = useCategoryMap('document');
  const members = useMemberMap();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);

  if (d === undefined) return null;
  if (!d) return <EmptyState title="Dokument nebyl nalezen" action={<Button onClick={() => nav('/dokumenty')}>Zpět</Button>} />;

  return (
    <>
      <PageHeader title={d.title}
        subtitle={<span className="flex flex-wrap items-center gap-2">{categoryPath(d.categoryId, cats) || 'Nezařazeno'}<ExpiryBadge doc={d} />{d.archived ? <Badge>Archivováno</Badge> : null}</span>}
        back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={back}>Dokumenty</Button>}
        actions={<>
          <Button size="sm" onClick={() => setEditing(true)}>Upravit</Button>
          <RecordMenu entity="documents" record={d} onEdit={() => setEditing(true)} afterDelete={() => nav('/dokumenty')} afterDuplicate={(nid) => nav(`/dokumenty/${nid}`)}
            extra={[{ label: 'Přesunout', icon: <FolderInput size={16} />, onSelect: () => setMoving(true) }]} />
        </>} />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <div>
          <Attachments ids={d.attachments} onChange={(attachments) => updateWithFiles<DocumentRecord>('documents', d.id, { attachments })} title="Soubory" />
          <div className="h-6" />
        </div>
        <div>
          <Group title="Údaje">
            <KV label="Složka">{categoryPath(d.categoryId, cats) || 'Nezařazeno'}</KV>
            {d.number && <KV label="Číslo">{d.number}</KV>}
            <KV label="Vydáno">{d.issueDate ? dateLong(d.issueDate) : '—'}</KV>
            <KV label="Platnost do">{d.expiryDate ? dateLong(d.expiryDate) : 'Neomezeně'}</KV>
            {d.expiryDate && <KV label="Upozornění">{d.remindDays ?? 60} dní předem</KV>}
            {d.tags && d.tags.length > 0 && <KV label="Štítky"><span className="flex flex-wrap justify-end gap-1">{d.tags.map((t) => <Badge key={t}>{t}</Badge>)}</span></KV>}
            <CustomFieldRows entity="documents" value={d.custom} />
            <KV label="Přidáno">{dateTime(d.createdAt)}</KV>
            <KV label="Upraveno">{dateTime(d.updatedAt)}</KV>
          </Group>
          {d.memberIds.length > 0 && (
            <Group title="Týká se">
              {d.memberIds.map((mid) => <Row key={mid} to={`/clenove/${mid}`} icon={<MemberAvatar member={members.get(mid)} size={30} />} title={memberName(members.get(mid)) || 'Neznámý člen'} />)}
            </Group>
          )}
          {d.note && <Group title="Poznámka"><div className="whitespace-pre-line px-4 py-3 text-[15px]">{d.note}</div></Group>}
        </div>
      </div>
      {editing && <DocumentForm initial={d} onClose={() => setEditing(false)} />}
      {moving && <MoveSheet doc={d} onClose={() => setMoving(false)} />}
    </>
  );
}
