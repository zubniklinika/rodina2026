import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Archive, Cloud, Home, ArchiveRestore, CalendarDays, ChevronLeft, Database, FolderTree, HardDrive, Info, Palette, Plus, SlidersHorizontal, Tag, Trash2, Type } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db, DB_NAME, SCHEMA_VERSION } from '../../db/db';
import { archiveRecord, deleteRecord, ENTITY_LABELS, garbageCollectFiles, recordLabel } from '../../db/repo';
import type { CategoryScope, CustomFieldDef, CustomFieldEntity, EntityName, EventRecord } from '../../db/types';
import { APP_VERSION, checkIntegrity, repairIntegrity, type IntegrityReport } from '../../lib/backup';
import { requestPersistence, storageInfo, type StorageInfo } from '../../lib/files';
import { bytes, date, dateTime, relativeDays } from '../../lib/format';
import { nextAnniversary } from '../../lib/finance';
import { uid } from '../../lib/id';
import { useSetting, type CustomFieldsSetting } from '../../lib/hooks';
import { Banner, Button, Field, Group, IconButton, IconTile, Input, KV, PageHeader, ProgressBar, Row, Segmented, Select, useConfirm, useToast } from '../../ui';
import { CategoryManager } from '../../components/CategoryManager';
import { EventForm } from '../../components/EventForm';
import { NAV } from '../../layout/nav';
import { BackupSection } from './BackupSection';
import { SyncSection } from './SyncSection';
import { useSyncStatus } from '../../sync/engine';
import { HomeSetting } from '../travel/HomeSetting';

const SECTIONS: Record<string, string> = {
  synchronizace: 'Synchronizace', zaloha: 'Záloha a obnovení', kategorie: 'Kategorie a složky', sekce: 'Názvy sekcí', pole: 'Vlastní pole', terminy: 'Termíny a události',
  archiv: 'Archiv', domov: 'Domov a cestování', aktivita: 'Historie aktivit', uloziste: 'Úložiště a integrita dat', vzhled: 'Vzhled', o: 'O aplikaci',
};

export default function SettingsPage() {
  const { section } = useParams();
  const nav = useNavigate();
  if (!section || !SECTIONS[section]) return <SettingsHome />;
  return (
    <>
      <PageHeader title={SECTIONS[section]} back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={() => nav('/nastaveni')}>Nastavení</Button>} />
      <div className="mx-auto max-w-3xl animate-fade">
        {section === 'synchronizace' && <SyncSection />}
        {section === 'zaloha' && <BackupSection />}
        {section === 'kategorie' && <CategoriesSection />}
        {section === 'sekce' && <SectionNames />}
        {section === 'pole' && <CustomFields />}
        {section === 'terminy' && <EventsSection />}
        {section === 'archiv' && <ArchiveSection />}
        {section === 'aktivita' && <ActivitySection />}
        {section === 'uloziste' && <StorageSection />}
        {section === 'vzhled' && <AppearanceSection />}
        {section === 'domov' && <HomeSetting />}
        {section === 'o' && <AboutSection />}
      </div>
    </>
  );
}

function SettingsHome() {
  const sync = useSyncStatus();
  const S = (key: string, color: string, Icon: typeof Info, subtitle?: string) => <Row to={`/nastaveni/${key}`} title={SECTIONS[key]} subtitle={subtitle} icon={<IconTile color={color}><Icon size={17} /></IconTile>} />;
  const syncSub = sync.phase === 'loading' ? undefined : sync.phase === 'off' ? 'Vypnuto' : sync.phase === 'error' ? sync.message : sync.phase === 'syncing' ? 'Probíhá…' : sync.lastAt ? `Naposledy ${dateTime(sync.lastAt)}` : 'Zapnuto';
  return (
    <>
      <PageHeader title="Nastavení" />
      <div className="mx-auto max-w-3xl">
        <Group title="Data">{S('synchronizace', '#007aff', Cloud, syncSub)}{S('zaloha', '#34c759', Database)}{S('uloziste', '#8e8e93', HardDrive)}{S('archiv', '#a2845e', Archive)}{S('aktivita', '#5856d6', Activity)}</Group>
        <Group title="Přizpůsobení">{S('kategorie', '#ff9500', FolderTree)}{S('pole', '#30b0c7', SlidersHorizontal)}{S('sekce', '#007aff', Type)}{S('terminy', '#ff2d55', CalendarDays)}{S('domov', '#34c759', Home)}{S('vzhled', '#af52de', Palette)}</Group>
        <Group>{S('o', '#8e8e93', Info)}</Group>
        <DangerZone />
      </div>
    </>
  );
}

