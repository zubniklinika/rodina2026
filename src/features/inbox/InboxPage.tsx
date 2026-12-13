import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Car, CheckCircle2, FileText, Inbox, Paperclip, Plane, Plus, Upload, Users, Wallet } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import { createRecord, updateRecord } from '../../db/repo';
import type { Asset, InboxItem, Member, Trip } from '../../db/types';
import { ACCEPT_ATTR } from '../../lib/files';
import { dateTime, matches } from '../../lib/format';
import { todayStr } from '../../lib/id';
import { Button, Card, EmptyState, Field, Group, IconTile, Input, PageHeader, Row, Segmented, Sheet, TextArea, useToast } from '../../ui';
import { Attachments, FileThumb, useUploader } from '../../components/Attachments';
import { ListToolbar, RecordMenu } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { TransactionForm } from '../finance/forms';
import { DocumentForm } from '../documents/DocumentForm';
import { memberName } from '../../components/pickers';

function QuickCapture() {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const toast = useToast();
  const save = async () => {
    if (!title.trim() && !note.trim() && !files.length) return toast.show('Napište poznámku nebo přidejte soubor', 'warning');
    await createRecord<InboxItem>('inbox', { title: title.trim() || note.trim().split('\n')[0].slice(0, 60) || `Soubory ${dateTime(new Date().toISOString())}`, note, attachments: files, status: 'new' });
    setTitle(''); setNote(''); setFiles([]);
    toast.show('Uloženo do příjmu');
  };
  return (
    <Card className="mb-6">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Co chcete uložit? (např. Účtenka – lékárna)" aria-label="Název" />
        <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Poznámka, informace, číslo…" aria-label="Poznámka" />
        <Attachments ids={files} onChange={setFiles} title="Soubory a fotografie" compact emptyText="Účtenky, fotky, PDF" />
        <div className="flex justify-end"><Button type="submit" variant="primary" icon={<Plus size={16} />}>Uložit do příjmu</Button></div>
      </form>
    </Card>
  );
}

type Target = 'document' | 'expense' | 'income' | 'asset' | 'trip' | 'member';

function FileSheet({ item, onClose }: { item: InboxItem; onClose: () => void }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [q, setQ] = useState('');
  const toast = useToast();
  const nav = useNavigate();
  const assets = useLiveQuery(() => db.assets.filter((a) => !a.archived).toArray(), []) ?? [];
  const trips = useLiveQuery(() => db.trips.filter((t) => !t.archived).toArray(), []) ?? [];
  const members = useLiveQuery(() => db.members.filter((m) => !m.archived).toArray(), []) ?? [];

  const markFiled = async (table: string, id: string, link: string) => {
    await updateRecord<InboxItem>('inbox', item.id, { status: 'filed', filedTo: { table, id } });
    toast.show('Položka zařazena', 'success', { label: 'Otevřít', run: () => nav(link) });
    onClose();
  };

  const attachTo = async (table: 'assets' | 'trips' | 'members', rec: Asset | Trip | Member) => {
    await updateRecord(table, rec.id, { attachments: [...rec.attachments, ...item.attachments.filter((a) => !rec.attachments.includes(a))] } as never);
    if (item.note) {
      await updateRecord(table, rec.id, { note: [rec.note, `${item.title}: ${item.note}`].filter(Boolean).join('\n\n') } as never);
    }
    await markFiled(table, rec.id, table === 'assets' ? `/majetek/${rec.id}` : table === 'trips' ? `/cestovani/${rec.id}` : `/clenove/${rec.id}`);
  };

  const OPTIONS: { key: Target; label: string; icon: React.ReactNode; color: string }[] = [
    { key: 'document', label: 'Nový dokument', icon: <FileText size={17} />, color: '#ff9500' },
    { key: 'expense', label: 'Výdaj (účtenka, faktura)', icon: <Wallet size={17} />, color: '#34c759' },
    { key: 'income', label: 'Příjem', icon: <Wallet size={17} />, color: '#30b0c7' },
    { key: 'asset', label: 'Přiložit k majetku', icon: <Car size={17} />, color: '#5856d6' },
    { key: 'trip', label: 'Přiložit k cestě', icon: <Plane size={17} />, color: '#007aff' },
    { key: 'member', label: 'Přiložit ke členovi rodiny', icon: <Users size={17} />, color: '#ff2d55' },
  ];

  if (target === 'document') return <DocumentForm initial={{ title: item.title, note: item.note, attachments: item.attachments }} onClose={onClose} onSaved={(id) => markFiled('documents', id, `/dokumenty/${id}`)} />;
  if (target === 'expense' || target === 'income') return <TransactionForm initial={{ title: item.title, note: item.note, attachments: item.attachments, direction: target, date: todayStr() }} onClose={onClose} onSaved={(id) => markFiled('transactions', id, `/finance/transakce?id=${id}`)} />;

  const list = target === 'asset' ? assets.map((a) => ({ rec: a, title: a.name })) : target === 'trip' ? trips.map((t) => ({ rec: t, title: t.title })) : target === 'member' ? members.map((m) => ({ rec: m, title: memberName(m) })) : [];

  return (
    <Sheet open onClose={onClose} title="Zařadit položku" size="sm" leading={target ? <Button variant="plain" onClick={() => setTarget(null)}>Zpět</Button> : undefined}>
      {!target ? (
        <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          {OPTIONS.map((o) => <Row key={o.key} title={o.label} icon={<IconTile color={o.color}>{o.icon}</IconTile>} onClick={() => setTarget(o.key)} />)}
        </div>
      ) : (
        <>
          <Field className="mb-3"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hledat…" /></Field>
          <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
            {list.filter((x) => matches(q, x.title)).map((x) => (
              <Row key={x.rec.id} title={x.title} onClick={() => attachTo(target === 'asset' ? 'assets' : target === 'trip' ? 'trips' : 'members', x.rec)} />
            ))}
            {!list.length && <Row title="Zatím tu nic není" muted />}
          </div>
        </>
      )}
    </Sheet>
  );
}

