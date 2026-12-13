import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, AlertTriangle, Cake, CalendarClock, CalendarDays, ChevronRight, FileText, HardDrive, Inbox, Plane, Plus, ShieldCheck, Upload, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import { ENTITY_LABELS } from '../../db/repo';
import type { EntityName } from '../../db/types';
import { monthlyBuckets, nextAnniversary, occurrencesBetween, sumBy } from '../../lib/finance';
import { storageInfo } from '../../lib/files';
import { MONTHS, MONTHS_SHORT, date, dateTime, daysUntil, money, relativeDays } from '../../lib/format';
import { toDateStr, todayStr } from '../../lib/id';
import { useSetting } from '../../lib/hooks';
import { Banner, Button, Card, IconTile, Row, Stat } from '../../ui';
import { IncomeExpenseChart } from '../../components/charts';
import { memberName } from '../../components/pickers';
import { expiryState } from '../documents/shared';
import { tripPhase } from '../travel/shared';

function Panel({ title, to, children, icon, action }: { title: string; to?: string; children: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-card bg-surface shadow-card">
      <div className="flex items-center justify-between px-4 pb-1 pt-3.5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">{icon}{title}</h2>
        {action ?? (to && <Link to={to} className="flex items-center text-[14px] text-accent">Vše<ChevronRight size={16} /></Link>)}
      </div>
      <div className="flex-1 [&>*+*]:border-t [&>*+*]:border-separator">{children}</div>
    </section>
  );
}

const ACTION_LABEL = { create: 'Přidáno', update: 'Upraveno', delete: 'Smazáno', archive: 'Archivováno', restore: 'Obnoveno', duplicate: 'Duplikováno', import: 'Import', export: 'Záloha' } as const;