function CategoriesSection() {
  const [open, setOpen] = useState<CategoryScope | null>(null);
  return (
    <>
      <Group footer="Kategorie lze přidávat, přejmenovávat, barevně odlišit, vnořovat (podkategorie) a mazat. Záznamy se při smazání kategorie nemažou.">
        <Row title="Kategorie financí" icon={<Tag size={18} className="text-success" />} onClick={() => setOpen('finance')} />
        <Row title="Kategorie majetku" icon={<Tag size={18} className="text-[#5856d6]" />} onClick={() => setOpen('asset')} />
        <Row title="Složky dokumentů" icon={<FolderTree size={18} className="text-warning" />} onClick={() => setOpen('document')} />
        <Row title="Kategorie účtenek" icon={<Tag size={18} className="text-[#ff9f0a]" />} onClick={() => setOpen('receipt')} />
      </Group>
      {open && <CategoryManager scope={open} open onClose={() => setOpen(null)} />}
    </>
  );
}

function SectionNames() {
  const [names, setNames] = useSetting<Record<string, string>>('sectionNames', {});
  const [draft, setDraft] = useState<Record<string, string>>(names);
  const toast = useToast();
  useEffect(() => setDraft(names), [JSON.stringify(names)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Group footer="Prázdné pole = výchozí název.">
        {NAV.map((n) => (
          <div key={n.key} className="flex items-center gap-3 px-4 py-2">
            <n.icon size={18} style={{ color: n.color }} />
            <Input value={draft[n.key] ?? ''} placeholder={n.label} onChange={(e) => setDraft({ ...draft, [n.key]: e.target.value })} maxLength={30} aria-label={n.label} />
          </div>
        ))}
      </Group>
      <div className="flex gap-2">
        <Button variant="primary" onClick={async () => { await setNames(draft); toast.show('Názvy uloženy'); }}>Uložit</Button>
        <Button onClick={async () => { await setNames({}); toast.show('Obnoveny výchozí názvy'); }}>Obnovit výchozí</Button>
      </div>
    </>
  );
}

const CF_ENTITIES: Record<CustomFieldEntity, string> = { transactions: 'Finanční záznamy', assets: 'Majetek', documents: 'Dokumenty', members: 'Členové rodiny', trips: 'Cesty' };

function CustomFields() {
  const [all, setAll] = useSetting<CustomFieldsSetting>('customFields', {});
  const [entity, setEntity] = useState<CustomFieldEntity>('assets');
  const [label, setLabel] = useState('');
  const [type, setType] = useState<CustomFieldDef['type']>('text');
  const confirm = useConfirm();
  const defs = all[entity] ?? [];
  const add = async () => {
    if (!label.trim()) return;
    await setAll({ ...all, [entity]: [...defs, { id: uid().slice(0, 8), label: label.trim(), type }] });
    setLabel('');
  };
  const rename = async (d: CustomFieldDef, l: string) => setAll({ ...all, [entity]: defs.map((x) => (x.id === d.id ? { ...x, label: l } : x)) });
  const remove = async (d: CustomFieldDef) => {
    if (await confirm({ title: `Odstranit pole „${d.label}“?`, message: 'Pole se skryje ve formulářích. Uložené hodnoty v záznamech zůstanou zachovány.', confirmLabel: 'Odstranit', destructive: true }))
      await setAll({ ...all, [entity]: defs.filter((x) => x.id !== d.id) });
  };
  return (
    <>
      <Select value={entity} onChange={(e) => setEntity(e.target.value as CustomFieldEntity)} className="mb-4" aria-label="Typ záznamu">
        {Object.entries(CF_ENTITIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </Select>
      <Group title={`Pole – ${CF_ENTITIES[entity]}`}>
        {defs.map((d) => (
          <div key={d.id} className="flex items-center gap-2 px-4 py-2">
            <Input defaultValue={d.label} onBlur={(e) => e.target.value.trim() && e.target.value !== d.label && rename(d, e.target.value.trim())} aria-label="Název pole" />
            <span className="w-16 shrink-0 text-[13px] text-secondary">{d.type === 'text' ? 'text' : d.type === 'number' ? 'číslo' : 'datum'}</span>
            <IconButton label="Odstranit" className="text-danger" onClick={() => remove(d)}><Trash2 size={16} /></IconButton>
          </div>
        ))}
        {!defs.length && <Row title="Zatím žádná vlastní pole" muted />}
      </Group>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Field label="Nové pole" className="min-w-[180px] flex-1"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="např. SPZ, Číslo pojistky" /></Field>
        <Field label="Typ"><Select value={type} onChange={(e) => setType(e.target.value as CustomFieldDef['type'])}><option value="text">Text</option><option value="number">Číslo</option><option value="date">Datum</option></Select></Field>
        <Button type="submit" variant="primary" icon={<Plus size={16} />} disabled={!label.trim()}>Přidat</Button>
      </form>
    </>
  );
}

function EventsSection() {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? [];
  const members = useLiveQuery(() => db.members.toArray(), []) ?? [];
  const [editing, setEditing] = useState<Partial<EventRecord> | null>(null);
  const sorted = [...events].filter((e) => !e.archived).map((e) => ({ e, next: e.yearly ? nextAnniversary(e.date).date : e.date })).sort((a, b) => a.next.localeCompare(b.next));
  return (
    <>
      <Button variant="primary" icon={<Plus size={16} />} className="mb-4" onClick={() => setEditing({})}>Nový termín</Button>
      <Group footer="Narozeniny se zobrazují automaticky z profilů členů. Konce platnosti dokumentů a odjezdy na cesty se zobrazují na přehledu.">
        {sorted.map(({ e, next }) => {
          const m = members.find((x) => x.id === e.memberId);
          return <Row key={e.id} title={e.title} subtitle={[date(next), e.yearly ? 'každý rok' : null, m ? `${m.firstName} ${m.lastName}` : null].filter(Boolean).join(' · ')} value={relativeDays(next)} onClick={() => setEditing(e)} />;
        })}
        {!sorted.length && <Row title="Žádné termíny" muted />}
      </Group>
      {editing && <EventForm open initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const ARCHIVE_TABLES: EntityName[] = ['members', 'transactions', 'recurring', 'accounts', 'liabilities', 'assets', 'documents', 'trips', 'events', 'inbox'];

function ArchiveSection() {
  const items = useLiveQuery(async () => {
    const out: { entity: EntityName; rec: { id: string; archived: 0 | 1; updatedAt: string } & Record<string, unknown> }[] = [];
    for (const t of ARCHIVE_TABLES) (await db.table(t).filter((r) => r.archived === 1).toArray()).forEach((rec) => out.push({ entity: t, rec }));
    return out.sort((a, b) => b.rec.updatedAt.localeCompare(a.rec.updatedAt));
  }, []);
  const confirm = useConfirm();
  const toast = useToast();
  return (
    <Group footer="Archivované záznamy se nezobrazují v přehledech, ale zůstávají v databázi i v zálohách.">
      {items?.map(({ entity, rec }) => (
        <Row key={entity + rec.id} title={recordLabel(rec)} subtitle={`${ENTITY_LABELS[entity]} · archivováno ${dateTime(rec.updatedAt)}`}
          trailing={<span className="flex">
            <IconButton label="Obnovit" onClick={async () => { await archiveRecord(entity, rec.id, false); toast.show('Obnoveno'); }}><ArchiveRestore size={17} /></IconButton>
            <IconButton label="Trvale smazat" className="text-danger" onClick={async () => {
              if (await confirm({ title: 'Trvale smazat?', message: `„${recordLabel(rec)}“ bude nevratně odstraněn.`, confirmLabel: 'Smazat', destructive: true })) { await deleteRecord(entity, rec.id); toast.show('Smazáno'); }
            }}><Trash2 size={17} /></IconButton>
          </span>} />
      ))}
      {items && !items.length && <Row title="Archiv je prázdný" muted />}
    </Group>
  );
}

const ACTIONS: Record<string, string> = { create: 'Přidáno', update: 'Upraveno', delete: 'Smazáno', archive: 'Archivováno', restore: 'Obnoveno', duplicate: 'Duplikováno', import: 'Import zálohy', export: 'Export zálohy' };

function ActivitySection() {
  const [limit, setLimit] = useState(50);
  const items = useLiveQuery(() => db.activity.orderBy('id').reverse().limit(limit).toArray(), [limit]) ?? [];
  return (
    <>
      <Group>
        {items.map((a) => <Row key={a.id} title={a.label} subtitle={`${ACTIONS[a.action]} · ${ENTITY_LABELS[a.entity as EntityName] ?? 'Záloha'} · ${dateTime(a.ts)}`} />)}
        {!items.length && <Row title="Zatím žádná aktivita" muted />}
      </Group>
      {items.length === limit && <Button block onClick={() => setLimit(limit + 100)}>Načíst další</Button>}
    </>
  );
}

function StorageSection() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [report, setReport] = useState<IntegrityReport | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const fileStats = useLiveQuery(async () => { const f = await db.files.toArray(); return { count: f.length, size: f.reduce((s, x) => s + x.size, 0) }; }, []);
  const refresh = () => storageInfo().then(setInfo);
  useEffect(() => { refresh(); }, []);

  const check = async () => {
    setBusy(true);
    try { setReport(await checkIntegrity(true)); } finally { setBusy(false); }
  };
  const repair = async () => {
    if (!report) return;
    await repairIntegrity(report);
    const n = await garbageCollectFiles();
    toast.show(`Opraveno. Odstraněno nepoužívaných souborů: ${n}`);
    await check();
    refresh();
  };

  return (
    <>
      <Group title="Úložiště zařízení">
        {info?.supported ? (
          <>
            <div className="px-4 py-3">
              <ProgressBar value={info.quota ? info.usage / info.quota : 0} color={info.quota && info.usage / info.quota > 0.8 ? 'var(--ds-red)' : undefined} />
              <p className="mt-2 text-[14px] text-secondary">Využito {bytes(info.usage)} z dostupných {bytes(info.quota)}</p>
            </div>
            <KV label="Přílohy">{fileStats ? `${fileStats.count} souborů · ${bytes(fileStats.size)}` : '…'}</KV>
            <KV label="Trvalé úložiště">{info.persisted ? 'Ano' : 'Ne'}</KV>
            {!info.persisted && <Row title="Požádat o trvalé úložiště" subtitle="Prohlížeč pak data nesmaže při nedostatku místa" onClick={async () => { const ok = await requestPersistence(); toast.show(ok ? 'Trvalé úložiště povoleno' : 'Prohlížeč žádost zamítl – přidejte aplikaci na plochu', ok ? 'success' : 'warning'); refresh(); }} />}
          </>
        ) : <Row title="Prohlížeč nepodporuje zjištění kapacity" muted />}
      </Group>
      <Banner tone="info">Safari může smazat data webových stránek, které nebyly 7 dní otevřeny. <b>Přidejte RODINU na plochu</b> (Sdílet → Přidat na plochu) – nainstalovaná aplikace toto omezení nemá. Přesto pravidelně zálohujte.</Banner>

      <Group title="Kontrola integrity dat" className="mt-6">
        <div className="space-y-3 px-4 py-3">
          <Button block onClick={check} disabled={busy}>{busy ? 'Kontroluji…' : 'Zkontrolovat databázi a soubory'}</Button>
          {report && (
            <>
              {report.ok ? <Banner tone="success">Databáze je v pořádku ({dateTime(report.checkedAt)}).</Banner> : <Banner tone="warning">Nalezeny problémy – lze je bezpečně opravit.</Banner>}
              <div className="text-[14px] text-secondary">
                <p>Soubory bez obsahu: {report.missingFileData.length}</p>
                <p>Osiřelá data souborů: {report.orphanFileData.length}</p>
                <p>Odkazy na chybějící soubory: {report.missingReferencedFiles.length}</p>
                <p>Nepoužívané soubory: {report.unreferencedFiles.length}</p>
                <p>Neplatné odkazy na kategorie / členy: {report.brokenCategoryRefs} / {report.brokenMemberRefs}</p>
                <p>Poškozené soubory (kontrolní součet): {report.checksumMismatch.length}</p>
              </div>
              {(!report.ok || report.unreferencedFiles.length > 0) && <Button variant="tinted" block onClick={repair}>Opravit a uklidit</Button>}
            </>
          )}
        </div>
      </Group>
    </>
  );
}

function AppearanceSection() {
  const [theme, setTheme] = useSetting<'system' | 'light' | 'dark'>('theme', 'system');
  return (
    <Group title="Motiv">
      <div className="px-4 py-3">
        <Segmented className="w-full" value={theme} onChange={setTheme} options={[{ value: 'system', label: 'Automaticky' }, { value: 'light', label: 'Světlý' }, { value: 'dark', label: 'Tmavý' }]} />
      </div>
    </Group>
  );
}

function AboutSection() {
  return (
    <>
      <Group>
        <KV label="Aplikace">RODINA</KV>
        <KV label="Verze">{APP_VERSION}</KV>
        <KV label="Verze databáze">{SCHEMA_VERSION}</KV>
        <KV label="Databáze">IndexedDB „{DB_NAME}“ v tomto zařízení</KV>
        <KV label="Režim">{window.matchMedia('(display-mode: standalone)').matches ? 'Nainstalovaná aplikace' : 'Prohlížeč'}</KV>
      </Group>
      <Banner>Data jsou uložena v zařízení. Pokud zapnete synchronizaci, odcházejí na server jen zašifrovaná – heslo ani šifrovací klíč zařízení neopouštějí. Bez synchronizace aplikace data nikam neposílá.</Banner>
    </>
  );
}

function DangerZone() {
  const confirm = useConfirm();
  const nav = useNavigate();
  return (
    <Group title="Nebezpečná zóna" footer="Smaže veškerá data v tomto zařízení. Před smazáním si vytvořte zálohu.">
      <Row title={<span className="text-danger">Smazat všechna data</span>} chevron={false} onClick={async () => {
        if (!(await confirm({ title: 'Smazat všechna data?', message: 'Nevratně odstraní všechny záznamy, dokumenty a přílohy z tohoto zařízení.', confirmLabel: 'Smazat vše', destructive: true, requireText: 'SMAZAT' }))) return;
        await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });
        const { defaultCategories } = await import('../../db/seed');
        await db.categories.bulkAdd(defaultCategories());
        sessionStorage.clear();
        nav('/');
      }} />
    </Group>
  );
}
