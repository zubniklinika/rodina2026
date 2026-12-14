import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowDown, ArrowUp, Cake, CalendarClock, CalendarDays, ChevronRight, FilePlus, HardDrive, Inbox, Plane, Plus, ReceiptText, ShieldCheck, Upload, Users, Wallet } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import { nextAnniversary, occurrencesBetween, sumBy } from '../../lib/finance';
import { storageInfo } from '../../lib/files';
import { MONTHS, date, money, relativeDays } from '../../lib/format';
import { toDateStr, todayStr } from '../../lib/id';
import { Button, Card, Group, IconButton, IconTile, ProgressBar } from '../../ui';
import { useSetting } from '../../lib/hooks';
import { Menu } from '../../ui/Menu';
import { memberName } from '../../components/pickers';
import { expiryState } from '../documents/shared';
import { tripCost, tripPhase } from '../travel/shared';
import { flag } from '../travel/geo';
import { KIND_LABEL } from '../travel/prep';
import { PairCard } from '../settings/SyncSection';
import { useSyncStatus } from '../../sync/engine';

/** Jedna položka „Brzy“ – platba, termín, konec platnosti, záruky nebo odjezd. */
type Item = { key: string; date: string; title: string; subtitle?: string; icon: ReactNode; to: string; amount?: ReactNode };

function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-1.5 flex items-end justify-between px-1">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ItemRow({ it, overdue }: { it: Item; overdue?: boolean }) {
  return (
    <Link to={it.to} className="flex items-center gap-3 px-4 py-2.5 hover:bg-fill-2">
      {it.icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{it.title}</span>
        {it.subtitle && <span className="block truncate text-[13px] text-secondary">{it.subtitle}</span>}
      </span>
      <span className="shrink-0 text-right">
        {it.amount && <span className="tabular block text-[15px]">{it.amount}</span>}
        <span className={'block text-[13px] ' + (overdue ? 'font-medium text-danger' : 'text-secondary')}>{relativeDays(it.date)}</span>
      </span>
    </Link>
  );
}

const QUICK = [
  { label: 'Nová účtenka', icon: ReceiptText, to: '/uctenky?new=1' },
  { label: 'Nová platba', icon: Wallet, to: '/finance/transakce?new=1' },
  { label: 'Nový dokument', icon: FilePlus, to: '/dokumenty?new=1' },
  { label: 'Nová cesta', icon: Plane, to: '/cestovani?new=1' },
];

