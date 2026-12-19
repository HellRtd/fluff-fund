import { useSignedIn } from '../../state/session';
import { appStore, useApp } from '../../state/store';

const RING = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/** The first letter of the account's name, by code point, so a name that starts outside the BMP stays whole. */
const initialOf = (name: string): string => [...name.trim()][0]?.toUpperCase() ?? '';

/** The signed-in person's initial. Opens Sharing and activity for the owner, Activity for the member. */
export function AccountButton() {
  const me = useSignedIn();
  const role = useApp((s) => s.session.role);
  const open = useApp((s) => s.ui.fundPanel);

  return (
    <button
      type="button"
      onClick={() => appStore.getState().openFundPanel()}
      aria-label={role === 'owner' ? 'Sharing and activity' : 'Activity'}
      aria-haspopup="dialog"
      aria-expanded={open}
      className={`grid size-11 flex-none place-items-center rounded-full border border-control text-ink transition-colors hover:bg-fg/6 ${RING}`}
    >
      <span aria-hidden="true" className="font-serif text-[22px] leading-none">
        {initialOf(me?.name || me?.email || '')}
      </span>
    </button>
  );
}
