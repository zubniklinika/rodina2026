import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, ChevronRight, IdCard, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/db';
import type { DocumentRecord, Member, Trip } from '../../db/types';
import { date } from '../../lib/format';
import { MemberAvatar, memberName } from '../../components/pickers';
import { DocumentForm } from '../documents/DocumentForm';
import { countryName, inIdZone } from './geo';
import { travelDocNeeds, type DocNeed } from './prep';

const DOC_LABEL = { id: 'Občanský průkaz', passport: 'Cestovní pas' } as const;

/** Potřebné cestovní doklady pro vybrané členy rodiny s odkazy do Dokumentů. */
export function TravelDocs({ trip, members, links = true }: { trip: Pick<Trip, 'place' | 'startDate' | 'endDate'>; members: Member[]; links?: boolean }) {
  const docs = useLiveQuery(() => db.documents.toArray(), []) ?? [];
  const [adding, setAdding] = useState<Partial<DocumentRecord> | null>(null);
  if (!members.length) return null;
  const needs = travelDocNeeds({ ...trip, startDate: trip.startDate || new Date().toISOString().slice(0, 10), endDate: trip.endDate || trip.startDate || new Date().toISOString().slice(0, 10) }, members, docs);
  const zone = inIdZone(trip.place?.countryCode);
  const rule = !trip.place?.countryCode ? 'Podle destinace: v EU občanky pro dospělé a pasy pro děti, mimo EU pasy pro všechny.'
    : zone ? `${countryName(trip.place.countryCode)}: dospělým stačí občanský průkaz, děti cestovní pas.` : `${countryName(trip.place.countryCode)} je mimo EU: cestovní pas pro všechny.`;

  const Row = ({ n }: { n: DocNeed }) => {
    const ok = n.status === 'ok';
    const body = (
      <>
        <MemberAvatar member={n.member} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px]">{memberName(n.member)}{n.child && <span className="text-secondary"> · dítě</span>}</span>
          <span className="block text-[13px] text-secondary">
            {n.doc ? `${n.doc.title}${n.doc.expiryDate ? ` · platí do ${date(n.doc.expiryDate)}` : ''}` : `Potřeba: ${DOC_LABEL[n.need]}`}
          </span>
          {n.message && <span className="block text-[12px] font-medium text-warning">{n.message}</span>}
        </span>
        {ok ? <CheckCircle2 size={18} className="shrink-0 text-success" aria-label="V pořádku" /> : <AlertTriangle size={18} className="shrink-0 text-warning" aria-label="Pozor" />}
      </>
    );
    const cls = 'flex w-full items-center gap-3 px-4 py-2.5 text-left';
    if (n.doc && links) return <Link to={`/dokumenty/${n.doc.id}`} className={cls + ' hover:bg-fill-2'}>{body}<ChevronRight size={16} className="text-tertiary" /></Link>;
    if (!n.doc) return (
      <button type="button" className={cls + ' hover:bg-fill-2'} onClick={() => setAdding({ title: `${DOC_LABEL[n.need]} – ${memberName(n.member)}`, memberIds: [n.member.id], categoryId: 'doc-id', tags: [n.need === 'passport' ? 'cestovní pas' : 'občanský průkaz'] })}>
        {body}<span className="flex items-center gap-1 text-[14px] font-medium text-accent"><Plus size={15} />Přidat</span>
      </button>
    );
    return <div className={cls}>{body}</div>;
  };

  return (
    <div>
      <div className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-medium text-secondary"><IdCard size={14} />Cestovní doklady</div>
      <div className="divide-y divide-separator overflow-hidden rounded-card bg-surface shadow-card">
        {needs.map((n) => <Row key={n.member.id} n={n} />)}
      </div>
      <p className="mt-1 px-1 text-[12px] text-tertiary">{rule}</p>
      {adding && <DocumentForm initial={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}
