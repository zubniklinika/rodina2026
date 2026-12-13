import { clsx } from 'clsx';
import { Check } from 'lucide-react';
import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { PALETTE } from './primitives';

export function Field({ label, error, hint, children, className, required }: { label?: ReactNode; error?: string | null; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={clsx('block', className)}>
      {label && <span className="mb-1 block px-1 text-[13px] font-medium text-secondary">{label}{required && <span className="text-danger"> *</span>}</span>}
      {children}
      {error ? <span className="mt-1 block px-1 text-[13px] text-danger" role="alert">{error}</span> : hint ? <span className="mt-1 block px-1 text-[12px] text-tertiary">{hint}</span> : null}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input({ className, invalid, ...rest }, ref) {
  return <input ref={ref} className={clsx('ds-input', invalid && 'ring-2 ring-danger/50', className)} {...rest} />;
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ className, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={clsx('ds-input resize-y leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={clsx('ds-input appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-8', className)}
      style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238e8e93' stroke-width='2'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E")` }}
      {...rest}>
      {children}
    </select>
  );
});

/** Částka – přijímá čárku i mezery (český formát). */
export function MoneyInput({ value, onChange, currency = 'Kč', invalid, ...rest }: { value: number | '' | undefined; onChange: (v: number | '') => void; currency?: string; invalid?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        className={clsx('ds-input tabular pr-12', invalid && 'ring-2 ring-danger/50')}
        value={value === '' || value === undefined || value === null ? '' : String(value).replace('.', ',')}
        onChange={(e) => {
          const raw = e.target.value.replace(/\s/g, '').replace(',', '.');
          if (raw === '') return onChange('');
          if (/^-?\d*\.?\d{0,2}$/.test(raw)) onChange(raw.endsWith('.') ? (raw as unknown as number) : Number(raw));
        }}
        {...rest}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[15px] text-tertiary">{currency}</span>
    </div>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-[15px]">{label}</span>
        {description && <span className="block text-[13px] text-secondary">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx('relative h-[31px] w-[51px] shrink-0 rounded-full transition', checked ? 'bg-success' : 'bg-fill')}
      >
        <span className={clsx('absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-[2px]')} />
      </button>
    </label>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PALETTE.map((c) => (
        <button key={c} type="button" aria-label={`Barva ${c}`} onClick={() => onChange(c)}
          className="flex h-8 w-8 items-center justify-center rounded-full ring-offset-2 ring-offset-bg transition hover:scale-105"
          style={{ backgroundColor: c, boxShadow: value === c ? `0 0 0 2px var(--ds-bg), 0 0 0 4px ${c}` : undefined }}>
          {value === c && <Check size={16} className="text-white" />}
        </button>
      ))}
      <label className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]" title="Vlastní barva">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Vlastní barva" />
      </label>
    </div>
  );
}

export function FormGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('grid grid-cols-1 gap-4 sm:grid-cols-2', className)}>{children}</div>;
}

export function FormSection({ title, children, action }: { title?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <fieldset className="mb-6">
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between px-1">
          <legend className="text-[13px] font-semibold uppercase tracking-wide text-secondary">{title}</legend>
          {action}
        </div>
      )}
      <div className="space-y-4">{children}</div>
    </fieldset>
  );
}
