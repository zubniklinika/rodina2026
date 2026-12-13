import { clsx } from 'clsx';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  hidden?: boolean;
  disabled?: boolean;
}

/** Kontextová nabídka (popover) ve stylu iOS. */
export function Menu({ trigger, items, align = 'right', defaultOpen = false }: { trigger: (props: { onClick: () => void; 'aria-expanded': boolean }) => ReactNode; items: MenuItem[]; align?: 'left' | 'right'; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const anchor = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const visible = items.filter((i) => !i.hidden).length;
    const h = visible * 44 + 8;
    const top = r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    setPos(align === 'right' ? { top, right: Math.max(8, window.innerWidth - r.right) } : { top, left: Math.max(8, r.left) });
  }, [open, align, items]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('resize', close); window.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <>
      <span ref={anchor} className="inline-flex">{trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open })}</span>
      {open && createPortal(
        <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)}>
          <div
            role="menu"
            className="fixed min-w-[220px] overflow-hidden rounded-[12px] bg-surface/95 py-1 shadow-sheet backdrop-blur animate-pop"
            style={pos}
            onClick={(e) => e.stopPropagation()}
          >
            {items.filter((i) => !i.hidden).map((i) => (
              <button
                key={i.label}
                role="menuitem"
                disabled={i.disabled}
                className={clsx('flex h-11 w-full items-center justify-between gap-6 px-4 text-left text-[15px] hover:bg-fill-2 disabled:opacity-40', i.destructive && 'text-danger')}
                onClick={() => { setOpen(false); i.onSelect(); }}
              >
                {i.label}
                <span className={clsx(i.destructive ? 'text-danger' : 'text-secondary')}>{i.icon}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