function InboxRow({ item, onFile, onEdit }: { item: InboxItem; onFile: () => void; onEdit: () => void }) {
  const firstFile = useLiveQuery(() => (item.attachments[0] ? db.files.get(item.attachments[0]) : undefined), [item.attachments[0]]);
  return (
    <Row onClick={onEdit} chevron={false}
      icon={firstFile ? <FileThumb meta={firstFile} size={44} /> : <span className="flex h-11 w-11 items-center justify-center rounded-[8px] bg-fill text-secondary"><Inbox size={20} /></span>}
      title={item.title}
      subtitle={[dateTime(item.createdAt), item.attachments.length ? `${item.attachments.length} soubor(ů)` : null, item.note?.split('\n')[0]].filter(Boolean).join(' · ')}
      trailing={<span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {item.status === 'new' ? <Button size="sm" variant="tinted" onClick={onFile}>Zařadit</Button> : <CheckCircle2 size={18} className="text-success" />}
        <RecordMenu entity="inbox" record={item} onEdit={onEdit} />
      </span>} />
  );
}

function EditInbox({ item, onClose }: { item: InboxItem; onClose: () => void }) {
  const [v, setV] = useState(item);
  const save = async () => { await updateRecord<InboxItem>('inbox', item.id, { title: v.title.trim() || item.title, note: v.note, attachments: v.attachments }); onClose(); };
  return (
    <Sheet open onClose={onClose} title="Položka příjmu" leading={<Button variant="plain" onClick={onClose}>Zrušit</Button>} trailing={<Button variant="plain" className="font-semibold" onClick={save}>Uložit</Button>}>
      <div className="space-y-4">
        <Field label="Název"><Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Poznámka"><TextArea rows={4} value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        <Attachments ids={v.attachments} onChange={(attachments) => setV({ ...v, attachments })} />
      </div>
    </Sheet>
  );
}

export default function InboxPage() {
  const label = useNavLabels();
  const [view, setView] = useState<'new' | 'filed'>('new');
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [filing, setFiling] = useState<InboxItem | null>(null);
  const [editing, setEditing] = useState<InboxItem | null>(null);
  const { upload } = useUploader();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const all = useLiveQuery(() => db.inbox.toArray(), []);

  const list = useMemo(() => (all ?? [])
    .filter((i) => (archived ? i.archived : !i.archived) && i.status === view && matches(q, i.title, i.note))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [all, view, q, archived]);

  /** Každý soubor = samostatná položka příjmu. */
  const quick = async (files: FileList | null) => {
    const added = await upload(files);
    for (const f of added) await createRecord<InboxItem>('inbox', { title: f.name.replace(/\.[^.]+$/, ''), attachments: [f.id], status: 'new' });
    if (added.length) toast.show(`Přidáno do příjmu: ${added.length}`);
  };

  return (
    <>
      <PageHeader title={label(navItem('inbox'))} subtitle="Rychle uložte cokoliv a zařaďte to později"
        actions={<>
          <Button size="sm" icon={<Camera size={15} />} onClick={() => camera.current?.click()} className="sm:hidden">Foto</Button>
          <Button size="sm" variant="primary" icon={<Upload size={15} />} onClick={() => input.current?.click()}>Soubory</Button>
        </>} />
      <input ref={input} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={(e) => { quick(e.target.files); e.target.value = ''; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { quick(e.target.files); e.target.value = ''; }} />

      <QuickCapture />

      <Segmented className="mb-4" value={view} onChange={setView} options={[
        { value: 'new', label: `K zařazení (${(all ?? []).filter((i) => i.status === 'new' && !i.archived).length})` },
        { value: 'filed', label: 'Zařazené' },
      ]} />
      <ListToolbar query={q} onQuery={setQ} showArchived={archived} onShowArchived={setArchived} />
      {all && list.length === 0 ? (
        <EmptyState icon={view === 'new' ? <Inbox size={26} /> : <Paperclip size={26} />} title={view === 'new' ? 'Vše je zařazeno' : 'Nic zařazeného'} text={view === 'new' ? 'Nové účtenky, fotky a poznámky se objeví zde.' : undefined} />
      ) : (
        <Group>{list.map((i) => <InboxRow key={i.id} item={i} onFile={() => setFiling(i)} onEdit={() => setEditing(i)} />)}</Group>
      )}
      {filing && <FileSheet item={filing} onClose={() => setFiling(null)} />}
      {editing && <EditInbox item={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
