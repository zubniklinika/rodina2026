import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Download, ExternalLink, File as FileIcon, FileImage, FileText, MoreHorizontal, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { db } from '../db/db';
import type { FileMeta, ID } from '../db/types';
import { ACCEPT_ATTR, addFiles, downloadFile, isImage, openFile, renameFile } from '../lib/files';
import { bytes, date } from '../lib/format';
import { useFileUrl } from '../lib/hooks';
import { Button, IconButton, Menu, useConfirm, usePrompt, useToast } from '../ui';
import { clsx } from 'clsx';

function useFileMetas(ids: ID[]): (FileMeta | undefined)[] {
  return useLiveQuery(() => db.files.bulkGet(ids), [ids.join(',')]) ?? [];
}

export function FileThumb({ meta, size = 40 }: { meta: FileMeta; size?: number }) {
  const url = useFileUrl(isImage(meta) ? meta.id : null);
  if (url) return <img src={url} alt="" className="shrink-0 rounded-[8px] object-cover" style={{ width: size, height: size }} />;
  const Icon = meta.type === 'application/pdf' ? FileText : meta.type.startsWith('image/') ? FileImage : FileIcon;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[8px] bg-fill text-secondary" style={{ width: size, height: size }}>
      <Icon size={size * 0.5} />
    </span>
  );
}

/** Hook pro nahrávání souborů s hlášením chyb. */
export function useUploader() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | File[] | null): Promise<FileMeta[]> => {
    if (!files || !files.length) return [];
    setBusy(true);
    try {
      const { added, errors } = await addFiles(files);
      errors.forEach((e) => toast.show(e, 'error'));
      if (added.length) toast.show(added.length === 1 ? 'Soubor byl uložen' : `Uloženo ${added.length} souborů`);
      return added;
    } finally {
      setBusy(false);
    }
  };
  return { upload, busy };
}

export interface AttachmentsProps {
  ids: ID[];
  onChange: (ids: ID[]) => void | Promise<void>;
  title?: string;
  emptyText?: string;
  compact?: boolean;
}