export default function Dashboard() {
  const nav = useNavigate();
  const [lastBackup] = useSetting<string | null>('lastBackupAt', null);
  const [storageWarn, setStorageWarn] = useState<string | null>(null);

  useEffect(() => {
    storageInfo().then((s) => {
      if (s.supported && s.quota && s.usage / s.quota > 0.8) setStorageWarn(`Úložiště je zaplněno z ${Math.round((s.usage / s.quota) * 100)} %. Vytvořte zálohu a zvažte odstranění velkých příloh.`);
    });
  }, []);

  const d = useLiveQuery(async () => {
    const today = todayStr();
    const in60 = toDateStr(new Date(Date.now() + 60 * 86400000));
    const in30 = toDateStr(new Date(Date.now() + 30 * 86400000));
    const [txs, recurring, assets, accounts, liabilities, docs, trips, events, members, activity, inboxNew] = await Promise.all([
      db.transactions.filter((t) => !t.archived).toArray(),
      db.recurring.filter((r) => !r.archived && !!r.active).toArray(),
      db.assets.filter((a) => !a.archived).toArray(),
      db.accounts.filter((a) => !a.archived).toArray(),
      db.liabilities.filter((l) => !l.archived).toArray(),
      db.documents.filter((x) => !x.archived).toArray(),
      db.trips.filter((t) => !t.archived).toArray(),
      db.events.filter((e) => !e.archived).toArray(),
      db.members.filter((m) => !m.archived).toArray(),
      db.activity.orderBy('id').reverse().limit(8).toArray(),
      db.inbox.where('status').equals('new').filter((i) => !i.archived).count(),
    ]);
    const receipts = await db.receipts.filter((r) => !r.archived && !!r.warrantyUntil).toArray();

    const payments = recurring
      .flatMap((r) => (r.nextDate < today ? [r.nextDate] : occurrencesBetween(r, today, in30, 3)).map((dt) => ({ r, date: dt })))
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);

    type Ev = { key: string; date: string; title: string; subtitle: string; icon: ReactNode; to: string };
    const evs: Ev[] = [];
    members.forEach((m) => {
      if (!m.birthDate) return;
      const n = nextAnniversary(m.birthDate);
      if (n.date <= in60) evs.push({ key: 'b' + m.id, date: n.date, title: `${memberName(m)} – ${n.years}. narozeniny`, subtitle: date(n.date), icon: <IconTile color="#ff2d55" size={28}><Cake size={15} /></IconTile>, to: `/clenove/${m.id}` });
    });
    events.forEach((e) => {
      const dt = e.yearly ? nextAnniversary(e.date).date : e.date;
      if (dt >= today && dt <= in60) evs.push({ key: 'e' + e.id, date: dt, title: e.title, subtitle: [date(dt), memberName(members.find((m) => m.id === e.memberId))].filter(Boolean).join(' · '), icon: <IconTile color="#007aff" size={28}><CalendarDays size={15} /></IconTile>, to: e.memberId ? `/clenove/${e.memberId}` : '/nastaveni/terminy' });
    });
    docs.forEach((x) => {
      const s = expiryState(x);
      if (s === 'soon' || s === 'expired') evs.push({ key: 'd' + x.id, date: x.expiryDate!, title: `Konec platnosti: ${x.title}`, subtitle: s === 'expired' ? `vypršelo ${date(x.expiryDate)}` : date(x.expiryDate), icon: <IconTile color={s === 'expired' ? '#ff3b30' : '#ff9500'} size={28}><AlertTriangle size={15} /></IconTile>, to: `/dokumenty/${x.id}` });
    });
    receipts.forEach((r) => {
      if (r.warrantyUntil! >= today && r.warrantyUntil! <= in60) evs.push({ key: 'r' + r.id, date: r.warrantyUntil!, title: `Konec záruky: ${r.description || r.title}`, subtitle: `${date(r.warrantyUntil)} · ${r.title}`, icon: <IconTile color="#ff9f0a" size={28}><ShieldCheck size={15} /></IconTile>, to: `/uctenky/${r.id}` });
    });
    trips.forEach((t) => {
      if (t.startDate >= today && t.startDate <= in60) evs.push({ key: 't' + t.id, date: t.startDate, title: `Odjezd: ${t.title}`, subtitle: `${date(t.startDate)} · ${t.destination}`, icon: <IconTile color="#30b0c7" size={28}><Plane size={15} /></IconTile>, to: `/cestovani/${t.id}` });
    });
    evs.sort((a, b) => a.date.localeCompare(b.date));

    return {
      txs, assets, accounts, liabilities, payments, events: evs.slice(0, 6), members, activity, inboxNew,
      recentDocs: [...docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
      trips: trips.filter((t) => tripPhase(t) !== 'past').sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 3),
      isEmpty: !txs.length && !assets.length && !docs.length && !trips.length && !members.length,
    };
  }, []);

  if (!d) return null;
  const now = new Date();
  const ym = todayStr().slice(0, 7);
  const monthTx = d.txs.filter((t) => t.date.startsWith(ym));
  const inc = sumBy(monthTx, 'income');
  const exp = sumBy(monthTx, 'expense');
  const assetsTotal = d.assets.reduce((s, a) => s + a.currentValue, 0);
  const accountsTotal = d.accounts.filter((a) => a.currency === 'CZK').reduce((s, a) => s + a.balance, 0);
  const debt = d.liabilities.reduce((s, l) => s + l.balance, 0);
  const chart = monthlyBuckets(d.txs, 6).map((b) => ({ label: MONTHS_SHORT[b.month], fullLabel: `${MONTHS[b.month]} ${b.year}`, income: b.income, expense: b.expense }));
  const backupAge = lastBackup ? daysUntil(lastBackup.slice(0, 10)) : null;
  const needsBackup = !d.isEmpty && (backupAge === null || backupAge < -30);
  const greeting = now.getHours() < 10 ? 'Dobré ráno' : now.getHours() < 18 ? 'Dobrý den' : 'Dobrý večer';

  return (
    <>
      <header className="mb-5 pt-2">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{now.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="text-[28px] font-bold tracking-tight sm:text-[34px]">{greeting}</h1>
      </header>

      <div className="mb-5 space-y-2">
        {storageWarn && <Banner tone="danger" action={<Button size="sm" onClick={() => nav('/nastaveni')}>Řešit</Button>}><span className="flex items-center gap-1.5"><HardDrive size={15} />{storageWarn}</span></Banner>}
        {needsBackup && (
          <Banner tone="warning" action={<Button size="sm" onClick={() => nav('/nastaveni/zaloha')}>Zálohovat</Button>}>
            {backupAge === null ? 'Data zatím nebyla zálohována.' : `Poslední záloha je stará ${-backupAge} dní.`} Uložte zálohu například do iCloud Drive.
          </Banner>
        )}
        {d.inboxNew > 0 && <Banner action={<Button size="sm" onClick={() => nav('/prijem')}>Otevřít</Button>}><span className="flex items-center gap-1.5"><Inbox size={15} />V centrálním příjmu čeká {d.inboxNew} položek na zařazení.</span></Banner>}
      </div>

      {d.isEmpty && (
        <Card className="mb-6">
          <h2 className="text-[20px] font-semibold">Vítejte v aplikaci RODINA</h2>
          <p className="mt-1 max-w-2xl text-[15px] text-secondary">Všechna data se ukládají pouze v tomto zařízení a aplikace funguje i offline. Začněte přidáním členů rodiny, nebo obnovte data ze zálohy.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={<Users size={16} />} onClick={() => nav('/clenove')}>Přidat členy rodiny</Button>
            <Button icon={<Upload size={16} />} onClick={() => nav('/nastaveni/zaloha')}>Obnovit ze zálohy</Button>
            <Button icon={<Plus size={16} />} onClick={() => nav('/finance/transakce')}>První platba</Button>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Link to="/finance" className="block rounded-card bg-surface p-4 shadow-card transition hover:shadow-md lg:col-span-2 sm:p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Finance – {MONTHS[now.getMonth()]}</h2><ChevronRight size={18} className="text-tertiary" /></div>
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Příjmy" value={money(inc)} />
            <Stat label="Výdaje" value={money(exp)} />
            <div className="col-span-2 sm:col-span-1"><Stat label="Bilance" value={money(inc - exp, 'CZK', { sign: true })} tone={inc - exp >= 0 ? 'positive' : 'negative'} /></div>
          </div>
          <IncomeExpenseChart data={chart} height={150} />
        </Link>
        <Link to="/majetek" className="flex flex-col justify-between rounded-card bg-surface p-4 shadow-card transition hover:shadow-md sm:p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[15px] font-semibold">Rodinný majetek</h2><ChevronRight size={18} className="text-tertiary" /></div>
          <Stat label="Evidovaná hodnota majetku" value={money(assetsTotal)} hint={`${d.assets.length} položek`} />
          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-separator pt-4">
            <Stat label="Účty" value={money(accountsTotal, 'CZK', { compact: true })} />
            <Stat label="Závazky" value={money(debt, 'CZK', { compact: true })} />
          </div>
          <div className="mt-4 border-t border-separator pt-4"><Stat label="Čisté jmění" value={money(assetsTotal + accountsTotal - debt)} /></div>
        </Link>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Nejbližší platby" to="/finance/pravidelne" icon={<CalendarClock size={17} className="text-success" />}>
          {d.payments.map(({ r, date: dt }) => (
            <Row key={r.id + dt} to="/finance/pravidelne" chevron={false} title={r.title} subtitle={`${date(dt)} · ${relativeDays(dt)}`}
              value={<span className={dt < todayStr() ? 'text-danger' : r.direction === 'income' ? 'text-success' : 'text-label'}>{r.direction === 'income' ? '+' : '−'}{money(r.amount)}</span>} />
          ))}
          {!d.payments.length && <Row title="Žádné platby v příštích 30 dnech" muted />}
        </Panel>

        <Panel title="Důležité termíny" icon={<CalendarDays size={17} className="text-accent" />} to="/nastaveni/terminy">
          {d.events.map((e) => <Row key={e.key} to={e.to} icon={e.icon} title={e.title} subtitle={e.subtitle} value={relativeDays(e.date)} chevron={false} />)}
          {!d.events.length && <Row title="Žádné termíny v příštích 60 dnech" muted />}
        </Panel>

        <Panel title="Cesty" to="/cestovani" icon={<Plane size={17} className="text-[#30b0c7]" />}>
          {d.trips.map((t) => (
            <Row key={t.id} to={`/cestovani/${t.id}`} chevron={false} title={t.title} subtitle={`${t.destination} · ${date(t.startDate)} – ${date(t.endDate)}`}
              value={tripPhase(t) === 'current' ? <span className="text-success">probíhá</span> : relativeDays(t.startDate)} />
          ))}
          {!d.trips.length && <Row title="Žádné plánované cesty" muted />}
        </Panel>

        <Panel title="Poslední dokumenty" to="/dokumenty" icon={<FileText size={17} className="text-warning" />}>
          {d.recentDocs.map((x) => <Row key={x.id} to={`/dokumenty/${x.id}`} chevron={false} title={x.title} subtitle={dateTime(x.createdAt)} />)}
          {!d.recentDocs.length && <Row title="Zatím žádné dokumenty" muted />}
        </Panel>

        <Panel title="Poslední aktivita" icon={<Activity size={17} className="text-secondary" />} action={<Link to="/nastaveni/aktivita" className="flex items-center text-[14px] text-accent">Vše<ChevronRight size={16} /></Link>}>
          {d.activity.map((a) => (
            <Row key={a.id} chevron={false} title={a.label} subtitle={`${ACTION_LABEL[a.action]} · ${ENTITY_LABELS[a.entity as EntityName] ?? 'Záloha'} · ${dateTime(a.ts)}`} />
          ))}
          {!d.activity.length && <Row title="Zatím žádná aktivita" muted />}
        </Panel>

        <Panel title="Zálohování" icon={<ShieldCheck size={17} className="text-success" />} to="/nastaveni/zaloha">
          <Row title={lastBackup ? `Poslední záloha ${dateTime(lastBackup)}` : 'Zatím nezálohováno'} subtitle="Doporučeno alespoň jednou měsíčně do iCloud Drive" chevron={false} />
          <Row title="Vytvořit zálohu" to="/nastaveni/zaloha" />
        </Panel>
      </div>
    </>
  );
}
