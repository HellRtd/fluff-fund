import { motion } from 'framer-motion';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { People } from '../../firebase/people';
import {
  accessSentence,
  AREA_ALLOWS,
  AREA_LABEL,
  AREAS,
  DEFAULT_SWITCHES,
  normalizeEmail,
  type Area,
  type Switches,
} from '../../lib/access';
import { formatDate } from '../../lib/dates';
import { springs } from '../../motion/springs';
import { invitePerson, removePerson, setPersonSwitches, usePeople } from '../../state/session';
import { appStore } from '../../state/store';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';
const INVALID_EMAIL = 'Enter an email address, like name@example.com.';

const invitedLine = (email: string) => `${email} is invited. They sign in with this Google account to join.`;

/** "Add money to goals." */
const allows = (area: Area): string => `${AREA_ALLOWS[area].charAt(0).toUpperCase()}${AREA_ALLOWS[area].slice(1)}.`;

const sameSwitches = (a: Switches, b: Switches) => AREAS.every((area) => a[area] === b[area]);

/** The one person the owner shares with: the member, or else the open invite. */
interface Shared {
  key: string;
  /** The name copy uses: the member's name, or the invited address. */
  name: string;
  target: { uid: string } | { email: string };
  removal: { uid?: string; email: string };
  switches: Switches;
  status: ReactNode;
  removeLabel: string;
  removedToast: string;
}

function sharedOf({ members, invites }: People): Shared | null {
  const member = members[0];
  if (member) {
    const { uid, email, name, joinedAt } = member;
    return {
      key: `member:${uid}`,
      name,
      target: { uid },
      removal: { uid, email },
      switches: member.switches,
      status: joinedAt ? (
        <>
          {name} joined on <span className="font-mono tnum">{formatDate(joinedAt)}</span>.
        </>
      ) : (
        `${name} joined.`
      ),
      removeLabel: `Remove ${name}`,
      removedToast: `${name} removed.`,
    };
  }
  const invite = invites[0];
  if (!invite) return null;
  return {
    key: `invite:${invite.email}`,
    name: invite.email,
    target: { email: invite.email },
    removal: { email: invite.email },
    switches: invite.switches,
    status: invitedLine(invite.email),
    removeLabel: 'Cancel invite',
    removedToast: 'Invite cancelled.',
  };
}

/** The kit's switch, as on auto-sweep and the rules panel: an accent track and knob while on, a control rim while off. */
function Switch({ on, labelledBy, describedBy, onToggle }: { on: boolean; labelledBy: string; describedBy: string; onToggle(): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={onToggle}
      className={`flex size-11 flex-none items-center justify-center rounded-full ${FOCUS}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-6 w-11 rounded-full border transition-colors ${on ? 'border-accent-fill bg-accent-fill' : 'border-control bg-fg/5'}`}
      >
        <motion.span
          className={`absolute top-[3px] left-[3px] size-4 rounded-full ${on ? 'bg-on-accent' : 'bg-muted'}`}
          animate={{ x: on ? 20 : 0 }}
          transition={springs.snappy}
        />
      </span>
    </button>
  );
}

function InviteForm({ onInvited }: { onInvited(): void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const [value, setValue] = useState('');
  // The error shows after the first submit, then follows each edit.
  const [submitted, setSubmitted] = useState(false);
  const error = submitted && !normalizeEmail(value) ? INVALID_EMAIL : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const email = normalizeEmail(value);
    if (!email) return input.current?.focus();
    if (sending.current) return;
    sending.current = true;
    const ok = await invitePerson(email, DEFAULT_SWITCHES);
    sending.current = false;
    if (!ok) return;
    appStore.getState().announce(invitedLine(email));
    onInvited();
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">
        Email of the person to invite
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id}
          type="email"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`h-11 min-w-0 flex-1 rounded-xl border border-control bg-transparent px-3 text-[15px] text-ink aria-invalid:border-accent ${FOCUS}`}
        />
        <button
          type="submit"
          className={`h-11 flex-none rounded-full bg-accent-fill px-[18px] text-sm font-semibold whitespace-nowrap text-on-accent ${FOCUS}`}
        >
          Invite
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="m-0 mt-2 text-[13px] text-accent">
          {error}
        </p>
      )}
    </form>
  );
}