/** Načte vše, co Přehled potřebuje (živě přes useLiveQuery). */
async function loadDashboard() {
  const today = todayStr();
  const in60 = toDateStr(new Date(Date.now() + 60 * 86400000));
  const [txs, recurring, assets, accounts, liabilities, docs, trips, events, members, inboxNew, receipts] = await Promise.all([
    db.transactions.filter((t) => !t.archived).toArray(),
    db.recurring.filter((r) => !r.archived && !!r.active).toArray(),
    db.assets.filter((a) => !a.archived).toArray(),
    db.accounts.filter((a) => !a.archived).toArray(),
    db.liabilities.filter((l) => !l.archived).toArray(),
    db.documents.filter((x) => !x.archived).toArray(),
    db.trips.filter((t) => !t.archived).toArray(),
    db.events.filter((e) => !e.archived).toArray(),
    db.members.filter((m) => !m.archived).toArray(),
    db.inbox.where('status').equals('new').filter((i) => !i.archived).count(),
    db.receipts.filter((r) => !r.archived && !!r.warrantyUntil).toArray(),
  ]);

  const attention: Item[] = [];
  const soon: Item[] = [];
  const tile = (color: string, el: ReactNode) => <IconTile color={color} size={30}>{el}</IconTile>;

  for (const r of recurring) {
    const signed = <span className={r.direction === 'income' ? 'text-success' : ''}>{r.direction === 'income' ? '+' : '−'}{money(r.amount)}</span>;
    if (r.nextDate < today) attention.push({ key: 'p' + r.id, date: r.nextDate, title: r.title, subtitle: 'Nezaúčtovaná platba', icon: tile('#ff3b30', <CalendarClock size={16} />), to: '/finance/pravidelne', amount: signed });
    else occurrencesBetween(r, today, in60, 2).forEach((dt) => soon.push({ key: 'p' + r.id + dt, date: dt, title: r.title, icon: tile('#34c759', <CalendarClock size={16} />), to: '/finance/pravidelne', amount: signed }));
  }
  for (const m of members) {
    if (!m.birthDate) continue;
    const n = nextAnniversary(m.birthDate);
    if (n.date <= in60) soon.push({ key: 'b' + m.id, date: n.date, title: `${memberName(m)} – ${n.years}. narozeniny`, icon: tile('#ff2d55', <Cake size={16} />), to: `/clenove/${m.id}` });
  }
  for (const e of events) {
    const dt = e.yearly ? nextAnniversary(e.date).date : e.date;
    if (dt >= today && dt <= in60) soon.push({ key: 'e' + e.id, date: dt, title: e.title, subtitle: memberName(members.find((m) => m.id === e.memberId)) || undefined, icon: tile('#007aff', <CalendarDays size={16} />), to: e.memberId ? `/clenove/${e.memberId}` : '/nastaveni/terminy' });
  }
  for (const x of docs) {
    const s = expiryState(x);
    if (s === 'expired') attention.push({ key: 'd' + x.id, date: x.expiryDate!, title: x.title, subtitle: 'Platnost skončila', icon: tile('#ff3b30', <AlertTriangle size={16} />), to: `/dokumenty/${x.id}` });
    else if (s === 'soon' && x.expiryDate! <= in60) soon.push({ key: 'd' + x.id, date: x.expiryDate!, title: `Konec platnosti: ${x.title}`, icon: tile('#ff9500', <AlertTriangle size={16} />), to: `/dokumenty/${x.id}` });
  }
  for (const r of receipts) {
    if (r.warrantyUntil! >= today && r.warrantyUntil! <= in60) soon.push({ key: 'r' + r.id, date: r.warrantyUntil!, title: `Konec záruky: ${r.description || r.title}`, icon: tile('#ff9f0a', <ShieldCheck size={16} />), to: `/uctenky/${r.id}` });
  }
  soon.sort((a, b) => a.date.localeCompare(b.date));
  attention.sort((a, b) => a.date.localeCompare(b.date));

  const nextTrip = trips.filter((t) => tripPhase(t) !== 'past').sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return { txs, assets, accounts, liabilities, attention, soon, inboxNew, nextTrip, isEmpty: !txs.length && !assets.length && !docs.length && !trips.length && !members.length };
}

export default function Dashboard() {
  const [storageWarn, setStorageWarn] = useState<string | null>(null);

  useEffect(() => {
    storageInfo().then((s) => {
      if (s.supported && s.quota && s.usage / s.quota > 0.8) setStorageWarn(`Úložiště je zaplněno z ${Math.round((s.usage / s.quota) * 100)} %`);
    });
  }, []);

  const d = useLiveQuery(loadDashboard, []);

  if (!d) return null;
  return <CardsDashboard d={d} storageWarn={storageWarn} />;
}

type Data = Awaited<ReturnType<typeof loadDashboard>>;

const dayStr = (days: number) => toDateStr(new Date(Date.now() + days * 86400000));

