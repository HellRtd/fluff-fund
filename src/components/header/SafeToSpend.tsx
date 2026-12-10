import { formatMoney } from '../../lib/money';
import { useApp, useModel } from '../../state/store';
import { Odometer } from '../ui/Odometer';

export function SafeToSpend() {
  const { safeToSpendCents } = useModel();
  const paused = useApp((s) => s.ui.livePaused);
  const value = formatMoney(safeToSpendCents);
  return (
    <div className="flex flex-col items-end leading-[1.1]">
      <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
        <span
          aria-hidden="true"
          className={`size-1.5 rounded-full bg-growth ${paused ? '' : 'animate-[pulse_1.6s_ease-in-out_infinite] motion-reduce:animate-none'}`}
        />
        Safe to spend
      </span>
      <Odometer value={value} ariaLabel={value} className="mt-[5px] font-mono text-[15px] tnum sm:text-[17px]" />
    </div>
  );
}
