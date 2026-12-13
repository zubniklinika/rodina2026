import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, FolderInput, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { updateRecord, updateWithFiles } from '../../db/repo';
import type { Receipt } from '../../db/types';
import { dateLong, dateTime, money } from '../../lib/format';
import { useCategoryMap, useMemberMap } from '../../lib/hooks';
import { Badge, Button, Card, EmptyState, Group, KV, PageHeader, ProgressBar, Row, useToast } from '../../ui';
import { Attachments } from '../../components/Attachments';
import { MemberAvatar, memberName } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { ReceiptForm } from './ReceiptForm';
import { splitByCategory } from './parse';
import { addToFinance, CatIcon, FOLDER_LABEL, PAYMENT_LABEL, shopName, warrantyLeft, warrantyState } from './shared';

const SOURCE: Record<string, string> = { scan: 'naskenováno', file: 'ze souboru', email: 'z e-mailu', manual: 'zadáno ručně', import: 'převod ze staré aplikace' };

export default function ReceiptDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = useBack('/uctenky');
  const r = useLiveQuery(() => db.receipts.get(id), [id]);
  const cats = useCategoryMap('receipt');
  const members = useMemberMap();
  const asset = useLiveQuery(() => (r?.assetId ? db.assets.get(r.assetId) : undefined), [r?.assetId]);
  const tx = useLiveQuery(() => (r?.transactionId ? db.transactions.get(r.transactionId) : undefined), [r?.transactionId]);
  const [editing, setEditing] = useState(false);
  const toast = useToast();

  if (r === undefined) return null;
  if (!r) return <EmptyState title="Účtenka nebyla nalezena" action={<Button onClick={() => nav('/uctenky')}>Zpět</Button>} />;

  const cat = cats.get(r.categoryId ?? '');
  const split = [...splitByCategory(r).entries()].sort((a, b) => b[1] - a[1]);
  const ws = warrantyState(r);
  const toFinance = async () => {
    await addToFinance(r);
    toast.show('Zapsáno do výdajů', 'success', { label: 'Zobrazit', run: () => nav('/finance/transakce') });
  };
  const moveFolder = () => updateRecord<Receipt>('receipts', r.id, { folder: r.folder === 'kids' ? 'private' : 'kids' }).then(() => toast.show(`Přesunuto do složky ${FOLDER_LABEL[r.folder === 'kids' ? 'private' : 'kids']}`));

  return (
    <>
      <PageHeader title={shopName(r.title)}
        subtitle={<span className="flex flex-wrap items-center gap-2">{dateLong(r.date)} · {FOLDER_LABEL[r.folder]}{r.archived ? <Badge>Archivováno</Badge> : null}</span>}
        back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={back}>Účtenky</Button>}
        actions={<>
          <Button size="sm" onClick={() => setEditing(true)}>Upravit</Button>
          <RecordMenu entity="receipts" record={r} onEdit={() => setEditing(true)} afterDelete={() => nav('/uctenky')} afterDuplicate={(nid) => nav(`/uctenky/${nid}`)}
            extra={[
              { label: r.folder === 'kids' ? 'Přesunout do Soukromé' : 'Přesunout do Děti', icon: <FolderInput size={16} />, onSelect: moveFolder },
              { label: 'Zapsat do výdajů', icon: <Wallet size={16} />, onSelect: toFinance, hidden: !!tx },
            ]} />
        </>} />

      <div className="grid grid-cols-1 gap-x-6 lg:grid-cols-2">
        <div className="min-w-0">
          <Card className="mb-6">
            <div className="flex items-center gap-3">
              <CatIcon cat={cat} size={48} />
              <div className="min-w-0 flex-1">
                <p className="tabular text-[32px] font-bold leading-tight tracking-tight">{money(r.amount, r.currency)}</p>
                <p className="truncate text-[14px] text-secondary">{[cat?.name ?? 'Bez kategorie', r.paymentMethod && PAYMENT_LABEL[r.paymentMethod]].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            {r.description && <p className="mt-3 text-[15px]">{r.description}</p>}
            {r.warrantyUntil && (
              <div className="mt-4 rounded-[12px] bg-fill/70 p-3">
                <div className="flex justify-between gap-2 text-[14px]">
                  <span className="font-medium">Záruka do {dateLong(r.warrantyUntil)}</span>
                  <span className={ws === 'expired' ? 'text-secondary' : ws === 'soon' ? 'text-warning' : 'text-success'}>{warrantyLeft(r.warrantyUntil)}</span>
                </div>
              </div>
            )}
            {!tx && r.currency === 'CZK' && (
              <Button size="sm" className="mt-4" icon={<Wallet size={15} />} onClick={toFinance}>Zapsat do výdajů ve financích</Button>
            )}
            {tx && <p className="mt-4 text-[13px] text-secondary">Zapsáno ve financích jako výdaj „{tx.title}“.</p>}
          </Card>

          {split.length > 1 && (
            <Group title="Rozdělení do kategorií">
              {split.map(([k, v]) => {
                const c = cats.get(k);
                return (
                  <Row key={k} icon={<CatIcon cat={c} size={30} />}
                    title={<span className="flex justify-between gap-2"><span className="truncate">{c?.name ?? 'Bez kategorie'}</span><span className="tabular whitespace-nowrap">{money(v, r.currency)}</span></span>}
                    subtitle={<span className="mt-1 block"><ProgressBar value={v / Math.max(1, r.amount)} color={c?.color} /></span>} />
                );
              })}
            </Group>
          )}

          {r.items.length > 0 && (
            <Group title={`Položky (${r.items.length})`}>
              {r.items.map((it) => {
                const c = cats.get(it.categoryId ?? '') ?? cat;
                return (
                  <Row key={it.id} title={it.name}
                    subtitle={<span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c?.color ?? '#8e8e93' }} />{c?.name ?? 'Bez kategorie'}{it.qty !== 1 && <> · {String(it.qty).replace('.', ',')} ×</>}</span>}
                    value={<span className={it.price < 0 ? 'text-success' : 'text-label'}>{money(it.price, r.currency)}</span>} />
                );
              })}
            </Group>
          )}

          {r.note && <Group title="Poznámka"><div className="whitespace-pre-line px-4 py-3 text-[15px]">{r.note}</div></Group>}
        </div>
        <div className="min-w-0">
          <Attachments ids={r.attachments} onChange={(attachments) => updateWithFiles<Receipt>('receipts', r.id, { attachments })} title="Fotka účtenky, faktura" />
          <div className="h-6" />
          <Group title="Údaje">
            <KV label="Obchod">{r.title}</KV>
            <KV label="Datum nákupu">{dateLong(r.date)}</KV>
            <KV label="Složka">{FOLDER_LABEL[r.folder]}</KV>
            {r.invoiceNumber && <KV label="Číslo dokladu">{r.invoiceNumber}</KV>}
            {r.ico && <KV label="IČO">{r.ico}</KV>}
            {asset && <KV label="Majetek"><button type="button" className="text-accent" onClick={() => nav(`/majetek/${asset.id}`)}>{asset.name}</button></KV>}
            {r.source && <KV label="Přidáno">{SOURCE[r.source] ?? r.source}, {dateTime(r.createdAt)}</KV>}
          </Group>
          {r.memberId && (
            <Group title="Pro koho">
              <Row to={`/clenove/${r.memberId}`} icon={<MemberAvatar member={members.get(r.memberId)} size={30} />} title={memberName(members.get(r.memberId)) || 'Neznámý člen'} />
            </Group>
          )}
        </div>
      </div>
      {editing && <ReceiptForm initial={r} onClose={() => setEditing(false)} />}
    </>
  );
}
