import { clsx } from 'clsx';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ChevronRight, FileText, Folder, FolderInput, FolderPlus, Layers, Paperclip, Plus, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import { createRecord, updateRecord } from '../../db/repo';
import type { DocumentRecord } from '../../db/types';
import { ACCEPT_ATTR } from '../../lib/files';
import { date, matches } from '../../lib/format';
import { useCategories, useCategoryMap, useLocalState, useMemberMap } from '../../lib/hooks';
import { Button, Dot, EmptyState, Group, PageHeader, Row, Select, Sheet, useToast } from '../../ui';
import { CategoryManager } from '../../components/CategoryManager';
import { categoryPath, categoryTree, memberName } from '../../components/pickers';
import { FilterSelect, ListToolbar, RecordMenu } from '../../components/records';
import { useUploader } from '../../components/Attachments';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { DocumentForm } from './DocumentForm';
import { ExpiryBadge, expiryState } from './shared';

const ALL = '';
const EXPIRING = '_expiring';
const UNFILED = '_none';

export function MoveSheet({ doc, onClose }: { doc: DocumentRecord; onClose: () => void }) {
  const cats = useCategories('document');
  const toast = useToast();
  const move = async (id: string | null) => {
    await updateRecord<DocumentRecord>('documents', doc.id, { categoryId: id });
    toast.show('Dokument přesunut');
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Přesunout do složky" size="sm">
      <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
        <Row title="Nezařazeno" icon={<Folder size={18} className="text-secondary" />} onClick={() => move(null)} muted={!doc.categoryId} />
        {categoryTree(cats).map(({ cat, depth }) => (
          <Row key={cat.id} title={cat.name} onClick={() => move(cat.id)} className={cat.id === doc.categoryId ? 'bg-accent-soft' : ''}
            icon={<span style={{ marginLeft: depth * 18 }}><Folder size={18} style={{ color: cat.color }} /></span>} />
        ))}
      </div>
    </Sheet>
  );
}

