import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatMoney } from '../../lib/money';
import type { NewGoalInput } from '../../lib/types';
import { parseRupeesToCents, validateNewGoal, type NewGoalErrors } from '../../lib/validation';
import { useSmoothScroll } from '../../motion/SmoothScroll';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { appStore, useModel } from '../../state/store';
import { CATEGORIES, CategoryField, CUSTOM, Field, FOCUS, NameField, RupeeInput, VaultField } from '../goals/GoalFields';
import { AreaNote } from '../ui/AreaNote';
import { BLOCKED_EDGE } from '../ui/blocked';
import { AllocationSlider } from './AllocationSlider';

const FIELD_ORDER = ['name', 'category', 'targetCents', 'startingCents', 'vaultId', 'allocationCents'] as const;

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

      <NameField id={ids.name} value={name} onChange={setName} error={errors.name} />

      <CategoryField
        id={ids.category}
        customId={ids.custom}
        category={category}
        onCategory={setCategory}
        custom={custom}
        onCustom={setCustom}
        error={errors.category}
      />

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={ids.targetCents} label="Target price" error={errors.targetCents}>
          <RupeeInput id={ids.targetCents} value={target} onChange={setTarget} invalid={Boolean(errors.targetCents)} describedBy={err('targetCents')} />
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
          <RupeeInput
            id={ids.startingCents}
            value={starting}
            onChange={setStarting}
            placeholder="0"
            invalid={Boolean(errors.startingCents)}
            describedBy={describedBy(`${ids.startingCents}-hint`, err('startingCents'))}
          />
        </Field>
      </div>

      <VaultField id={ids.vaultId} value={vaultId} onChange={setVaultId} error={errors.vaultId} />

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
