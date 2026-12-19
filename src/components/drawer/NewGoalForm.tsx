import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { formatMoney } from '../../lib/money';
import type { NewGoalInput } from '../../lib/types';
import { parseRupeesToCents, validateNewGoal, type NewGoalErrors } from '../../lib/validation';
import { useSmoothScroll } from '../../motion/SmoothScroll';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useApp, useModel } from '../../state/store';
import { AreaNote } from '../ui/AreaNote';
import { BLOCKED_EDGE } from '../ui/blocked';
import { AllocationSlider } from './AllocationSlider';

const CATEGORIES = ['Equipment', 'Travel', 'Reserve', 'Workspace', 'Studio', 'Home'] as const;
const CUSTOM = 'custom';
const FIELD_ORDER = ['name', 'category', 'targetCents', 'startingCents', 'vaultId', 'allocationCents'] as const;

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const BOX =
  'h-11 w-full rounded-xl border border-control bg-transparent text-[15px] text-ink aria-invalid:border-accent has-[[aria-invalid=true]]:border-accent';
const BOX_FOCUS = 'focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-accent';

function Field({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) {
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

const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ') || undefined;

export function NewGoalForm({ autoFocus }: { autoFocus: boolean }) {
  const uid = useId();
  const ids = {
    name: `${uid}-name`,
    category: `${uid}-category`,
    custom: `${uid}-custom`,
    targetCents: `${uid}-target`,
    startingCents: `${uid}-starting`,
    vaultId: `${uid}-vault`,
    allocationCents: `${uid}-allocation`,
    makePrimary: `${uid}-primary`,
    form: `${uid}-form-error`,
  };

  const model = useModel();
  const vaults = useApp((s) => s.data.vaults);
  const can = useCan('goals');
  const { scrollTo, start } = useSmoothScroll();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [custom, setCustom] = useState('');
  const [target, setTarget] = useState('');
  const [starting, setStarting] = useState('');
  const [vaultId, setVaultId] = useState('fixed-deposit');
  const [allocationCents, setAllocationCents] = useState(0);
  const [makePrimary, setMakePrimary] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const leftover = Math.max(0, model.leftoverCents);
  const ctx = {
    safeToSpendCents: model.safeToSpendCents,
    leftoverCents: model.leftoverCents,
    activeGoalCount: model.goals.filter((g) => !g.funded).length,
  };
  const input: NewGoalInput = {
    name: name.trim(),
    category: (category === CUSTOM ? custom : category).trim(),
    targetCents: parseRupeesToCents(target),
    startingCents: starting.trim() ? parseRupeesToCents(starting) : 0,
    vaultId,
    allocationCents,
    makePrimary,
  };
  const all = validateNewGoal(input, ctx);
  // Field errors show after the first submit and then track each edit. The goal limit shows at once.
  const errors: NewGoalErrors = submitted ? all : all.form ? { form: all.form } : {};
  const full = Boolean(all.form);

  useEffect(() => {
    if (autoFocus) document.getElementById(ids.name)?.focus({ preventScroll: true });
    // Once per opening: the panel remounts each time the drawer opens.
  }, []);

  const focusField = (key: (typeof FIELD_ORDER)[number]) => {
    const id = key === 'category' ? (category === CUSTOM ? ids.custom : `${ids.category}-${category}`) : ids[key];
    document.getElementById(id)?.focus();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!can) return announceBlocked('goals');
    setSubmitted(true);
    if (full) return;
    const first = FIELD_ORDER.find((k) => all[k]);
    if (first) {
      focusField(first);
      return;
    }
    const { addGoal, closeDrawer, announce } = appStore.getState();
    const id = addGoal(input);
    if (!id) return;
    announce(`${input.name} added to Purchase targets.`);
    closeDrawer();
    // Smooth scroll is stopped while the drawer is open and ignores scrollTo until restarted.
    start();
    // Targets, at the new card: its highlight focuses its heading, which must land in view.
    requestAnimationFrame(() => scrollTo(document.getElementById(`goal-${id}-title`)?.closest('article') ?? '#targets'));
  };

  const err = (key: keyof NewGoalErrors) => (errors[key] ? `${ids[key]}-error` : undefined);

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      {errors.form && (
        <p id={ids.form} className="m-0 rounded-xl border border-control p-4 text-sm text-ink">
          {errors.form}
        </p>
      )}

      <Field id={ids.name} label="Name" error={errors.name}>
        <input
          id={ids.name}
          type="text"
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={err('name')}
          className={`${BOX} px-3 ${FOCUS}`}
        />
      </Field>

      <div>
        <div id={`${ids.category}-label`} className="mb-2 text-sm text-ink">
          Category
        </div>
        <div
          role="radiogroup"
          aria-labelledby={`${ids.category}-label`}
          aria-describedby={category === CUSTOM ? undefined : err('category')}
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
                  id={`${ids.category}-${c}`}
                  type="radio"
                  name={`${uid}-category`}
                  value={c}
                  checked={checked}
                  onChange={() => setCategory(c)}
                  className="sr-only"
                />
                {c === CUSTOM ? 'Custom' : c}
              </label>
            );
          })}
        </div>
        {category === CUSTOM && (
          <div className="mt-3">
            <label htmlFor={ids.custom} className="mb-2 block text-sm text-ink">
              Custom category
            </label>
            <input
              id={ids.custom}
              type="text"
              autoComplete="off"
              maxLength={24}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={err('category')}
              className={`${BOX} px-3 ${FOCUS}`}
            />
          </div>
        )}
        {errors.category && (
          <p id={`${ids.category}-error`} className="m-0 mt-2 text-[13px] text-accent">
            {errors.category}
          </p>
        )}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={ids.targetCents} label="Target price" error={errors.targetCents}>
          <div className={`${BOX} ${BOX_FOCUS} flex items-center`}>
            <span aria-hidden="true" className="pl-3 font-mono text-[13px] text-muted">
              Rs
            </span>
            <input
              id={ids.targetCents}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-invalid={errors.targetCents ? true : undefined}
              aria-describedby={err('targetCents')}
              className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono tnum outline-none"
            />
          </div>
        </Field>
        <Field
          id={ids.startingCents}
          label="Starting amount"
          hint={
            <>
              Optional. Comes out of the <span className="font-mono tnum">{formatMoney(model.safeToSpendCents)}</span> safe to spend.
            </>
          }
          error={errors.startingCents}
        >
          <div className={`${BOX} ${BOX_FOCUS} flex items-center`}>
            <span aria-hidden="true" className="pl-3 font-mono text-[13px] text-muted">
              Rs
            </span>
            <input
              id={ids.startingCents}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={starting}
              onChange={(e) => setStarting(e.target.value)}
              aria-invalid={errors.startingCents ? true : undefined}
              aria-describedby={describedBy(`${ids.startingCents}-hint`, err('startingCents'))}
              className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono tnum outline-none placeholder:text-muted"
            />
          </div>
        </Field>
      </div>

      <Field id={ids.vaultId} label="Vault" error={errors.vaultId}>
        <div className="relative">
          <select
            id={ids.vaultId}
            value={vaultId}
            onChange={(e) => setVaultId(e.target.value)}
            aria-describedby={err('vaultId')}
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

      <div>
        <AllocationSlider
          id={ids.allocationCents}
          label="Monthly allocation"
          valueCents={allocationCents}
          maxCents={leftover}
          limitCents={leftover}
          onChange={setAllocationCents}
          describedBy={describedBy(`${ids.allocationCents}-hint`, err('allocationCents'))}
          invalid={Boolean(errors.allocationCents)}
        />
        <p id={`${ids.allocationCents}-hint`} className="m-0 mt-1 text-xs text-muted">
          {leftover > 0 ? (
            <>
              Up to the <span className="font-mono tnum">{formatMoney(leftover)}</span> of surplus no goal has claimed.
            </>
          ) : (
            'All of your surplus is allocated. Free some up on the Allocate surplus tab.'
          )}
        </p>
        {errors.allocationCents && (
          <p id={`${ids.allocationCents}-error`} className="m-0 mt-2 text-[13px] text-accent">
            {errors.allocationCents}
          </p>
        )}
      </div>

      <label htmlFor={ids.makePrimary} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          id={ids.makePrimary}
          type="checkbox"
          checked={makePrimary}
          onChange={(e) => setMakePrimary(e.target.checked)}
          className={`size-5 shrink-0 accent-accent ${FOCUS}`}
        />
        Make this my Primary Focus
      </label>

      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <AreaNote area="goals" />
        <button
          type="submit"
          aria-disabled={!can || undefined}
          disabled={can && full}
          aria-describedby={full ? ids.form : undefined}
          className={`h-11 rounded-full bg-accent-fill px-6 font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
        >
          Add goal
        </button>
      </div>
    </form>
  );
}
