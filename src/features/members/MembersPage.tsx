import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../../db/db';
import { ageOf } from '../../lib/finance';
import { matches } from '../../lib/format';
import { useLocalState } from '../../lib/hooks';
import { Button, Card, EmptyState, PageHeader } from '../../ui';
import { MemberAvatar } from '../../components/pickers';
import { ListToolbar } from '../../components/records';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { MemberForm, emptyMember } from './MemberForm';

export default function MembersPage() {
  const label = useNavLabels();
  const nav = useNavigate();
  const [q, setQ] = useLocalState('members.q', '');
  const [sort, setSort] = useLocalState('members.sort', 'created');
  const [archived, setArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const all = useLiveQuery(() => db.members.toArray(), []);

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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((m) => {
            const age = ageOf(m.birthDate);
            return (
              <Card key={m.id} className="flex cursor-pointer items-center gap-4 transition hover:shadow-md active:scale-[.99]" onClick={() => nav(`/clenove/${m.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav(`/clenove/${m.id}`)}>
                <MemberAvatar member={m} size={56} />
                <div className="min-w-0">
                  <p className="truncate text-[17px] font-semibold">{m.firstName} {m.lastName}</p>
                  <p className="truncate text-[14px] text-secondary">{[m.role, age !== null ? `${age} let` : null].filter(Boolean).join(' · ') || '—'}</p>
                  {m.phone && <p className="truncate text-[13px] text-tertiary">{m.phone}</p>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {adding && <MemberForm open onClose={() => setAdding(false)} initial={emptyMember()} onSaved={(id) => nav(`/clenove/${id}`)} />}
    </>
  );
}