function Header({ d, right }: { d: Data; right?: ReactNode }) {
  const nav = useNavigate();
  const now = new Date();
  const greeting = now.getHours() < 10 ? 'Dobré ráno' : now.getHours() < 18 ? 'Dobrý den' : 'Dobrý večer';
  return (
    <>
      <header className="mb-4 flex items-end justify-between gap-3 pt-2">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{now.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-[28px] font-bold tracking-tight sm:text-[34px]">{greeting}</h1>
        </div>
        {!d.isEmpty && (
          <div className="mb-1 flex items-center gap-2">
            {right}
            <Menu
              items={QUICK.map((q) => ({ label: q.label, icon: <q.icon size={18} />, onSelect: () => nav(q.to) }))}
              trigger={(p) => (
                <button type="button" {...p} aria-label="Přidat" className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white shadow-card transition active:scale-95">
                  <Plus size={20} strokeWidth={2.5} />
                </button>
              )}
            />
          </div>
        )}
      </header>
      {d.isEmpty && (
        <Card className="mb-6">
          <h2 className="text-[20px] font-semibold">Vítejte v aplikaci RODINA</h2>
          <p className="mt-1 max-w-2xl text-[15px] text-secondary">Všechna data se ukládají pouze v tomto zařízení a aplikace funguje i offline. Začněte přidáním členů rodiny, nebo obnovte data ze zálohy.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={<Users size={16} />} onClick={() => nav('/clenove')}>Přidat členy rodiny</Button>
            <Button icon={<Upload size={16} />} onClick={() => nav('/nastaveni/zaloha')}>Obnovit ze zálohy</Button>
          </div>
        </Card>
      )}
    </>
  );
}

/* ---------- jednotlivé karty ---------- */

function hasAttention(d: Data, storageWarn: string | null) { return d.attention.length > 0 || d.inboxNew > 0 || !!storageWarn; }

function AttentionCard({ d, storageWarn }: { d: Data; storageWarn: string | null }) {
  if (!hasAttention(d, storageWarn)) return null;
  return (
    <Section title="Vyžaduje pozornost">
      <div className="divide-y divide-separator overflow-hidden rounded-card bg-surface shadow-card">
        <AttentionRows d={d} storageWarn={storageWarn} />
      </div>
    </Section>
  );
}

function AttentionRows({ d, storageWarn }: { d: Data; storageWarn: string | null }) {
  return (
    <>
      {d.attention.slice(0, 4).map((it) => <ItemRow key={it.key} it={it} overdue />)}
      {d.inboxNew > 0 && (
        <Link to="/prijem" className="flex items-center gap-3 px-4 py-2.5 hover:bg-fill-2">
          <IconTile color="#af52de" size={30}><Inbox size={16} /></IconTile>
          <span className="flex-1 text-[15px]">Centrální příjem – {d.inboxNew} k zařazení</span><ChevronRight size={16} className="text-tertiary" />
        </Link>
      )}
      {storageWarn && (
        <Link to="/nastaveni/uloziste" className="flex items-center gap-3 px-4 py-2.5 hover:bg-fill-2">
          <IconTile color="#ff3b30" size={30}><HardDrive size={16} /></IconTile>
          <span className="flex-1 text-[15px]">{storageWarn}</span><ChevronRight size={16} className="text-tertiary" />
        </Link>
      )}
    </>
  );
}

function SoonCard({ d }: { d: Data }) {
  const [more, setMore] = useState(false);
  const soon14 = d.soon.filter((i) => i.date <= dayStr(14));
  const shown = more ? d.soon : soon14.slice(0, 5);
  const hidden = d.soon.length - shown.length;
  return (
    <Section title={more ? 'Příštích 60 dní' : 'Příštích 14 dní'}
      action={hidden > 0 || more ? <button type="button" className="text-[14px] text-accent" onClick={() => setMore(!more)}>{more ? 'Méně' : `Další (${hidden})`}</button> : undefined}>
      <div className="divide-y divide-separator overflow-hidden rounded-card bg-surface shadow-card">
        {shown.map((it) => <ItemRow key={it.key} it={it} />)}
        {!shown.length && <p className="px-4 py-3 text-[15px] text-tertiary">V příštích 14 dnech nic není</p>}
      </div>
    </Section>
  );
}

function monthNumbers(d: Data) {
  const ym = todayStr().slice(0, 7);
  const monthTx = d.txs.filter((t) => t.date.startsWith(ym));
  const inc = sumBy(monthTx, 'income');
  const exp = sumBy(monthTx, 'expense');
  const net = d.assets.reduce((s, a) => s + a.currentValue, 0) + d.accounts.filter((a) => a.currency === 'CZK').reduce((s, a) => s + a.balance, 0) - d.liabilities.reduce((s, l) => s + l.balance, 0);
  return { inc, exp, net };
}

function MonthTile({ d }: { d: Data }) {
  const { inc, exp } = monthNumbers(d);
  return (
    <Link to="/finance" className="block h-full rounded-card bg-surface p-4 shadow-card transition active:scale-[.98]">
      <p className="text-[13px] text-secondary">Bilance – {MONTHS[new Date().getMonth()].toLowerCase()}</p>
      <p className={'tabular mt-0.5 text-[22px] font-semibold ' + (inc - exp >= 0 ? 'text-success' : 'text-danger')}>{money(inc - exp, 'CZK', { sign: true, compact: Math.abs(inc - exp) >= 1e6 })}</p>
      <p className="tabular mt-1 text-[12px] leading-snug text-secondary"><span className="block">↑ příjmy {money(inc, 'CZK', { compact: true })}</span><span className="block">↓ výdaje {money(exp, 'CZK', { compact: true })}</span></p>
    </Link>
  );
}

function NetTile({ d }: { d: Data }) {
  const { net } = monthNumbers(d);
  return (
    <Link to="/majetek" className="block h-full rounded-card bg-surface p-4 shadow-card transition active:scale-[.98]">
      <p className="text-[13px] text-secondary">Čisté jmění</p>
      <p className="tabular mt-0.5 text-[22px] font-semibold">{money(net, 'CZK', { compact: Math.abs(net) >= 1e6 })}</p>
      <p className="mt-1 text-[12px] text-secondary">majetek, účty a závazky</p>
    </Link>
  );
}

function TripCard({ d }: { d: Data }) {
  const t = d.nextTrip;
  if (!t) return null;
  const prep = t.checklist?.length ? t.checklist.filter((c) => c.done).length / t.checklist.length : null;
  return (
    <Section title={tripPhase(t) === 'current' ? 'Právě na cestě' : 'Nejbližší cesta'}>
      <Link to={`/cestovani/${t.id}`} className="block rounded-card bg-surface p-4 shadow-card transition active:scale-[.99]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold">{t.title}</p>
            <p className="truncate text-[14px] text-secondary">{t.place ? flag(t.place.countryCode) + ' ' : ''}{t.destination}{t.kind && t.kind !== 'other' ? ` · ${KIND_LABEL[t.kind]}` : ''}</p>
            <p className="mt-0.5 text-[13px] text-secondary">{date(t.startDate)} – {date(t.endDate)}</p>
          </div>
          <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[13px] font-semibold text-accent">{tripPhase(t) === 'current' ? 'probíhá' : relativeDays(t.startDate)}</span>
        </div>
        {prep !== null && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-[12px] text-secondary"><span>Příprava</span><span>{Math.round(prep * 100)} %</span></div>
            <ProgressBar value={prep} />
          </div>
        )}
        {tripCost(t) > 0 && <p className="mt-2 text-[12px] text-secondary">Náklady zatím {money(tripCost(t))}</p>}
      </Link>
    </Section>
  );
}

