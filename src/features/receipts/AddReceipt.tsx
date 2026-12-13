import { Camera, FileUp, Loader2, Mail, PencilLine, Plus, ScanText } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import type { Receipt, ReceiptFolder, ReceiptSource } from '../../db/types';
import { addFiles } from '../../lib/files';
import { uid } from '../../lib/id';
import { Banner, Button, Field, Menu, ProgressBar, Segmented, Sheet, TextArea, useToast } from '../../ui';
import { parseReceiptText, RC, type ParsedReceipt } from './parse';
import { ocrImage, parseEml, pdfText, type EmailContent } from './read';

const today = () => new Date().toISOString().slice(0, 10);
const plusYears = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00'); d.setFullYear(d.getFullYear() + n); return d.toISOString().slice(0, 10); };

export interface Prefill { initial: Partial<Receipt>; notice: ReactNode }

/** Návrh účtenky z rozpoznaného textu. */
function toInitial(p: ParsedReceipt, extra: { folder: ReceiptFolder; source: ReceiptSource; attachments: string[]; fallbackTitle?: string; fallbackDate?: string }): Partial<Receipt> {
  const date = p.date ?? extra.fallbackDate ?? today();
  const warranty = [RC.electronics, RC.furniture].includes(p.categoryId as never) ? plusYears(date, 2) : undefined;
  return {
    title: p.merchant ?? extra.fallbackTitle ?? '', date, amount: p.total, currency: p.currency, categoryId: p.categoryId,
    paymentMethod: p.paymentMethod, ico: p.ico, invoiceNumber: p.invoiceNumber, warrantyUntil: warranty, folder: extra.folder, source: extra.source,
    attachments: extra.attachments, items: p.items.map((it) => ({ id: uid(), name: it.name, qty: it.qty, price: it.price, categoryId: it.categoryId === p.categoryId ? null : it.categoryId })),
  };
}

function Notice({ p, what }: { p: ParsedReceipt; what: string }) {
  const found = [p.merchant && 'obchod', p.date && 'datum', p.total != null && 'částku', p.items.length > 0 && `${p.items.length} položek`].filter(Boolean);
  return (
    <Banner tone={p.confidence >= 0.75 ? 'info' : 'warning'}>
      {found.length ? <>Z {what} jsem přečetl {found.join(', ')}. Zkontrolujte prosím údaje před uložením.</> : <>Z {what} se nepodařilo přečíst údaje – vyplňte je prosím ručně. Soubor je přiložený.</>}
    </Banner>
  );
}

