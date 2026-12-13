import { clsx } from 'clsx';
import { Search, X } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode, type HTMLAttributes } from 'react';

export const PALETTE = ['#007aff', '#34c759', '#ff9500', '#ff3b30', '#af52de', '#5856d6', '#ff2d55', '#30b0c7', '#ffcc00', '#a2845e', '#8e8e93', '#00c7be'];

type Variant = 'primary' | 'secondary' | 'plain' | 'danger' | 'tinted';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, block, className, children, type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={clsx(
        'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] font-medium transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-10 px-4 text-[15px]',
        size === 'lg' && 'h-12 px-5 text-[17px]',
        variant === 'primary' && 'bg-accent text-white hover:brightness-110',
        variant === 'secondary' && 'bg-fill text-label hover:bg-fill/80',
        variant === 'tinted' && 'bg-accent-soft text-accent hover:brightness-95',
        variant === 'plain' && 'px-2 text-accent hover:bg-fill-2',
        variant === 'danger' && 'bg-danger/10 text-danger hover:bg-danger/15',
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-accent transition hover:bg-fill-2 active:scale-95 disabled:opacity-40', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className, children, padded = true, ...rest }: HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  return (
    <div className={clsx('rounded-card bg-surface shadow-card', padded && 'p-4 sm:p-5', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx('mb-2 flex items-end justify-between gap-2 px-1', className)}>
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{children}</h2>
      {action}
    </div>
  );
}

export function Badge({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span
      className={clsx('inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[12px] font-medium', !color && 'bg-fill text-secondary', className)}
      style={color ? { backgroundColor: color + '1f', color } : undefined}
    >
      {children}
    </span>
  );
}

export function Dot({ color, className }: { color?: string; className?: string }) {
  return <span className={clsx('inline-block h-2.5 w-2.5 shrink-0 rounded-full', className)} style={{ backgroundColor: color ?? '#8e8e93' }} />;
}

/** Jemné pozadí (12 %) a text v barvě; pro jiné než #rrggbb barvy plná výplň. */
function tint(c: string) {
  return /^#[0-9a-f]{6}$/i.test(c) ? { backgroundColor: c + '1f', color: c, boxShadow: `inset 0 0 0 1px ${c}33` } : { backgroundColor: c, color: '#fff' };
}

export function Avatar({ name, color, src, size = 40, className }: { name: string; color?: string; src?: string | null; size?: number; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?';
  return (
    <span
      className={clsx('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold', className)}
      // decentní podoba jako ikony v menu: jemný tón barvy a iniciály v barvě
      style={{ width: size, height: size, fontSize: size * 0.38, ...tint(color ?? '#8e8e93') }}
      aria-hidden
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center animate-fade">
      {icon && <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-fill text-secondary">{icon}</div>}
      <p className="text-[17px] font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[15px] text-secondary">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-4 pt-2 sm:mb-6">
      {back && <div className="-ml-2 mb-1">{back}</div>}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">{title}</h1>
          {subtitle && <p className="mt-0.5 text-[15px] text-secondary">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
    </header>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = 'md' }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; size?: 'sm' | 'md';
}) {
  return (
    <div role="tablist" className={clsx('inline-flex max-w-full overflow-x-auto rounded-[10px] bg-fill p-0.5 scroll-thin', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'flex-1 whitespace-nowrap rounded-[8px] font-medium transition',
            size === 'md' ? 'px-3 py-1.5 text-[14px]' : 'px-2.5 py-1 text-[13px]',
            o.value === value ? 'bg-surface text-label shadow-sm' : 'text-secondary hover:text-label',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder = 'Hledat', className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <label className={clsx('relative flex items-center', className)}>
      <Search size={16} className="pointer-events-none absolute left-2.5 text-tertiary" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-[10px] bg-fill pl-8 pr-8 text-[16px] outline-none placeholder:text-tertiary focus:ring-2 focus:ring-accent/30 sm:text-[15px] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label="Vymazat" onClick={() => onChange('')} className="absolute right-2 rounded-full bg-tertiary/60 p-0.5 text-surface">
          <X size={12} />
        </button>
      )}
    </label>
  );
}

export function Stat({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'positive' | 'negative' | 'neutral'; icon?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[13px] text-secondary">{icon}{label}</div>
      <div className={clsx('tabular mt-0.5 truncate text-[22px] font-semibold tracking-tight sm:text-[24px]', tone === 'positive' && 'text-success', tone === 'negative' && 'text-danger')}>{value}</div>
      {hint && <div className="mt-0.5 text-[13px] text-secondary">{hint}</div>}
    </div>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
      <div className="h-full rounded-full transition-all" style={{ width: `${v * 100}%`, backgroundColor: color ?? 'var(--ds-accent)' }} />
    </div>
  );
}