/* ---------- rozvržení: karty, které si uživatel zapne a seřadí ---------- */

type CardId = 'attention' | 'soon' | 'month' | 'net' | 'trip';
const CARDS: { id: CardId; label: string; hint: string; half?: boolean }[] = [
  { id: 'attention', label: 'Vyžaduje pozornost', hint: 'Jen když něco hrozí' },
  { id: 'soon', label: 'Nadcházející', hint: 'Platby, narozeniny, termíny' },
  { id: 'month', label: 'Bilance měsíce', hint: 'Příjmy a výdaje', half: true },
  { id: 'net', label: 'Čisté jmění', hint: 'Majetek, účty a závazky', half: true },
  { id: 'trip', label: 'Nejbližší cesta', hint: 'Odpočet a příprava' },
];
type Layout = { order: CardId[]; hidden: CardId[] };
const LAYOUT_KEY = 'dashboard.layout';

function CardsDashboard({ d, storageWarn }: { d: Data; storageWarn: string | null }) {
  const [layout, setLayout] = useSetting<Layout>(LAYOUT_KEY, { order: CARDS.map((c) => c.id), hidden: [] });
  const [editing, setEditing] = useState(false);
  const sync = useSyncStatus();
  const order = [...layout.order.filter((id) => CARDS.some((c) => c.id === id)), ...CARDS.map((c) => c.id).filter((id) => !layout.order.includes(id))];
  const visible = order.filter((id) => !layout.hidden.includes(id));
  const move = (id: CardId, dir: -1 | 1) => {
    const i = order.indexOf(id); const j = i + dir;
    if (j < 0 || j >= order.length) return;
    const o = [...order]; [o[i], o[j]] = [o[j], o[i]];
    setLayout({ ...layout, order: o });
  };
  const toggle = (id: CardId) => setLayout({ ...layout, order, hidden: layout.hidden.includes(id) ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id] });

  const editBtn = (
    <button type="button" onClick={() => setEditing(!editing)} className="h-9 rounded-full bg-fill-2 px-3.5 text-[15px] font-medium text-accent">
      {editing ? 'Hotovo' : 'Upravit'}
    </button>
  );

  if (editing) {
    return (
      <div>
        <Header d={d} right={editBtn} />
        <Group title="Karty na Přehledu" footer="Vypnuté karty se nezobrazí. Pořadí změníte šipkami. Nastavení platí jen pro toto zařízení.">
          {order.map((id, i) => {
            const c = CARDS.find((x) => x.id === id)!;
            const on = !layout.hidden.includes(id);
            return (
              <div key={id} className="flex items-center gap-2 py-2 pl-4 pr-3">
                <span className={'min-w-0 flex-1 ' + (on ? '' : 'opacity-50')}>
                  <span className="block text-[15px]">{c.label}</span>
                  <span className="block text-[13px] text-secondary">{c.hint}</span>
                </span>
                <IconButton label={`Posunout nahoru: ${c.label}`} disabled={i === 0} onClick={() => move(id, -1)}><ArrowUp size={18} /></IconButton>
                <IconButton label={`Posunout dolů: ${c.label}`} disabled={i === order.length - 1} onClick={() => move(id, 1)}><ArrowDown size={18} /></IconButton>
                <button type="button" role="switch" aria-checked={on} aria-label={c.label} onClick={() => toggle(id)}
                  className={'relative ml-1 h-[31px] w-[51px] shrink-0 rounded-full transition ' + (on ? 'bg-success' : 'bg-fill')}>
                  <span className={'absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-all ' + (on ? 'left-[22px]' : 'left-[2px]')} />
                </button>
              </div>
            );
          })}
        </Group>
      </div>
    );
  }

  // sousední „poloviční“ karty (bilance, jmění) dáme vedle sebe
  const blocks: ReactNode[] = [];
  for (let i = 0; i < visible.length; i++) {
    const id = visible[i];
    const half = CARDS.find((c) => c.id === id)!.half;
    const next = visible[i + 1];
    if (half && next && CARDS.find((c) => c.id === next)!.half) {
      blocks.push(<div key={id + next} className="grid grid-cols-2 gap-3">{tileFor(id)}{tileFor(next)}</div>);
      i++;
    } else if (half) blocks.push(<div key={id}>{tileFor(id)}</div>);
    else blocks.push(<div key={id}>{bigFor(id)}</div>);
  }
  function tileFor(id: CardId) { return id === 'month' ? <MonthTile key={id} d={d} /> : <NetTile key={id} d={d} />; }
  function bigFor(id: CardId) {
    if (id === 'attention') return <AttentionCard d={d} storageWarn={storageWarn} />;
    if (id === 'soon') return <SoonCard d={d} />;
    return <TripCard d={d} />;
  }

  return (
    <div>
      <Header d={d} right={editBtn} />
      {sync.phase === 'off' && <div className="mb-6"><PairCard compact /></div>}
      <div className="space-y-6 [&>div:empty]:hidden">{blocks}</div>
      {!visible.length && <p className="px-1 text-[15px] text-tertiary">Všechny karty jsou vypnuté. Zapněte je tlačítkem Upravit.</p>}
    </div>
  );
}
