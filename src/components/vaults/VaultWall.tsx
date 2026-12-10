import { useApp, useModel } from '../../state/store';
import { VaultBox } from './VaultBox';

export function VaultWall() {
  const vaults = useApp((s) => s.data.vaults);
  const goals = useApp((s) => s.data.goals);
  const { vaultTotals } = useModel();

  return (
    <div className="grid grid-cols-12 items-start gap-6">
      {vaults.map((v) => (
        <div key={v.id} data-rise className="col-span-12 md:col-span-6 lg:col-span-3">
          <VaultBox vault={v} totalCents={vaultTotals[v.id] ?? 0} goals={goals.filter((g) => g.vaultId === v.id)} />
        </div>
      ))}
    </div>
  );
}
