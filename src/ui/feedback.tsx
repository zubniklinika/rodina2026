import { clsx } from 'clsx';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './primitives';

// ---------- Toast ----------

type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem { id: number; kind: ToastKind; text: string; action?: { label: string; run: () => void } }
interface ToastApi { show: (text: string, kind?: ToastKind, action?: ToastItem['action']) => void }

const ToastCtx = createContext<ToastApi>({ show: () => {} });
export const useToast = () => useContext(ToastCtx);

// ---------- Confirm ----------

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Pro velmi destruktivní akce: uživatel musí opsat text. */
  requireText?: string;
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmCtx = createContext<ConfirmFn>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export interface PromptOptions { title: string; message?: ReactNode; defaultValue?: string; placeholder?: string; confirmLabel?: string }
type PromptFn = (o: PromptOptions) => Promise<string | null>;
const PromptCtx = createContext<PromptFn>(async () => null);
/** Dialog pro zadání textu (náhrada window.prompt). */
export const usePrompt = () => useContext(PromptCtx);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const show = useCallback<ToastApi['show']>((text, kind = 'success', action) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, kind, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200);
  }, []);

  const [confirm, setConfirm] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const ask = useCallback<ConfirmFn>((o) => new Promise((resolve) => { setTyped(''); setConfirm({ ...o, resolve }); }), []);
  const close = (v: boolean) => { confirm?.resolve(v); setConfirm(null); };

  const [prompt, setPrompt] = useState<(PromptOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [pval, setPval] = useState('');
  const askText = useCallback<PromptFn>((o) => new Promise((resolve) => { setPval(o.defaultValue ?? ''); setPrompt({ ...o, resolve }); }), []);
  const closePrompt = (v: string | null) => { prompt?.resolve(v); setPrompt(null); };

  const icon = { success: <CheckCircle2 size={18} className="text-success" />, error: <XCircle size={18} className="text-danger" />, info: <Info size={18} className="text-accent" />, warning: <AlertTriangle size={18} className="text-warning" /> };

  return (
    <ToastCtx.Provider value={{ show }}>
      <ConfirmCtx.Provider value={ask}>
      <PromptCtx.Provider value={askText}>
        {children}
        {createPortal(
          <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 p-3 safe-top" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="pointer-events-auto flex max-w-[92vw] items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-[14px] shadow-sheet animate-pop">
                {icon[t.kind]}
                <span className="min-w-0">{t.text}</span>
                {t.action && (
                  <button className="ml-1 font-semibold text-accent" onClick={() => { t.action!.run(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>{t.action.label}</button>
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
        {confirm && createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-6" role="alertdialog" aria-modal="true">
            <div className="absolute inset-0 bg-black/40 animate-fade" onClick={() => close(false)} />
            <div className="relative w-full max-w-[340px] overflow-hidden rounded-[14px] bg-surface text-center shadow-sheet animate-pop">
              <div className="px-5 pb-4 pt-5">
                <h2 className="text-[17px] font-semibold">{confirm.title}</h2>
                {confirm.message && <div className="mt-1.5 text-[14px] text-secondary">{confirm.message}</div>}
                {confirm.requireText && (
                  <input
                    className="ds-input mt-3 text-center"
                    autoFocus
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder={`Napište „${confirm.requireText}“`}
                    aria-label="Potvrzovací text"
                  />
                )}
              </div>
              <div className="grid grid-cols-2 border-t border-separator">
                <button className="h-12 border-r border-separator text-[17px] text-accent hover:bg-fill-2" onClick={() => close(false)} autoFocus={!confirm.requireText}>
                  {confirm.cancelLabel ?? 'Zrušit'}
                </button>
                <button
                  className={clsx('h-12 text-[17px] font-semibold hover:bg-fill-2 disabled:opacity-30', confirm.destructive ? 'text-danger' : 'text-accent')}
                  disabled={!!confirm.requireText && typed.trim() !== confirm.requireText}
                  onClick={() => close(true)}
                >
                  {confirm.confirmLabel ?? 'Potvrdit'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
        {prompt && createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-6" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-black/40 animate-fade" onClick={() => closePrompt(null)} />
            <form
              className="relative w-full max-w-[340px] overflow-hidden rounded-[14px] bg-surface text-center shadow-sheet animate-pop"
              onSubmit={(e) => { e.preventDefault(); if (pval.trim()) closePrompt(pval.trim()); }}
            >
              <div className="px-5 pb-4 pt-5">
                <h2 className="text-[17px] font-semibold">{prompt.title}</h2>
                {prompt.message && <div className="mt-1.5 text-[14px] text-secondary">{prompt.message}</div>}
                <input className="ds-input mt-3" autoFocus value={pval} onChange={(e) => setPval(e.target.value)} placeholder={prompt.placeholder} aria-label={prompt.title} />
              </div>
              <div className="grid grid-cols-2 border-t border-separator">
                <button type="button" className="h-12 border-r border-separator text-[17px] text-accent hover:bg-fill-2" onClick={() => closePrompt(null)}>Zrušit</button>
                <button type="submit" disabled={!pval.trim()} className="h-12 text-[17px] font-semibold text-accent hover:bg-fill-2 disabled:opacity-30">{prompt.confirmLabel ?? 'Uložit'}</button>
              </div>
            </form>
          </div>,
          document.body,
        )}
      </PromptCtx.Provider>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

export function Banner({ tone = 'info', children, action }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={clsx('flex items-start gap-3 rounded-card px-4 py-3 text-[14px]',
      tone === 'info' && 'bg-accent-soft text-label',
      tone === 'warning' && 'bg-warning/15 text-label',
      tone === 'danger' && 'bg-danger/12 text-label',
      tone === 'success' && 'bg-success/15 text-label')}>
      <span className="mt-0.5 shrink-0">
        {tone === 'warning' ? <AlertTriangle size={18} className="text-warning" /> : tone === 'danger' ? <XCircle size={18} className="text-danger" /> : tone === 'success' ? <CheckCircle2 size={18} className="text-success" /> : <Info size={18} className="text-accent" />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export { Button };
