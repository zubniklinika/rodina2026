import { Download, FileArchive, Lock, Share2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { DATA_TABLES } from '../../db/db';
import { BackupError, exportBackup, readBackup, restoreBackup, type BackupPreview, type ExportResult, type RestoreMode } from '../../lib/backup';
import { downloadBlob } from '../../lib/files';
import { bytes, dateTime, num } from '../../lib/format';
import { useSetting } from '../../lib/hooks';
import { Banner, Button, Card, Field, Group, Input, KV, Row, Segmented, Sheet, Toggle, useConfirm, useToast } from '../../ui';

const TABLE_LABELS: Record<string, string> = {
  members: 'Členové', categories: 'Kategorie', transactions: 'Finanční záznamy', recurring: 'Pravidelné platby', accounts: 'Účty',
  liabilities: 'Závazky', assets: 'Majetek', documents: 'Dokumenty', trips: 'Cesty', events: 'Termíny', inbox: 'Příjem',
  files: 'Soubory', activity: 'Historie', settings: 'Nastavení',
};

export function BackupSection() {
  const [lastBackup] = useSetting<string | null>('lastBackupAt', null);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [encrypt, setEncrypt] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const toast = useToast();

  const [importFile, setImportFile] = useState<File | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [importPw, setImportPw] = useState('');
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<RestoreMode>('replace');
  const [importErr, setImportErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();

  const canShareFiles = typeof navigator !== 'undefined' && !!navigator.canShare;

  const doExport = async () => {
    if (encrypt && pw.length < 8) return toast.show('Heslo musí mít alespoň 8 znaků', 'warning');
    if (encrypt && pw !== pw2) return toast.show('Hesla se neshodují', 'warning');
    setBusy('Připravuji zálohu…');
    try {
      const r = await exportBackup({ includeFiles, password: encrypt ? pw : undefined, onProgress: setBusy });
      setResult(r);
      downloadBlob(r.blob, r.fileName);
      toast.show('Záloha vytvořena');
    } catch (e) {
      toast.show('Zálohu se nepodařilo vytvořit: ' + (e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (!result) return;
    const file = new File([result.blob], result.fileName, { type: 'application/zip' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Záloha RODINA' });
      else downloadBlob(result.blob, result.fileName);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') downloadBlob(result.blob, result.fileName);
    }
  };

  const load = async (file: File, password?: string) => {
    setImportErr(null);
    setBusy('Kontroluji zálohu…');
    try {
      const p = await readBackup(file, password);
      setPreview(p);
      setNeedPw(false);
    } catch (e) {
      if (e instanceof BackupError && (e.code === 'needs-password' || e.code === 'bad-password')) {
        setNeedPw(true);
        if (e.code === 'bad-password') setImportErr(e.message);
      } else {
        setImportErr((e as Error).message);
      }
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async () => {
    if (!preview) return;
    const ok = await confirm(mode === 'replace'
      ? { title: 'Nahradit všechna data?', message: 'Všechna současná data v tomto zařízení budou nahrazena obsahem zálohy. Doporučujeme nejprve vytvořit zálohu aktuálních dat.', confirmLabel: 'Obnovit', destructive: true, requireText: 'OBNOVIT' }
      : { title: 'Sloučit zálohu s daty?', message: 'Záznamy ze zálohy se přidají; záznamy se stejným ID budou přepsány verzí ze zálohy.', confirmLabel: 'Sloučit' });
    if (!ok) return;
    setBusy('Obnovuji data…');
    try {
      await restoreBackup(preview, mode);
      toast.show('Data byla obnovena');
      closeImport();
    } catch (e) {
      toast.show('Obnova selhala, původní data zůstala zachována: ' + (e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const closeImport = () => { setImportFile(null); setPreview(null); setNeedPw(false); setImportPw(''); setImportErr(null); };

  return (
    <>
      <Banner>
        <b>Jak zálohovat do iCloud Drive:</b> vytvořte zálohu a v nabídce sdílení zvolte <i>Uložit do souborů</i> → <i>iCloud Drive</i> (na Macu vyberte složku iCloud Drive při stahování).
        Pro obnovu zvolte <i>Importovat zálohu</i> a vyberte soubor z iCloud Drive. Automatická synchronizace přes iCloud není u webové aplikace možná – zálohujte proto pravidelně ručně.
      </Banner>

      <Group title="Vytvořit zálohu" className="mt-6" footer={lastBackup ? `Poslední záloha: ${dateTime(lastBackup)}` : 'Zatím nebyla vytvořena žádná záloha.'}>
        <div className="space-y-3 px-4 py-3">
          <Toggle checked={includeFiles} onChange={setIncludeFiles} label="Zahrnout přílohy a fotografie" description="Bez příloh je záloha menší, ale neobsahuje soubory." />
          <Toggle checked={encrypt} onChange={setEncrypt} label="Šifrovat heslem" description="AES-256 (Web Crypto). Bez hesla zálohu nelze obnovit!" />
          {encrypt && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Heslo (min. 8 znaků)"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
              <Field label="Heslo znovu" error={pw2 && pw !== pw2 ? 'Hesla se neshodují' : null}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            </div>
          )}
          <Button variant="primary" block icon={<Download size={16} />} onClick={doExport} disabled={!!busy}>{busy ?? 'Vytvořit a stáhnout zálohu'}</Button>
        </div>
      </Group>

      {result && (
        <Card className="mb-6">
          <div className="flex items-start gap-3">
            <FileArchive size={22} className="mt-0.5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{result.fileName}</p>
              <p className="text-[13px] text-secondary">{bytes(result.blob.size)} · {result.manifest.totalFiles} souborů · {num(Object.entries(result.manifest.counts).filter(([k]) => k !== 'activity' && k !== 'settings').reduce((s, [, v]) => s + v, 0))} záznamů</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {canShareFiles && <Button variant="tinted" icon={<Share2 size={16} />} onClick={share}>Uložit do Souborů / iCloud</Button>}
            <Button icon={<Download size={16} />} onClick={() => downloadBlob(result.blob, result.fileName)}>Stáhnout znovu</Button>
          </div>
        </Card>
      )}

      <Group title="Obnovit ze zálohy" footer="Před zápisem se ověří verze, kontrolní součty a struktura dat. Při chybě zůstanou současná data beze změny.">
        <Row icon={<Upload size={18} className="text-accent" />} title="Importovat zálohu (.zip)" onClick={() => input.current?.click()} />
      </Group>
      <input ref={input} type="file" accept=".zip,application/zip,application/x-zip-compressed" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setImportFile(f); load(f); } }} />

      <Sheet open={!!importFile} onClose={closeImport} title="Obnovení zálohy" size="md">
        {busy && <p className="py-6 text-center text-secondary">{busy}</p>}
        {importErr && <Banner tone="danger">{importErr}</Banner>}
        {needPw && !busy && (
          <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (importFile) load(importFile, importPw); }}>
            <p className="flex items-center gap-2 text-[15px]"><Lock size={16} />Záloha je zašifrovaná.</p>
            <Field label="Heslo"><Input type="password" autoFocus value={importPw} onChange={(e) => setImportPw(e.target.value)} /></Field>
            <Button type="submit" variant="primary" block>Odemknout</Button>
          </form>
        )}
        {preview && !busy && (
          <div className="space-y-5">
            <Group title="Záloha">
              <KV label="Vytvořeno">{dateTime(preview.manifest.exportedAt)}</KV>
              <KV label="Verze aplikace">{preview.manifest.appVersion}</KV>
              <KV label="Verze databáze">{preview.manifest.schemaVersion}</KV>
              <KV label="Šifrovaná">{preview.encrypted ? 'Ano' : 'Ne'}</KV>
              <KV label="Přílohy">{preview.fileBlobs.size} souborů ({bytes(preview.manifest.totalFileBytes)})</KV>
            </Group>
            <Group title="Obsah">
              {DATA_TABLES.filter((t) => t !== 'activity' && t !== 'settings' && preview.data[t].length).map((t) => <KV key={t} label={TABLE_LABELS[t]}>{num(preview.data[t].length)}</KV>)}
            </Group>
            {preview.problems.length > 0
              ? <Banner tone="warning"><b>Kontrola integrity našla problémy:</b><ul className="mt-1 list-disc pl-5">{preview.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul></Banner>
              : <Banner tone="success">Kontrola integrity proběhla bez chyb.</Banner>}
            <div>
              <Segmented className="w-full" value={mode} onChange={setMode} options={[{ value: 'replace', label: 'Nahradit současná data' }, { value: 'merge', label: 'Sloučit' }]} />
            </div>
            <Button variant={mode === 'replace' ? 'danger' : 'primary'} block onClick={doRestore}>{mode === 'replace' ? 'Obnovit a nahradit data' : 'Sloučit se současnými daty'}</Button>
          </div>
        )}
      </Sheet>
    </>
  );
}
