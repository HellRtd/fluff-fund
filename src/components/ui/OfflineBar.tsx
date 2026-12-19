import { useEffect } from 'react';
import { OFFLINE, appStore, useApp } from '../../state/store';

/** Shows while offline. The store's one live region speaks it, so the bar itself carries no role. */
export function OfflineBar() {
  const online = useApp((s) => s.session.online);
  useEffect(() => {
    if (!online) appStore.getState().announce(OFFLINE);
  }, [online]);
  return online ? null : (
    <p className="sticky top-24 z-30 m-0 mt-3 rounded-full border border-fg/8 bg-glass px-5 py-2.5 text-center text-[13px] text-ink backdrop-blur-md">
      {OFFLINE}
    </p>
  );
}
