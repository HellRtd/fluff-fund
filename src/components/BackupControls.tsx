import { backupFileName, serializeBackup } from '../lib/backup';
import { announceBlocked, useCan } from '../hooks/useCan';
import { useApp } from '../state/store';
import { today } from '../state/clock';
import { BackupPicker } from './BackupPicker';
import { BLOCKED } from './ui/blocked';

const BUTTON = `h-11 rounded-full border border-fg/12 px-5 text-[13px] whitespace-nowrap text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent ${BLOCKED} aria-disabled:hover:text-muted`;

/** Saves the data as a JSON file and reads one back (architecture P4). Nothing leaves the browser. */
export function BackupControls() {
  const data = useApp((s) => s.data);
  const restoreBackup = useApp((s) => s.restoreBackup);
  const announce = useApp((s) => s.announce);
  const can = useCan('backups');

  const download = () => {
    const url = URL.createObjectURL(new Blob([serializeBackup(data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName(today());
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    // Asks the browser to keep this site's storage under pressure. The answer changes nothing here.
    try {
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      // Unsupported or blocked: the backup file is the safeguard.
    }
    announce('Backup downloaded.');
  };

  return (
    // contain-inline-size: the alert wraps to the buttons' width and never widens the row.
    <BackupPicker
      onRestore={restoreBackup}
      onBlocked={can ? undefined : () => announceBlocked('backups')}
      className={BUTTON}
      alertClassName="contain-inline-size"
    >
      {(hideAlert) => (
        <button
          type="button"
          onClick={() => {
            hideAlert();
            download();
          }}
          className={BUTTON}
        >
          Download backup
        </button>
      )}
    </BackupPicker>
  );
}
