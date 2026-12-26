import { useEffect, useId, useState, type FormEvent } from 'react';
import { announceBlocked, useCan } from '../../hooks/useCan';
import { formatMoney } from '../../lib/money';
import type { Goal, GoalEdit } from '../../lib/types';
import { centsToRupeeText, parseRupeesToCents, validateGoalEdit, type GoalEditErrors } from '../../lib/validation';
import { appStore, useApp } from '../../state/store';
import { AreaNote } from '../ui/AreaNote';
import { BLOCKED_EDGE } from '../ui/blocked';
import { CATEGORIES, CategoryField, CUSTOM, Field, FOCUS, NameField, RupeeInput, VaultField } from './GoalFields';

const FIELD_ORDER = ['name', 'category', 'targetCents', 'vaultId'] as const;

/** The goal's own fields. The allocation, the savings and the primary star each have their control on the card. */
export function EditGoalForm({ goal }: { goal: Goal }) {
  const uid = useId();
  const ids = {
    name: `${uid}-name`,
    category: `${uid}-category`,
    custom: `${uid}-custom`,
    targetCents: `${uid}-target`,
    vaultId: `${uid}-vault`,
  };
  const data = useApp((s) => s.data);
  const can = useCan('goals');

  // Fixed for this opening. The edit carries only the fields that differ from it, so a change the other
  // person makes to another field meanwhile stays.
  const [opened] = useState(goal);
  const listed = (CATEGORIES as readonly string[]).includes(opened.category);
  const [name, setName] = useState(opened.name);
  const [category, setCategory] = useState<string>(listed ? opened.category : CUSTOM);
  const [custom, setCustom] = useState(listed ? '' : opened.category);
  const [target, setTarget] = useState(() => centsToRupeeText(opened.targetCents));
  const [vaultId, setVaultId] = useState(opened.vaultId);
  const [submitted, setSubmitted] = useState(false);

  const now = {
    name: name.trim(),
    category: (category === CUSTOM ? custom : category).trim(),
    targetCents: parseRupeesToCents(target),
    vaultId,
  };
  const edit: GoalEdit = {
    ...(now.name !== opened.name && { name: now.name }),
    ...(now.category !== opened.category && { category: now.category }),
    ...(now.targetCents !== opened.targetCents && { targetCents: now.targetCents }),
    ...(now.vaultId !== opened.vaultId && { vaultId: now.vaultId }),
  };
  const all = validateGoalEdit(edit, goal.id, data);
  // Errors show after the first submit and then track each edit, as in the New goal form.
  const errors: GoalEditErrors = submitted ? all : {};

  useEffect(() => {
    document.getElementById(ids.name)?.focus({ preventScroll: true });
    // Once per opening: the form remounts each time the panel opens.
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!can) return announceBlocked('goals');
    setSubmitted(true);
    const first = FIELD_ORDER.find((k) => all[k]);
    if (first) {
      const id = first === 'category' ? (category === CUSTOM ? ids.custom : `${ids.category}-${category}`) : ids[first];
      document.getElementById(id)?.focus();
      return;
    }
    const { closeGoalDialog, editGoal } = appStore.getState();
    if (Object.keys(edit).length > 0) editGoal(goal.id, edit);
    closeGoalDialog();
  };

  const targetHint = `${ids.targetCents}-hint`;
  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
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
      <Field
        id={ids.targetCents}
        label="Target price"
        hint={
          <>
            <span className="font-mono tnum">{formatMoney(goal.savedCents)}</span> saved so far.
          </>
        }
        error={errors.targetCents}
      >
        <RupeeInput
          id={ids.targetCents}
          value={target}
          onChange={setTarget}
          invalid={Boolean(errors.targetCents)}
          describedBy={errors.targetCents ? `${targetHint} ${ids.targetCents}-error` : targetHint}
        />
      </Field>
      <VaultField id={ids.vaultId} value={vaultId} onChange={setVaultId} error={errors.vaultId} />
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <AreaNote area="goals" />
        <button
          type="submit"
          aria-disabled={!can || undefined}
          className={`h-11 rounded-full bg-accent-fill px-6 font-semibold text-on-accent ${BLOCKED_EDGE} ${FOCUS}`}
        >
          Save changes
        </button>
      </div>
    </form>
  );
}
