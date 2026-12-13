import { clsx } from 'clsx';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Paperclip, Receipt as ReceiptIcon, ShieldCheck, Tag } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import type { Receipt, ReceiptFolder } from '../../db/types';
import { date, matches, money, MONTHS, MONTHS_SHORT, plural as pluralWord } from '../../lib/format';

const plural = (n: number, a: string, b: string, c: string) => `${n} ${pluralWord(n, a, b, c)}`;
import { useCategoryMap, useLocalState, useMemberMap } from '../../lib/hooks';
import { Card, EmptyState, Group, PageHeader, ProgressBar, Row, SectionTitle, Segmented, Stat } from '../../ui';
import { SpendingChart, StructureChart } from '../../components/charts';
import { CategoryManager } from '../../components/CategoryManager';
import { memberName } from '../../components/pickers';
import { FilterSelect, ListToolbar, RecordMenu } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { NAV_RECEIPTS } from '../../layout/nav';
import { AddReceiptMenu, type Prefill } from './AddReceipt';
import { ReceiptForm } from './ReceiptForm';
import { splitByCategory } from './parse';
import { CatIcon, FOLDERS, PAYMENT_LABEL, shopName, WARRANTY_SOON, warrantyLeft, warrantyState, WarrantyBadge } from './shared';
import { MigrateFromDocuments } from './migrate';

type Tab = 'prehled' | 'seznam' | 'zaruky' | 'statistiky';
const TABS: { value: Tab; label: string }[] = [
  { value: 'prehled', label: 'Přehled' }, { value: 'seznam', label: 'Účtenky' }, { value: 'zaruky', label: 'Záruky' }, { value: 'statistiky', label: 'Statistiky' },
];

const czk = (rs: Receipt[]) => rs.filter((r) => r.currency === 'CZK').reduce((s, r) => s + r.amount, 0);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const monthTitle = (ym: string) => `${cap(MONTHS[Number(ym.slice(5, 7)) - 1])} ${ym.slice(0, 4)}`;
const shortDate = (d: string) => date(d, { day: 'numeric', month: 'numeric' });

