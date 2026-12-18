import { useEffect, type ReactNode } from 'react';
import { chooseCopy, repairWithBackup, signInWithGoogle, signOut, startSession, useChoice } from '../../state/session';
import { useApp } from '../../state/store';
import { GateScreen } from './GateScreen';

/**
 * Renders the app slot only while the fund is ready. Every other status shows its gate screen, so a
 * lost access or invalid data takes every figure off the page (architecture P8). The gate paints from
 * the entry chunk and starts the session, which loads Firebase behind it (P9).
 */
export function Gate({ children }: { children: ReactNode }) {
  const status = useApp((s) => s.session.status);
  const canRestore = useApp((s) => s.can('backups'));
  const choice = useChoice();

  useEffect(() => startSession(), []);

  if (status === 'ready') return <>{children}</>;
  return (
    <GateScreen
      status={status}
      choice={choice}
      canRestore={canRestore}
      onSignIn={() => void signInWithGoogle()}
      onSignOut={() => void signOut()}
      onChoose={(which) => void chooseCopy(which)}
      onRestore={(backup) => void repairWithBackup(backup)}
    />
  );
}
