import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Akce vlevo v záhlaví (např. Zrušit) a vpravo (Uložit). */
  leading?: ReactNode;
  trailing?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

let openCount = 0;

/** Modální list: na mobilu vyjíždí zespodu, na větších displejích je uprostřed. */
export function Sheet({ open, onClose, title, children, footer, leading, trailing, size = 'md' }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    openCount++;
    document.body.style.overflow = 'hidden';
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        // zavře jen nejvrchnější list
        const sheets = document.querySelectorAll('[data-sheet]');
        if (sheets[sheets.length - 1] === ref.current) onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    const focusTimer = setTimeout(() => {
      // Nepřebírat fokus, pokud uživatel už v listu pracuje.
      const active = document.activeElement;
      if (ref.current && active && active !== ref.current && ref.current.contains(active)) return;
      const el = ref.current?.querySelector<HTMLElement>('[autofocus], input:not([type=hidden]):not([type=file]), textarea, select');
      if (el && window.matchMedia('(pointer: fine)').matches) el.focus();
      else ref.current?.focus();
    }, 50);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      openCount--;
      if (openCount <= 0) document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/35 animate-fade" onClick={onClose} />
      <div
        ref={ref}
        data-sheet
        tabIndex={-1}
        className={clsx(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[14px] bg-bg shadow-sheet outline-none animate-sheet sm:rounded-[14px]',
          size === 'sm' && 'sm:max-w-md',
          size === 'md' && 'sm:max-w-xl',
          size === 'lg' && 'sm:max-w-3xl',
          size === 'xl' && 'sm:max-w-5xl',
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-separator bg-surface/80 px-2 backdrop-blur">
          <div className="flex min-w-[72px] justify-start">{leading ?? <button type="button" onClick={onClose} aria-label="Zavřít" className="rounded-full p-2 text-secondary hover:bg-fill-2"><X size={20} /></button>}</div>
          <h2 className="truncate text-center text-[17px] font-semibold">{title}</h2>
          <div className="flex min-w-[72px] justify-end">{trailing}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
        {footer && <div className="shrink-0 border-t border-separator bg-surface px-4 py-3 safe-bottom sm:px-6">{footer}</div>}
        {!footer && <div className="safe-bottom" />}
      </div>
    </div>,
    document.body,
  );
}
