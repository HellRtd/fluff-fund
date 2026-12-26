import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

// The goal fields the New goal and Edit goal forms share.

export const CATEGORIES = ['Equipment', 'Travel', 'Reserve', 'Workspace', 'Studio', 'Home'] as const;
export const CUSTOM = 'custom';

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const BOX =
  'h-11 w-full rounded-xl border border-control bg-transparent text-[15px] text-ink aria-invalid:border-accent has-[[aria-invalid=true]]:border-accent';
const BOX_FOCUS = 'focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-accent';

export function Field({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="m-0 mt-2 text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="m-0 mt-2 text-[13px] text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

interface TextFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function NameField({ id, value, onChange, error }: TextFieldProps) {
  return (
    <Field id={id} label="Name" error={error}>
      <input
        id={id}
        type="text"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`${BOX} px-3 ${FOCUS}`}
      />
    </Field>
  );
}

interface CategoryFieldProps {
  id: string;
  customId: string;
  /** One of CATEGORIES, or CUSTOM while the custom text names the category. */
  category: string;
  onCategory: (category: string) => void;
  custom: string;
  onCustom: (text: string) => void;
  error?: string;
}

export function CategoryField({ id, customId, category, onCategory, custom, onCustom, error }: CategoryFieldProps) {
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div>
      <div id={`${id}-label`} className="mb-2 text-sm text-ink">
        Category
      </div>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={category === CUSTOM ? undefined : errorId}
        className="flex flex-wrap gap-2"
      >
        {[...CATEGORIES, CUSTOM].map((c) => {
          const checked = category === c;
          return (
            <label
              key={c}
              className={`relative inline-flex h-11 cursor-pointer items-center rounded-full px-4 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-accent ${
                checked ? 'bg-fg/10 font-medium text-ink ring-1 ring-control' : 'border border-fg/15 text-muted hover:text-ink'
              }`}
            >
              <input
                id={`${id}-${c}`}
                type="radio"
                name={id}
                value={c}
                checked={checked}
                onChange={() => onCategory(c)}
                className="sr-only"
              />
              {c === CUSTOM ? 'Custom' : c}
            </label>
          );
        })}
      </div>
      {category === CUSTOM && (
        <div className="mt-3">
          <label htmlFor={customId} className="mb-2 block text-sm text-ink">
            Custom category
          </label>
          <input
            id={customId}
            type="text"
            autoComplete="off"
            maxLength={24}
            value={custom}
            onChange={(e) => onCustom(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            className={`${BOX} px-3 ${FOCUS}`}
          />
        </div>
      )}
      {error && (
        <p id={errorId} className="m-0 mt-2 text-[13px] text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

interface RupeeInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid: boolean;
  describedBy?: string;
}

export function RupeeInput({ id, value, onChange, placeholder, invalid, describedBy }: RupeeInputProps) {
  return (
    <div className={`${BOX} ${BOX_FOCUS} flex items-center`}>
      <span aria-hidden="true" className="pl-3 font-mono text-[13px] text-muted">
        Rs
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono tnum outline-none placeholder:text-muted"
      />
    </div>
  );
}

export function VaultField({ id, value, onChange, error }: TextFieldProps) {
  const vaults = useApp((s) => s.data.vaults);
  return (
    <Field id={id} label="Vault" error={error}>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${BOX} appearance-none bg-surface pr-10 pl-3 ${FOCUS}`}
        >
          {vaults.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          strokeWidth={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted"
        />
      </div>
    </Field>
  );
}
