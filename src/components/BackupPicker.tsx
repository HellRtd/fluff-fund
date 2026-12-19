import { useRef, useState, type ReactNode } from 'react';
import { BACKUP_MAX_BYTES, parseBackup } from '../lib/backup';
import type { AppState } from '../lib/types';

export interface BackupPickerProps {
  /** Runs with the backup once the chosen file passes the size cap and parseBackup (P4). */
  onRestore(state: AppState): void;
  /** The Restore backup button's classes. */
  className: string;
  /** Runs in place of the file picker while restoring is blocked; the button then sets aria-disabled. */
  onBlocked?(): void;
  /** Classes added to the alert's own. */
  alertClassName?: string;
  /** Rendered before the button. It gets the function that hides the alert, so another control can clear it. */
  children?: (hideAlert: () => void) => ReactNode;
}

/**
 * Restore backup: the button, the hidden file input, the file read and the alert for a file that is
 * not a backup. The footer and the gate's invalid screen both use it.
 */
export function BackupPicker({ onRestore, className, onBlocked, alertClassName = '', children }: BackupPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [rejected, setRejected] = useState(false);

  const restore = async (file: File) => {
    const state = file.size > BACKUP_MAX_BYTES ? null : parseBackup(await file.text().catch(() => ''));
    if (!state) return setRejected(true);
    setRejected(false);
    onRestore(state);
  };

  return (
    <>
      {children?.(() => setRejected(false))}
      <button
        type="button"
        aria-disabled={onBlocked ? true : undefined}
        onClick={() => {
          setRejected(false);
          if (onBlocked) return onBlocked();
          input.current?.click();
        }}
        className={className}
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
      {rejected && (
        <p role="alert" className={`order-last m-0 basis-full text-[13px] text-ink ${alertClassName}`.trim()}>
          That file is not a Fluff Fund backup. Nothing changed.
        </p>
      )}
    </>
  );
}
