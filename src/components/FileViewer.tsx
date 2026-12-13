import { ChevronLeft, ChevronRight, Download, Loader2, Share, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../db/db';
import type { FileMeta, ID } from '../db/types';
import { downloadBlob, getBlob } from '../lib/files';

type Loaded = { meta: FileMeta; blob: Blob; url: string };
const kindOf = (m: FileMeta) => m.type === 'application/pdf' || /\.pdf$/i.test(m.name) ? 'pdf'
  : m.type.startsWith('image/') && !m.type.includes('svg') ? 'image'
  : m.type === 'text/plain' ? 'text'
  : m.type.startsWith('video/') ? 'video' : m.type.startsWith('audio/') ? 'audio' : 'other';

/** Celoobrazovkový prohlížeč souborů; vložen jednou v aplikaci. */
export function FileViewerHost() {
  const [state, setState] = useState<{ id: ID; all: ID[] } | null>(null);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ id: ID; all?: ID[] }>).detail; setState({ id: d.id, all: d.all?.length ? d.all : [d.id] }); };
    window.addEventListener('rodina:view-file', on);
    return () => window.removeEventListener('rodina:view-file', on);
  }, []);
  if (!state) return null;
  return createPortal(<Viewer key={state.id} id={state.id} all={state.all} onNavigate={(id) => setState({ ...state, id })} onClose={() => setState(null)} />, document.body);
}

function Viewer({ id, all, onNavigate, onClose }: { id: ID; all: ID[]; onNavigate: (id: ID) => void; onClose: () => void }) {
  const [file, setFile] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const idx = all.indexOf(id);
  const prev = idx > 0 ? all[idx - 1] : null, next = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;

  useEffect(() => {
    let url = '';
    (async () => {
      const meta = await db.files.get(id); const blob = await getBlob(id);
      if (!meta || !blob) { setError('Soubor nebyl nalezen.'); return; }
      url = URL.createObjectURL(blob);
      setFile({ meta, blob, url });
    })().catch((e: Error) => setError(e.message));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && prev) onNavigate(prev);
      if (e.key === 'ArrowRight' && next) onNavigate(next);
    };
    window.addEventListener('keydown', onKey);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = o; };
  }, [prev, next, onClose, onNavigate]);

  const share = async () => {
    if (!file) return;
    const f = new File([file.blob], file.meta.name, { type: file.meta.type || 'application/octet-stream' });
    if (navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], title: file.meta.name }); } catch { /* zrušeno */ }
    } else downloadBlob(file.blob, file.meta.name);
  };

  const kind = file ? kindOf(file.meta) : null;
  return (
    <div role="dialog" aria-modal aria-label={file?.meta.name ?? 'Soubor'} className="fixed inset-0 z-[80] flex flex-col bg-black text-white animate-fade">
      <div className="flex shrink-0 items-center gap-2 px-3 pb-2" style={{ paddingTop: 'max(env(safe-area-inset-top), 10px)' }}>
        <button type="button" onClick={onClose} aria-label="Zavřít" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 active:bg-white/25"><X size={20} /></button>
        <p className="min-w-0 flex-1 truncate text-center text-[15px] font-medium">{file?.meta.name ?? ''}{all.length > 1 ? <span className="text-white/60"> · {idx + 1}/{all.length}</span> : null}</p>
        <button type="button" onClick={share} disabled={!file} aria-label="Sdílet nebo uložit" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 active:bg-white/25 disabled:opacity-40"><Share size={19} /></button>
      </div>
      <div className="relative min-h-0 flex-1">
        {error && <p className="p-8 text-center text-white/80">{error}</p>}
        {!file && !error && <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin" /></div>}
        {file && kind === 'image' && !imgFailed && (
          <div className="h-full overflow-auto" style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
            <img src={file.url} alt={file.meta.name} onError={() => setImgFailed(true)} className="mx-auto h-full w-full object-contain" />
          </div>
        )}
        {file && kind === 'pdf' && <PdfPages blob={file.blob} />}
        {file && kind === 'text' && <iframe title={file.meta.name} src={file.url} sandbox="" className="h-full w-full bg-white" />}
        {file && kind === 'video' && <video src={file.url} controls playsInline className="h-full w-full object-contain" />}
        {file && kind === 'audio' && <div className="flex h-full items-center justify-center"><audio src={file.url} controls /></div>}
        {file && (kind === 'other' || (kind === 'image' && imgFailed)) && (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
            <p className="text-white/80">Tento typ souboru nejde zobrazit přímo v aplikaci.</p>
            <button type="button" onClick={share} className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[15px] font-semibold text-black"><Download size={17} />Otevřít jinde / uložit</button>
          </div>
        )}
        {prev && <button type="button" aria-label="Předchozí" onClick={() => onNavigate(prev)} className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/25 backdrop-blur"><ChevronLeft /></button>}
        {next && <button type="button" aria-label="Další" onClick={() => onNavigate(next)} className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/25 backdrop-blur"><ChevronRight /></button>}
      </div>
    </div>
  );
}

/** Všechny stránky PDF vykreslené přes pdf.js (iOS v aplikaci na ploše PDF sám nezobrazí). */
function PdfPages({ blob }: { blob: Blob }) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
      const el = box.current; if (!el || cancelled) return;
      el.innerHTML = '';
      const width = Math.min(el.clientWidth - 16, 1100);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (width / base.width) * dpr });
        const c = document.createElement('canvas');
        c.width = vp.width; c.height = vp.height;
        c.style.width = `${width}px`; c.style.height = `${vp.height / dpr}px`;
        c.className = 'mx-auto mb-3 block bg-white shadow-lg';
        el.appendChild(c);
        await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp }).promise;
        if (n === 1) setStatus('ok');
      }
      if (!cancelled) setStatus('ok');
    })().catch(() => !cancelled && setStatus('error'));
    return () => { cancelled = true; };
  }, [blob]);
  return (
    <div className="h-full overflow-auto py-2" style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
      {status === 'loading' && <div className="flex justify-center py-10"><Loader2 className="animate-spin" /></div>}
      {status === 'error' && <p className="p-8 text-center text-white/80">PDF se nepodařilo zobrazit. Použijte tlačítko Sdílet vpravo nahoře.</p>}
      <div ref={box} />
    </div>
  );
}
