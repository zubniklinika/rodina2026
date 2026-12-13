import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../../db/db';
import { updateRecord, updateWithFiles } from '../../db/repo';
import type { Asset, Valuation } from '../../db/types';
import { date, dateLong, money } from '../../lib/format';
import { todayStr, uid } from '../../lib/id';
import { useCategoryMap, useMemberMap } from '../../lib/hooks';
import { Badge, Button, Card, EmptyState, Field, FormGrid, Group, IconButton, Input, KV, MoneyInput, PageHeader, Row, SectionTitle, Sheet, Stat, useConfirm } from '../../ui';
import { ValueHistoryChart } from '../../components/charts';
import { Attachments, Photos } from '../../components/Attachments';
import { CustomFieldRows, MemberAvatar, categoryPath, memberName } from '../../components/pickers';
import { RecordMenu, useBack } from '../../components/records';
import { AssetForm } from './AssetForm';
import { ASSET_TYPES } from './shared';

function ValuationSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const [d, setD] = useState(todayStr());
  const [value, setValue] = useState<number | ''>(asset.currentValue);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) return setErr('Zadejte hodnotu.');
    const valuations = [...asset.valuations, { id: uid(), date: d, value: Number(value), note }].sort((a, b) => a.date.localeCompare(b.date));
    const latest = valuations[valuations.length - 1];
    await updateRecord<Asset>('assets', asset.id, { valuations, currentValue: latest.value });
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title="Nové ocenění" size="sm" trailing={<Button variant="plain" className="font-semibold" onClick={save}>Uložit</Button>}>
      <div className="space-y-4">
        <FormGrid>
          <Field label="Datum"><Input type="date" value={d} onChange={(e) => setD(e.target.value)} /></Field>
          <Field label="Hodnota" error={err}><MoneyInput value={value} onChange={(v) => { setValue(v); setErr(null); }} /></Field>
        </FormGrid>
        <Field label="Poznámka" hint="např. znalecký posudek, tržní odhad"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-[13px] text-secondary">Nejnovější ocenění se automaticky použije jako aktuální hodnota.</p>
      </div>
    </Sheet>
  );
}

export default function AssetDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = useBack('/majetek');
  const a = useLiveQuery(() => db.assets.get(id), [id]);
  const members = useMemberMap();
  const cats = useCategoryMap('asset');
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [valuating, setValuating] = useState(false);

  if (a === undefined) return null;
  if (!a) return <EmptyState title="Majetek nebyl nalezen" action={<Button onClick={() => nav('/majetek')}>Zpět</Button>} />;
  const T = ASSET_TYPES[a.type];
  const diff = a.purchasePrice ? a.currentValue - a.purchasePrice : null;

  const removeValuation = async (v: Valuation) => {
    if (!(await confirm({ title: 'Smazat ocenění?', message: `${date(v.date)} · ${money(v.value)}`, confirmLabel: 'Smazat', destructive: true }))) return;
    const valuations = a.valuations.filter((x) => x.id !== v.id);
    await updateRecord<Asset>('assets', a.id, { valuations, currentValue: valuations.length ? valuations[valuations.length - 1].value : a.currentValue });
  };

  return (
    <>
      <PageHeader title={a.name} subtitle={<span className="flex items-center gap-2">{T.label}{a.archived ? <Badge>Archivováno</Badge> : null}</span>}
        back={<Button variant="plain" icon={<ChevronLeft size={20} />} onClick={back}>Majetek</Button>}
        actions={<>
          <Button size="sm" onClick={() => setEditing(true)}>Upravit</Button>
          <RecordMenu entity="assets" record={a} onEdit={() => setEditing(true)} afterDelete={() => nav('/majetek')} afterDuplicate={(nid) => nav(`/majetek/${nid}`)} />
        </>} />

      <Card className="mb-6 grid grid-cols-2 gap-5 sm:grid-cols-3">
        <Stat label="Aktuální hodnota" value={money(a.currentValue)} />
        <Stat label="Pořizovací cena" value={a.purchasePrice !== undefined ? money(a.purchasePrice) : '—'} hint={a.acquiredDate ? date(a.acquiredDate) : undefined} />
        {diff !== null && <Stat label="Změna" value={money(diff, 'CZK', { sign: true })} tone={diff >= 0 ? 'positive' : 'negative'} hint={a.purchasePrice ? `${((diff / a.purchasePrice) * 100).toFixed(1)} %` : undefined} />}
      </Card>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <div>
          <Card className="mb-6">
            <div className="mb-2 flex items-center justify-between"><SectionTitle className="!mb-0 !px-0">Vývoj hodnoty</SectionTitle>
              <Button size="sm" variant="tinted" icon={<Plus size={15} />} onClick={() => setValuating(true)}>Ocenění</Button></div>
            <ValueHistoryChart data={a.valuations.map((v) => ({ date: v.date, label: date(v.date, { month: 'short', year: '2-digit' }), value: v.value }))} />
          </Card>
          <Group title="Historie ocenění">
            {[...a.valuations].reverse().map((v) => (
              <Row key={v.id} title={money(v.value)} subtitle={[dateLong(v.date), v.note].filter(Boolean).join(' · ')}
                trailing={<IconButton label="Smazat ocenění" className="text-danger" onClick={() => removeValuation(v)}><Trash2 size={16} /></IconButton>} />
            ))}
            {!a.valuations.length && <Row title="Zatím žádná ocenění" muted />}
          </Group>
        </div>
        <div>
          <Group title="Údaje">
            <KV label="Typ">{T.label}</KV>
            <KV label="Kategorie">{categoryPath(a.categoryId, cats) || '—'}</KV>
            <KV label="Datum pořízení">{a.acquiredDate ? dateLong(a.acquiredDate) : '—'}</KV>
            <CustomFieldRows entity="assets" value={a.custom} />
            {a.note && <div className="whitespace-pre-line px-4 py-3 text-[15px]">{a.note}</div>}
          </Group>
          <Group title="Vlastníci">
            {a.ownerIds.map((oid) => {
              const m = members.get(oid);
              return <Row key={oid} to={`/clenove/${oid}`} icon={<MemberAvatar member={m} size={30} />} title={memberName(m) || 'Neznámý člen'} value={a.ownerShares?.[oid] ? `${a.ownerShares[oid]} %` : undefined} />;
            })}
            {!a.ownerIds.length && <Row title="Vlastník není uveden" muted onClick={() => setEditing(true)} />}
          </Group>
        </div>
      </div>
      <div className="space-y-6">
        <Photos ids={a.photoIds} onChange={(photoIds) => updateWithFiles<Asset>('assets', a.id, { photoIds })} />
        <Attachments ids={a.attachments} onChange={(attachments) => updateWithFiles<Asset>('assets', a.id, { attachments })} title="Dokumenty" />
      </div>
      {editing && <AssetForm initial={a} onClose={() => setEditing(false)} />}
      {valuating && <ValuationSheet asset={a} onClose={() => setValuating(false)} />}
    </>
  );
}
