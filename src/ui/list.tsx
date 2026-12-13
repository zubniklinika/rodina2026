import { clsx } from 'clsx';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Seskupený seznam ve stylu iOS (Inset Grouped). */
export function Group({ title, footer, children, className, action }: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={clsx('mb-6', className)}>
      {(title || action) && (
        <div className="mb-1.5 flex items-end justify-between px-4">
          <h3 className="text-[13px] font-normal uppercase tracking-wide text-secondary">{title}</h3>
          {action}
        </div>
      )}
      <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-[13px] text-secondary">{footer}</p>}
    </section>
  );
}

export interface RowProps {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  to?: string;
  onClick?: () => void;
  chevron?: boolean;
  className?: string;
  trailing?: ReactNode;
  muted?: boolean;
}

export function Row({ icon, title, subtitle, value, to, onClick, chevron, className, trailing, muted }: RowProps) {
  const main = (
    <>
      {icon && <span className="flex shrink-0 items-center">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className={clsx('block truncate text-[16px] leading-snug sm:text-[15px]', muted && 'text-secondary')}>{title}</span>
        {subtitle && <span className="block truncate text-[13px] text-secondary">{subtitle}</span>}
      </span>
      {value !== undefined && <span className="tabular shrink-0 text-right text-[15px] text-secondary">{value}</span>}
    </>
  );
  const showChevron = chevron ?? (!!to || !!onClick);
  const chev = showChevron && <ChevronRight size={18} className="shrink-0 text-tertiary" />;
  const base = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left';
  const interactive = 'transition hover:bg-fill-2 active:bg-fill';

  // S vlastními tlačítky (trailing): klikací část a tlačítka jsou sourozenci, ne vnořené prvky.
  if (trailing && (to || onClick)) {
    const mainCls = 'flex min-w-0 flex-1 items-center gap-3 self-stretch py-2.5 pl-4 text-left';
    return (
      <div className={clsx('flex min-h-[52px] w-full items-center gap-2 pr-2', interactive, className)}>
        {to ? <Link to={to} className={mainCls}>{main}</Link> : <button type="button" onClick={onClick} className={mainCls}>{main}</button>}
        <span className="flex shrink-0 items-center">{trailing}</span>
        {chev}
      </div>
    );
  }
  const inner = <>{main}{trailing}{chev}</>;
  if (to) return <Link to={to} className={clsx(base, interactive, className)}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={clsx(base, interactive, className)}>{inner}</button>;
  return <div className={clsx(base, className)}>{inner}</div>;
}

export function IconTile({ color, children, size = 30 }: { color: string; children: ReactNode; size?: number }) {
  return (
    <span className="inline-flex items-center justify-center rounded-[8px] text-white" style={{ backgroundColor: color, width: size, height: size }}>
      {children}
    </span>
  );
}

export function KV({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[44px] items-start justify-between gap-4 px-4 py-2.5">
      <span className="shrink-0 text-[15px] text-secondary">{label}</span>
      <span className="min-w-0 break-words text-right text-[15px]">{children}</span>
    </div>
  );
}
