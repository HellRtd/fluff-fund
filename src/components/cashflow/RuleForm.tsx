import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { BUFFER_VAULT_ID } from '../../lib/finance';
import { formatMoney } from '../../lib/money';
import {
  MAX_RULES,
  ROUNDUP_UNITS,
  RULE_LABEL_MAX_CHARS,
  validateRule,
  type NewRuleErrors,
  type NewRuleInput,
} from '../../lib/rules';
import { parseRupeesToCents } from '../../lib/validation';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp } from '../../state/store';
import { BLOCKED_EDGE } from '../ui/blocked';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const BOX =
  'h-11 w-full rounded-xl border border-control bg-transparent text-[15px] text-ink aria-invalid:border-accent has-[[aria-invalid=true]]:border-accent';
const BOX_FOCUS = 'focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-accent';
const FIELD_ORDER = ['merchant', 'amountCents', 'targetVaultId', 'label'] as const;
const EVERY = '__every';

function Field({ id, label, error, children }: { id: string; label: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="m-0 mt-2 text-[13px] text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

function Select({ children, ...rest }: React.ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select {...rest} className={`${BOX} appearance-none bg-surface pr-10 pl-3 ${FOCUS}`}>
        {children}
      </select>
      <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted" />
    </div>
  );
}

const generatedLabel = (kind: 'skip' | 'roundup', merchant: string | null, unit: number) =>
  (kind === 'skip' ? `Skip ${merchant ?? 'a purchase'}` : `Round up ${merchant ?? 'impulse buys'} to ${formatMoney(unit)}`).slice(
    0,
    RULE_LABEL_MAX_CHARS,
  );

interface RuleFormProps {
  /** Called after the rule is added, or on Cancel. */
  onClose(added: boolean): void;
}

/** Inline "Add a rule" form (spec §11.5). Errors are named under their field; the first one takes focus. */
export function RuleForm({ onClose }: RuleFormProps) {
  const uid = useId();
  const ids = {
    kind: `${uid}-kind`,
    merchant: `${uid}-merchant`,
    amountCents: `${uid}-amount`,
    targetVaultId: `${uid}-vault`,
    label: `${uid}-label`,
    form: `${uid}-form-error`,
  };
  const data = useApp((s) => s.data);
  const can = useCan('rules');
  const primary = data.goals.find((g) => g.id === data.primaryGoalId);
  const merchants = [...new Set(data.ledger.filter((i) => i.kind === 'impulse').map((i) => i.merchant))];
  const vaults = data.vaults.filter((v) => v.id !== BUFFER_VAULT_ID);

  const [kind, setKind] = useState<'skip' | 'roundup'>('skip');
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('1,500');
  const [unit, setUnit] = useState(50000);
  const [vaultId, setVaultId] = useState(vaults.find((v) => v.id === 'money-market')?.id ?? vaults[0]?.id ?? '');
  const [label, setLabel] = useState('');
  const [labelEdited, setLabelEdited] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    document.getElementById(`${ids.kind}-skip`)?.focus();
    // Once per opening: the form mounts each time.
  }, []);

  const merchantValue = merchant === '' || merchant === EVERY ? null : merchant;
  const unitCents = kind === 'roundup' ? unit : 50000;
  const autoLabel = generatedLabel(kind, merchantValue, unitCents);
  const shownLabel = labelEdited ? label : autoLabel;

  const input: NewRuleInput = {
    kind,
    merchant: merchantValue,
    amountCents: kind === 'skip' ? parseRupeesToCents(amount) : unit,
    targetVaultId: kind === 'skip' ? null : vaultId,
    label: shownLabel.trim(),
  };
  const all = validateRule(input, data);
  const full = data.rules.length >= MAX_RULES;
  const errors: NewRuleErrors = submitted ? all : full ? { form: all.form } : {};

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!can) return announceBlocked('rules');
    setSubmitted(true);
    if (full) return;
    const first = FIELD_ORDER.find((k) => all[k]);
    if (first) {
      document.getElementById(ids[first])?.focus();
      return;
    }
    const id = appStore.getState().addRule(input);
    if (!id) return;
    appStore.getState().announce(`Rule added: ${input.label}.`);
    onClose(true);
  };

  const err = (key: keyof NewRuleErrors) => (errors[key] && key !== 'form' ? `${ids[key]}-error` : undefined);

  return (
    <form noValidate onSubmit={onSubmit} aria-label="Add a savings rule" className="mt-4 flex flex-col gap-5 rounded-[20px] border border-fg/8 p-5">
      {errors.form && (
        <p id={ids.form} className="m-0 rounded-xl border border-control p-4 text-sm text-ink">
          {errors.form}
        </p>
      )}

      <div>
        <div id={`${ids.kind}-label`} className="mb-2 text-sm text-ink">
          Rule type
        </div>
        <div role="radiogroup" aria-labelledby={`${ids.kind}-label`} className="flex flex-wrap gap-2">
          {(['skip', 'roundup'] as const).map((k) => {
            const checked = kind === k;
            return (
              <label
                key={k}
                className={`relative inline-flex h-11 cursor-pointer items-center rounded-full px-4 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-accent ${
                  checked ? 'bg-fg/10 font-medium text-ink ring-1 ring-control' : 'border border-fg/15 text-muted hover:text-ink'
                }`}
              >
                <input
                  id={`${ids.kind}-${k}`}
                  type="radio"
                  name={ids.kind}
                  value={k}
                  checked={checked}
                  onChange={() => {
                    setKind(k);
                    if (k === 'skip' && merchant === EVERY) setMerchant('');
                  }}
                  className="sr-only"
                />
                {k === 'skip' ? 'Skip' : 'Round up'}
              </label>
            );
          })}
        </div>
      </div>

      <Field id={ids.merchant} label="Applies to" error={errors.merchant}>
        <Select
          id={ids.merchant}
          value={kind === 'roundup' && merchant === '' ? EVERY : merchant}
          onChange={(e) => setMerchant(e.target.value)}
          aria-invalid={errors.merchant ? true : undefined}
          aria-describedby={err('merchant')}
        >
          {kind === 'skip' ? <option value="">Choose a merchant</option> : <option value={EVERY}>Every impulse purchase</option>}
          {merchants.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </Field>

      {kind === 'skip' ? (
        <Field id={ids.amountCents} label="Amount moved each time" error={errors.amountCents}>
          <div className={`${BOX} ${BOX_FOCUS} flex items-center`}>
            <span aria-hidden="true" className="pl-3 font-mono text-[13px] text-muted">
              Rs
            </span>
            <input
              id={ids.amountCents}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={errors.amountCents ? true : undefined}
              aria-describedby={err('amountCents')}
              className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono tnum outline-none"
            />
          </div>
        </Field>
      ) : (
        <Field id={ids.amountCents} label="Round up to the nearest" error={errors.amountCents}>
          <Select
            id={ids.amountCents}
            value={unit}
            onChange={(e) => setUnit(Number(e.target.value))}
            aria-invalid={errors.amountCents ? true : undefined}
            aria-describedby={err('amountCents')}
          >
            {ROUNDUP_UNITS.map((u) => (
              <option key={u} value={u}>
                {formatMoney(u)}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {kind === 'skip' ? (
        <p className="m-0 text-[13px] text-muted">
          Moves to {primary ? primary.shortName : 'your Primary Focus (none is set yet)'}.
        </p>
      ) : (
        <Field id={ids.targetVaultId} label="Sweep into" error={errors.targetVaultId}>
          <Select
            id={ids.targetVaultId}
            value={vaultId}
            onChange={(e) => setVaultId(e.target.value)}
            aria-invalid={errors.targetVaultId ? true : undefined}
            aria-describedby={err('targetVaultId')}
          >
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field id={ids.label} label="Label" error={errors.label}>
        <input
          id={ids.label}
          type="text"
          autoComplete="off"
          value={shownLabel}
          onChange={(e) => {
            setLabel(e.target.value);
            setLabelEdited(true);
          }}
          aria-invalid={errors.label ? true : undefined}
          aria-describedby={err('label')}
          className={`${BOX} px-3 ${FOCUS}`}
        />
      </Field>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => onClose(false)}
          className={`h-11 rounded-full border border-fg/15 px-5 text-sm hover:border-control ${FOCUS}`}
        >
          Cancel
        </button>
        <button
          type="submit"
          aria-disabled={!can || undefined}
          disabled={can && full}
          aria-describedby={full ? ids.form : undefined}
          className={`h-11 rounded-full bg-accent-fill px-6 font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
        >
          Add rule
        </button>
      </div>
    </form>
  );
}
