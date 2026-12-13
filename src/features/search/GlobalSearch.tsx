import { clsx } from 'clsx';
import { useLiveQuery } from 'dexie-react-hooks';
import { Car, FileText, Inbox, Plane, Receipt, Search, Users, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../../db/db';
import { date, matches, money } from '../../lib/format';
import { IconTile, Row, SearchField, Sheet } from '../../ui';

interface Hit { key: string; to: string; title: string; subtitle: string; icon: React.ReactNode }

function useSearch(q: string): Hit[] {
  return useLiveQuery(async () => {
    if (q.trim().length < 2) return [];
    const hits: Hit[] = [];
    const [members, txs, assets, docs, trips, inbox, receipts] = await Promise.all([
      db.members.toArray(), db.transactions.toArray(), db.assets.toArray(), db.documents.toArray(), db.trips.toArray(), db.inbox.toArray(), db.receipts.toArray(),
    ]);
    members.filter((m) => matches(q, m.firstName, m.lastName, m.nickname, m.email, m.phone, m.note)).forEach((m) =>
      hits.push({ key: 'm' + m.id, to: `/clenove/${m.id}`, title: `${m.firstName} ${m.lastName}`, subtitle: 'Člen rodiny', icon: <IconTile color="#ff2d55"><Users size={16} /></IconTile> }));
    docs.filter((d) => matches(q, d.title, d.number, d.note, d.tags?.join(' '))).slice(0, 20).forEach((d) =>
      hits.push({ key: 'd' + d.id, to: `/dokumenty/${d.id}`, title: d.title, subtitle: `Dokument${d.expiryDate ? ' · platí do ' + date(d.expiryDate) : ''}`, icon: <IconTile color="#ff9500"><FileText size={16} /></IconTile> }));
    assets.filter((a) => matches(q, a.name, a.note)).forEach((a) =>
      hits.push({ key: 'a' + a.id, to: `/majetek/${a.id}`, title: a.name, subtitle: `Majetek · ${money(a.currentValue)}`, icon: <IconTile color="#5856d6"><Car size={16} /></IconTile> }));
    trips.filter((t) => matches(q, t.title, t.destination, t.note)).forEach((t) =>
      hits.push({ key: 't' + t.id, to: `/cestovani/${t.id}`, title: t.title, subtitle: `Cesta · ${t.destination} · ${date(t.startDate)}`, icon: <IconTile color="#30b0c7"><Plane size={16} /></IconTile> }));
    txs.filter((t) => matches(q, t.title, t.note)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).forEach((t) =>
      hits.push({ key: 'x' + t.id, to: `/finance/transakce?id=${t.id}`, title: t.title, subtitle: `${t.direction === 'income' ? 'Příjem' : 'Výdaj'} · ${money(t.amount)} · ${date(t.date)}`, icon: <IconTile color="#34c759"><Wallet size={16} /></IconTile> }));
    receipts.filter((r) => matches(q, r.title, r.description, r.invoiceNumber, r.note, r.items.map((i) => i.name).join(' '))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).forEach((r) =>
      hits.push({ key: 'r' + r.id, to: `/uctenky/${r.id}`, title: r.title + (r.description ? ` – ${r.description}` : ''), subtitle: `Účtenka · ${money(r.amount, r.currency)} · ${date(r.date)}`, icon: <IconTile color="#ff9f0a"><Receipt size={16} /></IconTile> }));
    inbox.filter((i) => matches(q, i.title, i.note)).forEach((i) =>
      hits.push({ key: 'i' + i.id, to: `/prijem`, title: i.title, subtitle: 'Centrální příjem', icon: <IconTile color="#af52de"><Inbox size={16} /></IconTile> }));
    return hits.slice(0, 60);
  }, [q]) ?? [];
}

export function GlobalSearchButton({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const hits = useSearch(q);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <button type="button" onClick={() => { onOpen?.(); setOpen(true); }}
        className={clsx('flex h-9 w-full items-center gap-2 rounded-[10px] bg-fill px-2.5 text-[15px] text-tertiary transition hover:bg-fill/80', className)}>
        <Search size={16} />Hledat všude
        <kbd className="ml-auto hidden rounded bg-surface px-1.5 text-[11px] text-secondary lg:inline">⌘K</kbd>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Hledat" size="md">
        <SearchField value={q} onChange={setQ} placeholder="Jména, dokumenty, majetek, cesty, platby…" autoFocus className="mb-4" />
        {q.trim().length >= 2 && (
          hits.length ? (
            <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator" onClick={() => setOpen(false)}>
              {hits.map((h) => <Row key={h.key} to={h.to} title={h.title} subtitle={h.subtitle} icon={h.icon} />)}
            </div>
          ) : <p className="py-8 text-center text-secondary">Nic nenalezeno</p>
        )}
      </Sheet>
    </>
  );
}