/** Remove needs a second click, like Reset. It stays armed until focus leaves or Esc, with no timer (WCAG 2.2.1). */
function RemoveButton({ shared, onRemoved }: { shared: Shared; onRemoved(): void }) {
  const [armed, setArmed] = useState(false);

  const remove = async () => {
    if (!armed) return setArmed(true);
    setArmed(false);
    if (!(await removePerson(shared.removal))) return;
    appStore.getState().pushToast(shared.removedToast);
    onRemoved();
  };

  return (
    <button
      type="button"
      onClick={() => void remove()}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !armed) return;
        // Esc disarms here; it closes the panel only once nothing is armed.
        e.stopPropagation();
        setArmed(false);
      }}
      className={`mt-4 h-11 rounded-full border px-5 text-sm whitespace-nowrap transition-colors ${FOCUS} ${
        armed ? 'border-accent text-accent' : 'border-control text-ink hover:bg-fg/6'
      }`}
    >
      {armed ? 'Click again to remove' : shared.removeLabel}
    </button>
  );
}

function PersonControls({ shared, onRemoved }: { shared: Shared; onRemoved(): void }) {
  const uid = useId();
  // A flip shows at once. It stays until the server's switches match it, or goes when the write fails.
  const [pending, setPending] = useState<{ switches: Switches; landed: boolean } | null>(null);
  const flips = useRef(0);
  /** The newest write still out. Each flip's write waits for it, so the server takes flips in click order. */
  const queue = useRef<Promise<boolean> | null>(null);
  const shown = pending?.switches ?? shared.switches;

  useEffect(() => {
    if (pending?.landed && sameSwitches(pending.switches, shared.switches)) setPending(null);
  }, [pending, shared.switches]);

  const flip = (area: Area) => {
    const next = { ...shown, [area]: !shown[area] };
    const mine = ++flips.current;
    setPending({ switches: next, landed: false });
    // The store's one live region reads the new access back (P7).
    appStore.getState().announce(accessSentence(shared.name, next));
    const send = () => setPersonSwitches(shared.target, next);
    const write = queue.current ? queue.current.then(send, send) : send();
    queue.current = write;
    void write.then((ok) => {
      if (queue.current === write) queue.current = null;
      // A later flip owns the pending switches. Once the newest write lands, the server's switches show.
      if (mine !== flips.current) return;
      setPending(ok ? { switches: next, landed: true } : null);
    });
  };

  return (
    <>
      <p className="m-0 text-sm leading-[1.5] text-muted">{shared.status}</p>
      <ul className="m-0 mt-4 list-none p-0">
        {AREAS.map((area) => (
          <li key={area} className="flex items-center justify-between gap-4 border-t border-fg/8 py-2">
            <div className="min-w-0">
              <p id={`${uid}-${area}`} className="m-0 text-sm font-semibold text-ink">
                {AREA_LABEL[area]}
              </p>
              <p id={`${uid}-${area}-desc`} className="m-0 mt-0.5 text-[13px] text-muted">
                {allows(area)}
              </p>
            </div>
            <Switch
              on={shown[area]}
              labelledBy={`${uid}-${area}`}
              describedBy={`${uid}-${area}-desc`}
              onToggle={() => flip(area)}
            />
          </li>
        ))}
      </ul>
      <p data-access-sentence className="m-0 mt-2 rounded-[12px] bg-plate px-4 py-3.5 text-sm leading-[1.5] text-ink shadow-[var(--plate-shadow)]">
        {accessSentence(shared.name, shown)}
      </p>
      <RemoveButton shared={shared} onRemoved={onRemoved} />
    </>
  );
}

/**
 * The owner's sharing controls (P7): the invite form while nobody is invited, else the person's
 * status, five switches read back as a sentence, and Remove. Every change goes through the session.
 */
export function SharingSection() {
  const people = usePeople();
  const root = useRef<HTMLDivElement>(null);
  const [focusNext, setFocusNext] = useState<'switches' | 'invite' | null>(null);
  const shared = people ? sharedOf(people) : null;
  const present = shared !== null;

  // The focused control leaves with its form or its person once the snapshot lands; focus moves to
  // what replaced it, unless the person has moved focus elsewhere meanwhile.
  useEffect(() => {
    const el = root.current;
    if (!focusNext || !el || (focusNext === 'switches') !== present) return;
    const active = document.activeElement;
    if (!active || active === document.body || el.contains(active)) {
      el.querySelector<HTMLElement>(focusNext === 'switches' ? '[role="switch"]' : 'input')?.focus();
    }
    setFocusNext(null);
  }, [focusNext, present]);

  if (!people) return null;
  return (
    <div ref={root}>
      {shared ? (
        <PersonControls key={shared.key} shared={shared} onRemoved={() => setFocusNext('invite')} />
      ) : (
        <InviteForm onInvited={() => setFocusNext('switches')} />
      )}
    </div>
  );
}