export default function DocumentsPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const folder = params.get('folder') ?? ALL;
  const [q, setQ] = useLocalState('docs.q', '');
  const [sort, setSort] = useLocalState('docs.sort', 'created');
  const [year, setYear] = useLocalState('docs.year', '');
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<DocumentRecord> | null>(null);
  const [moving, setMoving] = useState<DocumentRecord | null>(null);
  const [managing, setManaging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { upload, busy } = useUploader();
  const toast = useToast();

  const cats = useCategories('document');
  const catMap = useCategoryMap('document');
  const members = useMemberMap();
  const all = useLiveQuery(() => db.documents.toArray(), []);

  // ?new=1&member=…&title=… otevře formulář (např. z karty člena)
  useEffect(() => {
    if (params.get('new')) {
      setEditing({ memberIds: params.get('member') ? [params.get('member')!] : [], categoryId: folder && !folder.startsWith('_') ? folder : null, ...(params.get('title') ? { title: params.get('title')! } : {}) });
      params.delete('new'); params.delete('member'); params.delete('title');
      setParams(params, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setFolder = (f: string) => { if (f) params.set('folder', f); else params.delete('folder'); setParams(params, { replace: true }); };

  const descendants = useMemo(() => {
    const set = new Set<string>();
    if (!folder || folder.startsWith('_')) return set;
    const walk = (id: string) => { set.add(id); cats.filter((c) => c.parentId === id).forEach((c) => walk(c.id)); };
    walk(folder);
    return set;
  }, [folder, cats]);

  const visible = (all ?? []).filter((d) => (archived ? d.archived : !d.archived));
  const years = [...new Set(visible.map((d) => (d.issueDate ?? d.createdAt).slice(0, 4)))].sort().reverse();
  const counts = new Map<string, number>();
  visible.forEach((d) => counts.set(d.categoryId ?? UNFILED, (counts.get(d.categoryId ?? UNFILED) ?? 0) + 1));
  const expiringCount = visible.filter((d) => ['soon', 'expired'].includes(expiryState(d) ?? '')).length;

  const list = useMemo(() => visible
    .filter((d) => folder === ALL ? true : folder === EXPIRING ? ['soon', 'expired'].includes(expiryState(d) ?? '') : folder === UNFILED ? !d.categoryId || !catMap.has(d.categoryId) : descendants.has(d.categoryId ?? ''))
    .filter((d) => !year || (d.issueDate ?? d.createdAt).startsWith(year))
    .filter((d) => matches(q, d.title, d.number, d.note, d.tags?.join(' '), catMap.get(d.categoryId ?? '')?.name, d.memberIds.map((m) => memberName(members.get(m))).join(' '), d.issueDate, d.expiryDate))
    .sort((a, b) => sort === 'name' ? a.title.localeCompare(b.title, 'cs')
      : sort === 'expiry' ? (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999')
      : sort === 'issued' ? (b.issueDate ?? '').localeCompare(a.issueDate ?? '')
      : b.createdAt.localeCompare(a.createdAt)),
  [visible, folder, descendants, year, q, sort, catMap, members]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Rychlé nahrání: každý soubor = nový dokument v aktuální složce. */
  const quickUpload = async (files: FileList | null) => {
    const added = await upload(files);
    for (const f of added) {
      await createRecord<DocumentRecord>('documents', {
        title: f.name.replace(/\.[^.]+$/, ''), categoryId: folder && !folder.startsWith('_') ? folder : null, memberIds: [], attachments: [f.id], remindDays: 60,
      });
    }
    if (added.length) toast.show(`Vytvořeno dokumentů: ${added.length}`);
  };

  const subfolders = folder && !folder.startsWith('_') ? cats.filter((c) => c.parentId === folder) : [];
  const currentName = folder === ALL ? 'Všechny dokumenty' : folder === EXPIRING ? 'Brzy expirují' : folder === UNFILED ? 'Nezařazeno' : categoryPath(folder, catMap);

  const FolderButton = ({ id, name, color, count, depth = 0, icon }: { id: string; name: string; color?: string; count?: number; depth?: number; icon?: React.ReactNode }) => (
    <button type="button" onClick={() => setFolder(id)}
      className={clsx('flex h-9 w-full items-center gap-2 rounded-[8px] pr-2 text-left text-[14px] transition', folder === id ? 'bg-accent text-white' : 'hover:bg-fill-2')}
      style={{ paddingLeft: 8 + depth * 16 }}>
      {icon ?? <Folder size={16} style={{ color: folder === id ? undefined : color }} />}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {count ? <span className={clsx('text-[12px]', folder === id ? 'text-white/80' : 'text-tertiary')}>{count}</span> : null}
    </button>
  );

  return (
    <>
      <PageHeader title={label(navItem('documents'))}
        actions={<>
          <Button size="sm" icon={<Upload size={15} />} onClick={() => fileInput.current?.click()} disabled={busy} className="hidden sm:inline-flex">Nahrát</Button>
          <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setEditing({ categoryId: folder && !folder.startsWith('_') ? folder : null })}>Nový</Button>
        </>} />
      <input ref={fileInput} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={(e) => { quickUpload(e.target.files); e.target.value = ''; }} />

      <div className="lg:flex lg:gap-6">
        {/* Složky – desktop */}
        <aside className="hidden w-[250px] shrink-0 lg:block">
          <div className="sticky top-4 rounded-card bg-surface p-2 shadow-card">
            <FolderButton id={ALL} name="Všechny dokumenty" icon={<Layers size={16} />} count={visible.length} />
            <FolderButton id={EXPIRING} name="Brzy expirují" icon={<AlertTriangle size={16} className={folder === EXPIRING ? '' : 'text-warning'} />} count={expiringCount} />
            <div className="my-1.5 border-t border-separator" />
            {categoryTree(cats).map(({ cat, depth }) => <FolderButton key={cat.id} id={cat.id} name={cat.name} color={cat.color} depth={depth} count={counts.get(cat.id)} />)}
            {counts.get(UNFILED) ? <FolderButton id={UNFILED} name="Nezařazeno" count={counts.get(UNFILED)} /> : null}
            <button type="button" onClick={() => setManaging(true)} className="mt-1 flex h-9 w-full items-center gap-2 rounded-[8px] px-2 text-[14px] text-accent hover:bg-fill-2"><FolderPlus size={16} />Upravit složky</button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Složky – mobil/tablet */}
          <div className="mb-3 flex items-center gap-2 lg:hidden">
            <Select aria-label="Složka" value={folder} onChange={(e) => setFolder(e.target.value)} className="flex-1">
              <option value={ALL}>Všechny dokumenty ({visible.length})</option>
              <option value={EXPIRING}>⚠︎ Brzy expirují ({expiringCount})</option>
              {categoryTree(cats).map(({ cat, depth }) => <option key={cat.id} value={cat.id}>{'   '.repeat(depth) + cat.name} ({counts.get(cat.id) ?? 0})</option>)}
              {counts.get(UNFILED) ? <option value={UNFILED}>Nezařazeno</option> : null}
            </Select>
            <Button size="md" onClick={() => setManaging(true)} aria-label="Upravit složky"><FolderPlus size={18} /></Button>
          </div>

          <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived} placeholder="Hledat dokumenty"
            sortOptions={[{ value: 'created', label: 'Naposledy přidané' }, { value: 'name', label: 'Název' }, { value: 'issued', label: 'Datum vydání' }, { value: 'expiry', label: 'Platnost' }]}>
            <FilterSelect label="Rok" value={year} onChange={setYear}>
              <option value="">Všechny roky</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </FilterSelect>
            <span className="text-[13px] text-secondary">{currentName}</span>
          </ListToolbar>

          {subfolders.length > 0 && (
            <Group title="Podsložky">
              {subfolders.map((c) => <Row key={c.id} icon={<Folder size={18} style={{ color: c.color }} />} title={c.name} value={counts.get(c.id) ?? 0} onClick={() => setFolder(c.id)} />)}
            </Group>
          )}

          {all && list.length === 0 ? (
            <EmptyState icon={<FileText size={26} />} title={q || year ? 'Nic nenalezeno' : 'Žádné dokumenty'}
              text={q || year ? 'Zkuste jiný výraz nebo filtr.' : 'Přidejte dokument nebo rovnou nahrajte soubory – každý soubor se uloží jako dokument v této složce.'}
              action={<div className="flex gap-2"><Button onClick={() => fileInput.current?.click()} icon={<Upload size={16} />}>Nahrát soubory</Button><Button variant="primary" onClick={() => setEditing({ categoryId: folder && !folder.startsWith('_') ? folder : null })}>Nový dokument</Button></div>} />
          ) : list.length > 0 && (
            <Group>
              {list.map((d) => {
                const c = catMap.get(d.categoryId ?? '');
                return (
                  <Row key={d.id} onClick={() => nav(`/dokumenty/${d.id}`)}
                    icon={<span className="flex h-10 w-10 items-center justify-center rounded-[10px]" style={{ backgroundColor: (c?.color ?? '#8e8e93') + '1f', color: c?.color ?? '#8e8e93' }}><FileText size={20} /></span>}
                    title={<span className="flex items-center gap-2"><span className="truncate">{d.title}</span><ExpiryBadge doc={d} /></span>}
                    subtitle={<span className="flex items-center gap-1.5">{c && <Dot color={c.color} className="!h-2 !w-2" />}{[c?.name ?? 'Nezařazeno', d.expiryDate ? `platí do ${date(d.expiryDate)}` : d.issueDate ? date(d.issueDate) : date(d.createdAt)].join(' · ')}{d.attachments.length > 0 && <><Paperclip size={11} />{d.attachments.length}</>}</span>}
                    trailing={<span onClick={(e) => e.stopPropagation()} className="flex items-center">
                      <RecordMenu entity="documents" record={d} onEdit={() => setEditing(d)}
                        extra={[{ label: 'Přesunout', icon: <FolderInput size={16} />, onSelect: () => setMoving(d) }]} />
                      <ChevronRight size={18} className="text-tertiary" />
                    </span>}
                    chevron={false}
                  />
                );
              })}
            </Group>
          )}
        </div>
      </div>

      {editing && <DocumentForm initial={editing} onClose={() => setEditing(null)} onSaved={(id) => !editing.id && nav(`/dokumenty/${id}`)} />}
      {moving && <MoveSheet doc={moving} onClose={() => setMoving(null)} />}
      <CategoryManager scope="document" open={managing} onClose={() => setManaging(false)} />
    </>
  );
}
