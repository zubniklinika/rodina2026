import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, ChevronRight, Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import { matches } from '../../lib/format';
import { useLocalState } from '../../lib/hooks';
import { Button, EmptyState, PageHeader } from '../../ui';
import { MemberAvatar } from '../../components/pickers';
import { ListToolbar } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { MemberForm, emptyMember } from './MemberForm';
import { ageLabel, memberDocGaps } from './docCheck';

export default function MembersPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [q, setQ] = useLocalState('members.q', '');
  const [sort, setSort] = useLocalState('members.sort', 'created');
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const all = useLiveQuery(() => db.members.toArray(), []);
  const docs = useLiveQuery(() => db.documents.toArray(), []);

  const list = useMemo(() => (all ?? [])
    .filter((m) => (archived ? m.archived : !m.archived))
    .filter((m) => matches(q, m.firstName, m.lastName, m.nickname, m.role, m.email, m.phone))
    .sort((a, b) => sort === 'name' ? a.firstName.localeCompare(b.firstName, 'cs')
      : sort === 'age' ? (a.birthDate ?? '9').localeCompare(b.birthDate ?? '9')
      : a.createdAt.localeCompare(b.createdAt)), [all, q, sort, archived]);

  return (
    <>
      <PageHeader title={label(navItem('members'))} subtitle={all ? `${all.filter((m) => !m.archived).length} členů` : undefined}
        actions={<Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Přidat</Button>} />
      <ListToolbar query={q} onQuery={setQ} sort={sort} onSort={setSort} showArchived={archived} onShowArchived={setArchived}
        sortOptions={[{ value: 'created', label: 'Pořadí přidání' }, { value: 'name', label: 'Jméno' }, { value: 'age', label: 'Věk' }]} />
      {all && list.length === 0 ? (
        <EmptyState icon={<Users size={26} />} title={archived ? 'Archiv je prázdný' : 'Zatím žádní členové'}
          text={archived ? undefined : 'Přidejte členy rodiny – budete je moci přiřazovat k platbám, dokumentům i cestám.'}
          action={!archived && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAdding(true)}>Přidat člena</Button>} />
      ) : (
        <div className="space-y-4">
          {list.map((m) => {
            const age = ageLabel(m.birthDate);
            const gaps = memberDocGaps(m, docs ?? []);
            const title = m.nickname ? `${m.nickname}${m.role ? ` (${m.role})` : ''}` : `${m.firstName} ${m.lastName}`.trim();
            const sub = m.nickname ? `${m.firstName} ${m.lastName}`.trim() : m.role;
            return (
              <div key={m.id} className="overflow-hidden rounded-card bg-surface shadow-card">
                <Link to={`/clenove/${m.id}`} className="flex items-center gap-4 p-4 transition hover:bg-fill-2">
                  <MemberAvatar member={m} size={56} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-semibold leading-snug">{title}</p>
                    {sub && <p className="truncate text-[14px] text-secondary">{sub}</p>}
                  </div>
                  {age && <span className="tabular shrink-0 text-[17px] font-semibold text-secondary">{age}</span>}
                  <ChevronRight size={18} className="shrink-0 text-tertiary" />
                </Link>
                {docs && (
                  <div className="border-t border-separator px-4 py-2.5">
                    {gaps.length ? (
                      <>
                        <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-secondary">Doplnit z osobních dokladů</p>
                        <ul>
                          {gaps.map((g) => (
                            <li key={g.key}>
                              <Link to={g.to} className="flex items-center gap-2 py-1.5 text-[14px] hover:text-accent">
                                <span className={'h-2 w-2 shrink-0 rounded-full ' + (g.tone === 'expired' ? 'bg-danger' : g.tone === 'missing' || g.tone === 'expiring' ? 'bg-warning' : 'bg-tertiary')} aria-hidden />
                                <span className="min-w-0 flex-1">{g.text}</span>
                                <ChevronRight size={15} className="shrink-0 text-tertiary" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p className="flex items-center gap-2 py-1 text-[14px] text-success"><CheckCircle2 size={16} />Osobní doklady jsou kompletní</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adding && <MemberForm open onClose={() => setAdding(false)} initial={emptyMember()} onSaved={(id) => nav(`/clenove/${id}`)} />}
    </>
  );
}
