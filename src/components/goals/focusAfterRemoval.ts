/** Run just before a goal is removed: moves focus to the next card's heading, else the previous one, else the section title. */
export function focusAfterRemoval(goalId: string): void {
  const heads = Array.from(document.querySelectorAll<HTMLElement>('#targets h3[id^="goal-"][id$="-title"]'));
  const at = heads.findIndex((h) => h.id === `goal-${goalId}-title`);
  const target = heads[at + 1] ?? (at > 0 ? heads[at - 1] : null) ?? document.getElementById('targets-title');
  target?.focus({ preventScroll: true });
}
