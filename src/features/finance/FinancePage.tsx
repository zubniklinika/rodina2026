import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Menu, PageHeader, Segmented } from '../../ui';
import { useNavLabels } from '../../layout/AppShell';
import { navItem } from '../../layout/nav';
import { FinanceOverview } from './Overview';
import { TransactionsTab } from './Transactions';
import { RecurringTab } from './Recurring';
import { AccountsTab, LiabilitiesTab } from './Accounts';
import { AccountForm, LiabilityForm, RecurringForm, TransactionForm } from './forms';

const TABS = [
  { value: 'prehled', label: 'Přehled' },
  { value: 'transakce', label: 'Pohyby' },
  { value: 'pravidelne', label: 'Pravidelné' },
  { value: 'ucty', label: 'Účty' },
  { value: 'zavazky', label: 'Úvěry' },
];

type NewKind = 'income' | 'expense' | 'recurring' | 'account' | 'liability' | null;

export default function FinancePage() {
  const { tab = 'prehled' } = useParams();
  const nav = useNavigate();
  const label = useNavLabels();
  const [creating, setCreating] = useState<NewKind>(null);

  return (
    <>
      <PageHeader title={label(navItem('finance'))}
        actions={
          <Menu trigger={(p) => <Button variant="primary" size="sm" icon={<Plus size={16} />} {...p}>Přidat</Button>}
            items={[
              { label: 'Výdaj', onSelect: () => setCreating('expense') },
              { label: 'Příjem', onSelect: () => setCreating('income') },
              { label: 'Pravidelná platba', onSelect: () => setCreating('recurring') },
              { label: 'Účet / finanční produkt', onSelect: () => setCreating('account') },
              { label: 'Úvěr / závazek', onSelect: () => setCreating('liability') },
            ]} />
        } />
      <Segmented className="mb-5 w-full sm:w-auto" value={tab} onChange={(t) => nav(`/finance/${t}`, { replace: true })} options={TABS} />
      <div key={tab} className="animate-fade">
        {tab === 'prehled' && <FinanceOverview />}
        {tab === 'transakce' && <TransactionsTab />}
        {tab === 'pravidelne' && <RecurringTab />}
        {tab === 'ucty' && <AccountsTab />}
        {tab === 'zavazky' && <LiabilitiesTab />}
      </div>
      {(creating === 'income' || creating === 'expense') && <TransactionForm initial={{ direction: creating }} onClose={() => setCreating(null)} />}
      {creating === 'recurring' && <RecurringForm initial={{}} onClose={() => setCreating(null)} />}
      {creating === 'account' && <AccountForm initial={{}} onClose={() => setCreating(null)} />}
      {creating === 'liability' && <LiabilityForm initial={{}} onClose={() => setCreating(null)} />}
    </>
  );
}
