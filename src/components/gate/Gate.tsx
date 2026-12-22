import { createContext, useEffect, useState, type ReactNode } from 'react';
import { chooseCopy, repairWithBackup, signInWithGoogle, signOut, startSession, useChoice } from '../../state/session';
import { useApp } from '../../state/store';
import { GateScreen } from './GateScreen';

/** True in the app slot when a gate screen showed before it: App then mounts behind the gate's wordmark. */
export const AfterGate = createContext(false);

/**
 * Renders the app slot only while the fund is ready. Every other status shows its gate screen, so a
 * lost access or invalid data takes every figure off the page (architecture P8). The gate paints from
 * the entry chunk and starts the session, which loads Firebase behind it (P9).
 */
export function Gate({ children }: { children: ReactNode }) {
  const status = useApp((s) => s.session.status);
  const canRestore = useApp((s) => s.can('backups'));
  const choice = useChoice();
  const [screened, setScreened] = useState(status !== 'ready');
  if (status !== 'ready' && !screened) setScreened(true);
  // The last press's sentence when the sign-in did not finish. The next press clears it.
  const [signInError, setSignInError] = useState<string | null>(null);

  useEffect(() => startSession(), []);

  if (status === 'ready') return <AfterGate.Provider value={screened}>{children}</AfterGate.Provider>;
  return (
    <GateScreen
      status={status}
      choice={choice}
      canRestore={canRestore}
      signInError={signInError}
      onSignIn={() => {
        setSignInError(null);
        void signInWithGoogle().then(setSignInError);
      }}
      onSignOut={() => void signOut()}
      onChoose={(which) => void chooseCopy(which)}
      onRestore={(backup) => void repairWithBackup(backup)}
    />
  );
}