/** Tlačítko Přidat s nabídkou: Naskenovat, Ze souboru, Z e-mailu, Ručně. */
export function AddReceiptMenu({ folder, onReady, compact, autoOpen }: { folder: ReceiptFolder; onReady: (p: Prefill) => void; compact?: boolean; autoOpen?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ label: string; ratio?: number } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const toast = useToast();
  const progress = (label: string, ratio?: number) => setBusy({ label, ratio });

  /** Uloží soubory, přečte první obrázek / PDF a otevře formulář s návrhem. */
  const fromFiles = async (list: FileList | File[] | null, source: ReceiptSource, extra: { email?: EmailContent } = {}) => {
    const files = [...(list ?? [])];
    if (!files.length && !extra.email) return;
    setBusy({ label: 'Ukládám…' });
    try {
      const { added, errors } = await addFiles(files);
      errors.forEach((e) => toast.show(e, 'error'));
      let text = '';
      const readable = files.find((f) => f.type.startsWith('image/') || f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
      try {
        if (extra.email?.text) text = extra.email.text;
        // U e-mailu má přednost PDF faktura v příloze (bývá přesnější než text e-mailu).
        if (readable && (!text || readable.type === 'application/pdf' || /\.pdf$/i.test(readable.name))) {
          const t = readable.type.startsWith('image/') ? await ocrImage(readable, progress) : await pdfText(readable, progress);
          text = extra.email?.text && t.trim().length < 30 ? extra.email.text : t + (extra.email?.text ? `\n${extra.email.text}` : '');
        }
      } catch (e) {
        toast.show('Text se nepodařilo přečíst: ' + (e as Error).message, 'warning');
      }
      const p = parseReceiptText(text, { merchantHint: extra.email?.fromName });
      const what = source === 'scan' ? 'fotky' : source === 'email' ? 'e-mailu' : 'souboru';
      onReady({
        initial: toInitial(p, { folder, source, attachments: added.map((a) => a.id), fallbackTitle: extra.email?.fromName ?? (readable ? '' : undefined), fallbackDate: extra.email?.date }),
        notice: <div className="mb-4"><Notice p={p} what={what} /></div>,
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Menu defaultOpen={autoOpen} trigger={(p) => <Button variant="primary" size="sm" icon={<Plus size={16} />} {...p}>{compact ? 'Přidat' : 'Přidat účtenku'}</Button>}
        items={[
          { label: 'Naskenovat fotoaparátem', icon: <Camera size={16} />, onSelect: () => camera.current?.click() },
          { label: 'Ze souboru (fotka, PDF)', icon: <FileUp size={16} />, onSelect: () => file.current?.click() },
          { label: 'Z e-mailu', icon: <Mail size={16} />, onSelect: () => setEmailOpen(true) },
          { label: 'Zadat ručně', icon: <PencilLine size={16} />, onSelect: () => onReady({ initial: { folder, source: 'manual' }, notice: null }) },
        ]} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Vyfotit účtenku"
        onChange={(e) => { fromFiles(e.target.files, 'scan'); e.target.value = ''; }} />
      <input ref={file} type="file" accept="image/*,application/pdf,.pdf,.heic" multiple className="hidden" aria-label="Vybrat soubor účtenky"
        onChange={(e) => { fromFiles(e.target.files, 'file'); e.target.value = ''; }} />
      {emailOpen && <EmailSheet onClose={() => setEmailOpen(false)} onSubmit={(email, files) => { setEmailOpen(false); fromFiles(files, 'email', { email }); }} />}
      {busy && (
        <Sheet open onClose={() => {}} title="Načítám účtenku" size="sm">
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent"><ScanText size={28} /></span>
            <p className="flex items-center gap-2 text-[15px]"><Loader2 size={16} className="animate-spin" />{busy.label}</p>
            {busy.ratio != null && <div className="w-full max-w-[260px]"><ProgressBar value={busy.ratio} /></div>}
            <p className="text-[13px] text-secondary">Vše probíhá jen v tomto zařízení.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Přidání z e-mailu: vložený text (iPhone: Pošta → zkopírovat) nebo soubor .eml (počítač: přetáhnout / uložit e-mail). */
function EmailSheet({ onClose, onSubmit }: { onClose: () => void; onSubmit: (email: EmailContent, files: File[]) => void }) {
  const [mode, setMode] = useState<'text' | 'eml'>('text');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const eml = useRef<HTMLInputElement>(null);
  const att = useRef<HTMLInputElement>(null);

  const readEml = async (f?: File) => {
    if (!f) return;
    try {
      const raw = await f.text();
      const parsed = parseEml(raw);
      if (!parsed.text && !parsed.attachments.length) { setError('V souboru jsem nenašel text ani přílohy e-mailu.'); return; }
      onSubmit(parsed, parsed.attachments);
    } catch {
      setError('Soubor se nepodařilo přečíst. Je to e-mail ve formátu .eml?');
    }
  };

  return (
    <Sheet open onClose={onClose} title="Účtenka z e-mailu" size="md"
      leading={<Button variant="plain" onClick={onClose}>Zrušit</Button>}
      trailing={mode === 'text' ? <Button variant="plain" className="font-semibold" disabled={!text.trim() && !files.length}
        onClick={() => onSubmit({ text, attachments: [] }, files)}>Načíst</Button> : undefined}>
      <Segmented value={mode} onChange={setMode} className="mb-4 w-full" options={[{ value: 'text', label: 'Vložit text e-mailu' }, { value: 'eml', label: 'Soubor .eml' }]} />
      {mode === 'text' ? (
        <div className="space-y-4">
          <p className="text-[14px] text-secondary">V aplikaci Pošta otevřete potvrzení objednávky nebo fakturu, podržte prst na textu, zvolte <b>Vybrat vše</b> → <b>Kopírovat</b> a vložte ho sem. Obchod, datum, částku a položky doplním sám.</p>
          <Field label="Text e-mailu"><TextArea rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="Sem vložte text e-mailu…" /></Field>
          <div>
            <Button size="sm" icon={<FileUp size={15} />} onClick={() => att.current?.click()}>Přiložit fakturu z e-mailu (PDF, fotka)</Button>
            <input ref={att} type="file" multiple accept="image/*,application/pdf,.pdf" className="hidden" onChange={(e) => { setFiles([...files, ...(e.target.files ?? [])]); e.target.value = ''; }} />
            {files.length > 0 && <p className="mt-2 text-[13px] text-secondary">Přiloženo: {files.map((f) => f.name).join(', ')}</p>}
            <p className="mt-2 text-[12px] text-tertiary">Přílohu z Pošty nejdřív uložte do Souborů (podržet přílohu → Uložit do Souborů).</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-[14px] text-secondary">Na počítači e-mail uložte jako soubor (.eml) – v Outlooku, Gmailu („Stáhnout zprávu“) nebo v Apple Mailu přetažením. Načtu text e-mailu i přiložené faktury.</p>
          <Button icon={<Mail size={16} />} onClick={() => eml.current?.click()}>Vybrat soubor .eml</Button>
          <input ref={eml} type="file" accept=".eml,message/rfc822" className="hidden" onChange={(e) => { readEml(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}
      {error && <p className="mt-3 text-[13px] text-danger" role="alert">{error}</p>}
    </Sheet>
  );
}