export default function ReceiptsPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  // ?new=1 (rychlé přidání z Přehledu) otevře nabídku přidání
  const [autoOpen] = useState(() => params.get('new') === '1');
  useEffect(() => { if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const folder = (params.get('slozka') ?? '') as ReceiptFolder | '';
  const tab = (TABS.find((t) => t.value === params.get('tab'))?.value ?? 'prehled') as Tab;
  const setParam = (k: string, v: string) => { if (v) params.set(k, v); else params.delete(k); setParams(params, { replace: true }); };

  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const [managing, setManaging] = useState(false);
  const all = useLiveQuery(() => db.receipts.toArray(), []);
  const active = useMemo(() => (all ?? []).filter((r) => !r.archived), [all]);
  const inFolder = useMemo(() => active.filter((r) => !folder || r.folder === folder), [active, folder]);
  const openNew = (p: Prefill) => setPrefill(p);

  return (
    <>
      <PageHeader title={label(NAV_RECEIPTS)} actions={<AddReceiptMenu folder={folder || 'private'} onReady={openNew} compact autoOpen={autoOpen} />} />

      <MigrateFromDocuments />

      {/* Složky */}
      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {FOLDERS.map((f) => {
          const rs = active.filter((r) => !f.key || r.folder === f.key);
          const on = folder === f.key;
          const Icon = f.icon;
          return (
            <button key={f.label} type="button" onClick={() => setParam('slozka', f.key)} aria-pressed={on}
              className={clsx('min-w-0 rounded-card bg-surface p-3 text-left shadow-card transition sm:p-4', on ? 'ring-2' : 'hover:opacity-90')}
              style={on ? { ['--tw-ring-color' as string]: f.color } : undefined}>
              <span className="mb-2 flex h-8 w-8 items-center justify-center rounded-full text-white" style={{ backgroundColor: f.color }}><Icon size={17} /></span>
              <span className="block truncate text-[15px] font-semibold">{f.label}</span>
              <span className="block truncate text-[12px] text-secondary sm:text-[13px]">{plural(rs.length, 'účtenka', 'účtenky', 'účtenek')}</span>
              <span className="tabular mt-0.5 block truncate text-[14px] font-semibold sm:text-[16px]">{money(czk(rs))}</span>
            </button>
          );
        })}
      </div>

      <Segmented value={tab} onChange={(t) => setParam('tab', t === 'prehled' ? '' : t)} options={TABS} className="mb-4 w-full sm:w-auto" />

      {all && active.length === 0 && tab !== 'seznam' ? (
        <EmptyState icon={<ReceiptIcon size={26} />} title="Zatím žádné účtenky"
          text="Vyfoťte účtenku, nahrajte fakturu nebo vložte potvrzení objednávky z e-mailu. Obchod, datum, částku i položky přečtu a roztřídím do kategorií – vše jen v tomto zařízení."
          action={<AddReceiptMenu folder={folder || 'private'} onReady={openNew} />} />
      ) : tab === 'prehled' ? (
        <Overview list={inFolder} onTab={(t) => setParam('tab', t)} />
      ) : tab === 'seznam' ? (
        <ListTab all={all ?? []} folder={folder} onEdit={setEditing} onManage={() => setManaging(true)} />
      ) : tab === 'zaruky' ? (
        <Warranties list={inFolder} />
      ) : (
        <Stats list={inFolder} onCategory={(id, y) => { params.set('tab', 'seznam'); params.set('kat', id); params.set('rok', y); setParams(params, { replace: true }); }} />
      )}

      {prefill && <ReceiptForm initial={prefill.initial} notice={prefill.notice} onClose={() => setPrefill(null)} onSaved={(id) => nav(`/uctenky/${id}`)} />}
      {editing && <ReceiptForm initial={editing} onClose={() => setEditing(null)} />}
      <CategoryManager scope="receipt" open={managing} onClose={() => setManaging(false)} />
    </>
  );
}

function ReceiptRow({ r, onEdit, showDate = true }: { r: Receipt; onEdit?: (r: Receipt) => void; showDate?: boolean }) {
  const nav = useNavigate();
  const cats = useCategoryMap('receipt');
  const members = useMemberMap();
  const cat = cats.get(r.categoryId ?? '');
  const w = warrantyState(r);
  return (
    <Row onClick={() => nav(`/uctenky/${r.id}`)} icon={<CatIcon cat={cat} />}
      title={<span className="flex items-center gap-2"><span className="truncate">{shopName(r.title)}</span><WarrantyBadge r={r} /></span>}
      subtitle={<span className="flex min-w-0 items-center gap-1">
        {r.attachments.length > 0 && <Paperclip size={11} className="shrink-0" />}
        <span className="truncate">{[showDate && shortDate(r.date), r.description || cat?.name, r.paymentMethod && PAYMENT_LABEL[r.paymentMethod], r.memberId && memberName(members.get(r.memberId))].filter(Boolean).join(' · ')}</span>
      </span>}
      trailing={<span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <span className="text-right">
          <span className="tabular block whitespace-nowrap text-[15px] font-medium">{money(r.amount, r.currency)}</span>
          {(w === 'ok' || w === 'soon') && <span className="flex items-center justify-end gap-0.5 text-[11px] text-success"><ShieldCheck size={11} />záruka</span>}
        </span>
        {onEdit && <RecordMenu entity="receipts" record={r} onEdit={() => onEdit(r)} />}
        <ChevronRight size={18} className="text-tertiary" />
      </span>}
      chevron={false} />
  );
}

function Overview({ list, onTab }: { list: Receipt[]; onTab: (t: Tab) => void }) {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = list.filter((r) => r.date.startsWith(ym));
  const pay = Object.entries(month.filter((r) => r.currency === 'CZK').reduce<Record<string, number>>((a, r) => ((a[r.paymentMethod ?? 'none'] = (a[r.paymentMethod ?? 'none'] ?? 0) + r.amount), a), {})).sort((a, b) => b[1] - a[1]);
  const valid = list.filter((r) => ['ok', 'soon'].includes(warrantyState(r) ?? ''));
  const soon = list.filter((r) => warrantyState(r) === 'soon').sort((a, b) => a.warrantyUntil!.localeCompare(b.warrantyUntil!));
  const recent = [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return (
    <>
      <Card className="mb-6">
        <h2 className="text-[20px] font-semibold tracking-tight">{monthTitle(ym)}</h2>
        <p className="text-[14px] text-secondary">Utraceno podle účtenek</p>
        <p className="tabular mt-2 text-[40px] font-bold leading-none tracking-tight">{money(czk(month))}</p>
        {pay.length > 0 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-secondary">{pay.map(([k, v]) => <span key={k}>{PAYMENT_LABEL[k as keyof typeof PAYMENT_LABEL] ?? 'Neuvedeno'} {money(v)}</span>)}</p>}
        <div className="my-4 h-px bg-separator" />
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Účtenek" value={month.length} />
          <button type="button" className="text-left" onClick={() => onTab('zaruky')}><Stat label="V záruce" value={<span className="text-accent">{valid.length}</span>} /></button>
          <button type="button" className="text-left" onClick={() => onTab('seznam')}><Stat label="Celkem" value={list.length} /></button>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
        <Group title="Poslední účtenky" action={<button type="button" className="text-[14px] text-accent" onClick={() => onTab('seznam')}>Zobrazit vše</button>}>
          {recent.length ? recent.map((r) => <ReceiptRow key={r.id} r={r} />) : <p className="px-4 py-6 text-center text-[14px] text-secondary">Zatím žádné účtenky.</p>}
        </Group>
        <Group title="Brzy končí záruka" footer={`V příštích ${WARRANTY_SOON} dnech`} action={<button type="button" className="text-[14px] text-accent" onClick={() => onTab('zaruky')}>Všechny</button>}>
          {soon.length ? soon.slice(0, 6).map((r) => (
            <Row key={r.id} to={`/uctenky/${r.id}`} icon={<ShieldCheck size={20} className="text-warning" />} title={shopName(r.title)}
              subtitle={<span className="text-warning">{warrantyLeft(r.warrantyUntil!)}</span>} value={date(r.warrantyUntil)} />
          )) : <p className="px-4 py-6 text-center text-[14px] text-secondary">Žádná záruka v nejbližších dvou měsících nekončí.</p>}
        </Group>
      </div>
    </>
  );
}

function ListTab({ all, folder, onEdit, onManage }: { all: Receipt[]; folder: ReceiptFolder | ''; onEdit: (r: Receipt) => void; onManage: () => void }) {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useLocalState('receipts.q', '');
  const [sort, setSort] = useLocalState('receipts.sort', 'date');
  const [archived, setArchived] = useState(false);
  const cats = useCategoryMap('receipt');
  const members = useMemberMap();
  const cat = params.get('kat') ?? '';
  const year = params.get('rok') ?? '';
  const member = params.get('clen') ?? '';
  const warranty = params.get('zaruka') === '1';
  const set = (k: string, v: string) => { if (v) params.set(k, v); else params.delete(k); setParams(params, { replace: true }); };

  const base = all.filter((r) => (archived ? r.archived : !r.archived) && (!folder || r.folder === folder));
  const years = [...new Set(base.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const list = base
    .filter((r) => !cat || r.categoryId === cat || r.items.some((i) => i.categoryId === cat))
    .filter((r) => !year || r.date.startsWith(year))
    .filter((r) => !member || r.memberId === member)
    .filter((r) => !warranty || ['ok', 'soon'].includes(warrantyState(r) ?? ''))
    .filter((r) => matches(q, r.title, r.description, r.invoiceNumber, r.note, r.ico, cats.get(r.categoryId ?? '')?.name, r.items.map((i) => i.name).join(' '), String(r.amount)))
    .sort((a, b) => sort === 'amount' ? b.amount - a.amount : sort === 'name' ? a.title.localeCompare(b.title, 'cs') : b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const filtered = !!(q || cat || year || member || warranty);

  const groups = new Map<string, Receipt[]>();
  if (sort === 'date') for (const r of list) groups.set(r.date.slice(0, 7), [...(groups.get(r.date.slice(0, 7)) ?? []), r]);

  return (
    <>
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived} placeholder="Hledat obchod, zboží, číslo dokladu"
        sortOptions={[{ value: 'date', label: 'Datum' }, { value: 'amount', label: 'Částka' }, { value: 'name', label: 'Obchod' }]}>
        <FilterSelect label="Kategorie" value={cat} onChange={(v) => set('kat', v)}>
          <option value="">Všechny kategorie</option>
          {[...cats.values()].filter((c) => !c.archived).sort((a, b) => a.order - b.order).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </FilterSelect>
        <FilterSelect label="Člen rodiny" value={member} onChange={(v) => set('clen', v)}>
          <option value="">Všichni</option>
          {[...members.values()].filter((m) => !m.archived).map((m) => <option key={m.id} value={m.id}>{memberName(m)}</option>)}
        </FilterSelect>
        <FilterSelect label="Rok" value={year} onChange={(v) => set('rok', v)}>
          <option value="">Všechny roky</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </FilterSelect>
        <button type="button" aria-pressed={warranty} onClick={() => set('zaruka', warranty ? '' : '1')}
          className={clsx('flex h-8 items-center gap-1 rounded-full px-3 text-[13px]', warranty ? 'bg-accent-soft text-accent' : 'bg-fill text-secondary')}><ShieldCheck size={14} />Se zárukou</button>
        <button type="button" onClick={onManage} className="flex h-8 items-center gap-1 rounded-full bg-fill px-3 text-[13px] text-secondary"><Tag size={14} />Kategorie</button>
      </ListToolbar>
      {filtered && list.length > 0 && <p className="mb-3 px-1 text-[14px] text-secondary">Nalezeno {plural(list.length, 'účtenka', 'účtenky', 'účtenek')} za {money(czk(list))}</p>}
      {list.length === 0 ? (
        <EmptyState icon={<ReceiptIcon size={26} />} title={filtered ? 'Nic nenalezeno' : archived ? 'Archiv je prázdný' : 'Žádné účtenky'} text={filtered ? 'Zkuste jiný výraz nebo filtr.' : undefined} />
      ) : sort === 'date' ? (
        [...groups.entries()].map(([ym, rs]) => (
          <Group key={ym} title={monthTitle(ym)} action={<span className="tabular text-[13px] font-medium text-secondary">{money(czk(rs))}</span>}>
            {rs.map((r) => <ReceiptRow key={r.id} r={r} onEdit={onEdit} />)}
          </Group>
        ))
      ) : (
        <Group>{list.map((r) => <ReceiptRow key={r.id} r={r} onEdit={onEdit} />)}</Group>
      )}
    </>
  );
}

function Warranties({ list }: { list: Receipt[] }) {
  const nav = useNavigate();
  const cats = useCategoryMap('receipt');
  const [w, setW] = useState<'ok' | 'soon' | 'expired'>('ok');
  const withW = list.filter((r) => r.warrantyUntil);
  const groups = {
    ok: withW.filter((r) => ['ok', 'soon'].includes(warrantyState(r)!)).sort((a, b) => a.warrantyUntil!.localeCompare(b.warrantyUntil!)),
    soon: withW.filter((r) => warrantyState(r) === 'soon').sort((a, b) => a.warrantyUntil!.localeCompare(b.warrantyUntil!)),
    expired: withW.filter((r) => warrantyState(r) === 'expired').sort((a, b) => b.warrantyUntil!.localeCompare(a.warrantyUntil!)),
  };
  const shown = groups[w];
  return (
    <>
      <Segmented value={w} onChange={setW} className="mb-2 w-full" options={[
        { value: 'ok', label: <>Platné <span className="text-tertiary">{groups.ok.length}</span></> },
        { value: 'soon', label: <>Končí brzy <span className="text-tertiary">{groups.soon.length}</span></> },
        { value: 'expired', label: <>Prošlé <span className="text-tertiary">{groups.expired.length}</span></> },
      ]} />
      <p className="mb-3 px-1 text-[13px] text-secondary">{w === 'expired' ? 'Nejdříve ty, které skončily naposledy' : 'Seřazeno podle toho, co končí nejdřív'}</p>
      {shown.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={26} />} title={w === 'expired' ? 'Žádná záruka zatím neskončila' : w === 'soon' ? 'Nic nekončí' : 'Žádné platné záruky'}
          text="Záruku vyplníte u účtenky v poli „Záruka do“ (u elektroniky a nábytku se navrhne sama: 2 roky)." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {shown.map((r) => {
            const start = new Date(r.date).getTime(), end = new Date(r.warrantyUntil!).getTime();
            const used = Math.min(1, Math.max(0, (Date.now() - start) / Math.max(1, end - start)));
            const s = warrantyState(r);
            const color = s === 'expired' ? '#8e8e93' : s === 'soon' ? '#ff9500' : '#34c759';
            return (
              <button key={r.id} type="button" onClick={() => nav(`/uctenky/${r.id}`)} className="min-w-0 rounded-card bg-surface p-4 text-left shadow-card transition hover:opacity-90">
                <div className="flex items-center gap-3">
                  <CatIcon cat={cats.get(r.categoryId ?? '')} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-semibold">{shopName(r.title)}</p>
                    <p className="truncate text-[13px] text-secondary">{r.description ? `${r.description} · ` : ''}koupeno {date(r.date)}</p>
                  </div>
                  <span className="whitespace-nowrap text-[13px] font-semibold" style={{ color: s === 'expired' ? undefined : color }}>{warrantyLeft(r.warrantyUntil!)}</span>
                </div>
                <div className="mt-3"><ProgressBar value={used} color={color} /></div>
                <div className="mt-2 flex justify-between gap-2 text-[13px] text-secondary">
                  <span className="truncate">záruka do {date(r.warrantyUntil)}</span>
                  <span className="tabular font-medium text-label">{money(r.amount, r.currency)}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

function Stats({ list, onCategory }: { list: Receipt[]; onCategory: (catId: string, year: string) => void }) {
  const cats = useCategoryMap('receipt');
  const years = [...new Set(list.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(() => years[0] ?? String(new Date().getFullYear()));
  const rs = list.filter((r) => r.date.startsWith(year) && r.currency === 'CZK');
  const total = rs.reduce((s, r) => s + r.amount, 0);
  const months = MONTHS_SHORT.map((m, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { label: m, fullLabel: `${cap(MONTHS[i])} ${year}`, value: rs.filter((r) => r.date.startsWith(ym)).reduce((s, r) => s + r.amount, 0) };
  });
  // Rozdělení podle kategorií: podle položek účtenky, zbytek do kategorie účtenky.
  const byCat = new Map<string, number>();
  for (const r of rs) for (const [k, v] of splitByCategory(r)) byCat.set(k, (byCat.get(k) ?? 0) + v);
  const slices = [...byCat.entries()].filter(([, v]) => v > 0).map(([k, v]) => ({ key: k, name: cats.get(k)?.name ?? 'Bez kategorie', value: v, color: cats.get(k)?.color ?? '#8e8e93' })).sort((a, b) => b.value - a.value);
  const max = slices[0]?.value ?? 1;
  const itemized = rs.filter((r) => r.items.length > 0).length;
  return (
    <>
      {years.length > 1 && <Segmented value={year} onChange={setYear} options={years.map((y) => ({ value: y, label: y }))} className="mb-4" size="sm" />}
      <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-5">
        <Card className="mb-6 lg:col-span-3">
          <Stat label={`Utraceno v roce ${year}`} value={money(total)} hint={plural(rs.length, 'účtenka', 'účtenky', 'účtenek')} />
          <div className="mt-4"><SpendingChart data={months} /></div>
        </Card>
        <Card className="mb-6 lg:col-span-2">
          <SectionTitle className="!mt-0">Podle kategorií</SectionTitle>
          <StructureChart data={slices} total={total} centerLabel="Celkem" />
          {rs.length > 0 && <p className="mt-3 text-[12px] text-tertiary">Účtenky s položkami ({itemized}) se dělí podle jednotlivých položek.</p>}
        </Card>
      </div>
      {slices.length > 0 && (
        <Group title="Kategorie">
          {slices.map((s) => (
            <Row key={s.key} onClick={() => onCategory(s.key, year)} icon={<CatIcon cat={cats.get(s.key)} size={32} />}
              title={<span className="flex justify-between gap-2"><span className="truncate">{s.name}</span><span className="tabular whitespace-nowrap font-semibold">{money(s.value)}</span></span>}
              subtitle={<span className="mt-1 flex items-center gap-2"><span className="flex-1"><ProgressBar value={s.value / max} color={s.color} /></span><span className="w-9 text-right">{Math.round((s.value / Math.max(1, total)) * 100)} %</span></span>} />
          ))}
        </Group>
      )}
      {rs.length === 0 && <EmptyState title={`V roce ${year} zatím žádné účtenky`} />}
      <div className="h-2" />
    </>
  );
}
