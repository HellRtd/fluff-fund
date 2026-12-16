import { useRef, useState } from 'react';
import { BACKUP_MAX_BYTES, backupFileName, parseBackup, serializeBackup } from '../lib/backup';
import { useApp } from '../state/store';
import { today } from '../state/clock';

const BUTTON =
  'h-11 rounded-full border border-fg/12 px-5 text-[13px] whitespace-nowrap text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent';

/** Saves the data as a JSON file and reads one back (architecture P4). Nothing leaves the browser. */
export function BackupControls() {
  const data = useApp((s) => s.data);
  const restoreBackup = useApp((s) => s.restoreBackup);
  const announce = useApp((s) => s.announce);
  const input = useRef<HTMLInputElement>(null);
  const [rejected, setRejected] = useState(false);

  const download = () => {
    setRejected(false);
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

  const restore = async (file: File) => {
    const state = file.size > BACKUP_MAX_BYTES ? null : parseBackup(await file.text().catch(() => ''));
    if (!state) return setRejected(true);
    setRejected(false);
    restoreBackup(state);
  };

  return (
    <>
      <button type="button" onClick={download} className={BUTTON}>
        Download backup
      </button>
      <button
        type="button"
        onClick={() => {
          setRejected(false);
          input.current?.click();
        }}
        className={BUTTON}
      >
        Restore backup
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = ''; // Choosing the same file again fires change again.
          if (file) void restore(file);
        }}
      />
      {/* contain-inline-size: the text wraps to the buttons' width and never widens the row. */}
      {rejected && (
        <p role="alert" className="order-last m-0 basis-full text-[13px] text-ink contain-inline-size">
          That file is not a Fluff Fund backup. Nothing changed.
        </p>
      )}
    </>
  );
}