/** Správa příloh – nahrání, zobrazení, přejmenování, stažení a odebrání. */
export function Attachments({ ids, onChange, title = 'Přílohy', emptyText = 'Zatím žádné přílohy', compact }: AttachmentsProps) {
  const metas = useFileMetas(ids);
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const { upload, busy } = useUploader();
  const confirm = useConfirm();
  const toast = useToast();
  const prompt = usePrompt();
  const [drag, setDrag] = useState(false);

  const add = async (files: FileList | File[] | null) => {
    const added = await upload(files);
    if (added.length) await onChange([...ids, ...added.map((a) => a.id)]);
  };

  const remove = async (m: FileMeta) => {
    if (await confirm({ title: 'Odebrat přílohu?', message: `„${m.name}“ bude odebrána z tohoto záznamu.`, confirmLabel: 'Odebrat', destructive: true })) {
      await onChange(ids.filter((x) => x !== m.id));
    }
  };

  const rename = async (m: FileMeta) => {
    const name = await prompt({ title: 'Přejmenovat soubor', defaultValue: m.name });
    if (name) { await renameFile(m.id, name); toast.show('Přejmenováno'); }
  };

  const open = (m: FileMeta) => openFile(m.id, ids).catch((e) => toast.show(e.message, 'error'));

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
      className={clsx('rounded-card transition', drag && 'ring-2 ring-accent')}
    >
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h3 className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-secondary"><Paperclip size={13} />{title} {ids.length > 0 && <span className="font-normal">({ids.length})</span>}</h3>
        <div className="flex gap-1">
          <IconButton label="Vyfotit" onClick={() => camera.current?.click()} className="sm:hidden"><Camera size={18} /></IconButton>
          <Button size="sm" variant="tinted" icon={<Plus size={15} />} onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Ukládám…' : 'Přidat'}</Button>
        </div>
      </div>
      <input ref={input} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
        {ids.length === 0 && (
          <button type="button" onClick={() => input.current?.click()} className={clsx('w-full px-4 text-center text-[14px] text-tertiary hover:bg-fill-2', compact ? 'py-3' : 'py-6')}>
            {emptyText} · přetáhněte soubory sem nebo klepněte
          </button>
        )}
        {metas.map((m, i) => m ? (
          <div key={m.id} className="flex items-center gap-3 px-3 py-2">
            <button type="button" onClick={() => open(m)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <FileThumb meta={m} />
              <span className="min-w-0">
                <span className="block truncate text-[15px]">{m.name}</span>
                <span className="block text-[12px] text-secondary">{bytes(m.size)} · {date(m.createdAt)}</span>
              </span>
            </button>
            <Menu
              trigger={(p) => <IconButton label="Možnosti souboru" {...p}><MoreHorizontal size={18} /></IconButton>}
              items={[
                { label: 'Otevřít', icon: <ExternalLink size={16} />, onSelect: () => open(m) },
                { label: 'Stáhnout', icon: <Download size={16} />, onSelect: () => downloadFile(m.id) },
                { label: 'Přejmenovat', icon: <Pencil size={16} />, onSelect: () => rename(m) },
                { label: 'Odebrat', icon: <Trash2 size={16} />, destructive: true, onSelect: () => remove(m) },
              ]}
            />
          </div>
        ) : (
          <div key={ids[i]} className="flex items-center justify-between px-4 py-2 text-[14px] text-danger">
            Soubor chybí
            <Button size="sm" variant="plain" onClick={() => onChange(ids.filter((x) => x !== ids[i]))}>Odebrat odkaz</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function PhotoTile({ id, onOpen, onRemove }: { id: ID; onOpen: () => void; onRemove: () => void }) {
  const url = useFileUrl(id);
  return (
    <div className="group relative aspect-square overflow-hidden rounded-[10px] bg-fill">
      {url && <button type="button" onClick={onOpen} className="h-full w-full"><img src={url} alt="" className="h-full w-full object-cover transition group-hover:scale-[1.02]" loading="lazy" /></button>}
      <button type="button" aria-label="Odebrat fotografii" onClick={onRemove} className="absolute right-1 top-1 rounded-full bg-black/50 p-1 text-white opacity-80 transition hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        <Trash2 size={14} />
      </button>
    </div>
  );
}

/** Galerie fotografií. */
export function Photos({ ids, onChange, title = 'Fotografie' }: { ids: ID[]; onChange: (ids: ID[]) => void | Promise<void>; title?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { upload, busy } = useUploader();
  const confirm = useConfirm();
  const add = async (files: FileList | null) => {
    const imgs = Array.from(files ?? []).filter((f) => f.type.startsWith('image/'));
    const added = await upload(imgs);
    if (added.length) await onChange([...ids, ...added.map((a) => a.id)]);
  };
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h3 className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{title} {ids.length > 0 && <span className="font-normal">({ids.length})</span>}</h3>
        <Button size="sm" variant="tinted" icon={<Camera size={15} />} onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Ukládám…' : 'Přidat'}</Button>
      </div>
      <input ref={input} type="file" multiple accept="image/*" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {ids.length === 0 ? (
        <button type="button" onClick={() => input.current?.click()} className="w-full rounded-card bg-surface px-4 py-6 text-center text-[14px] text-tertiary shadow-card hover:bg-fill-2">Zatím žádné fotografie</button>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {ids.map((id) => (
            <PhotoTile key={id} id={id} onOpen={() => openFile(id, ids)} onRemove={async () => {
              if (await confirm({ title: 'Odebrat fotografii?', confirmLabel: 'Odebrat', destructive: true })) await onChange(ids.filter((x) => x !== id));
            }} />
          ))}
        </div>
      )}
    </div>
  );
}
