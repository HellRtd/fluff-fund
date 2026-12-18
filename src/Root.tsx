import App from './App';
import { Gate } from './components/gate/Gate';
import { RootBoundary } from './components/ui/RootBoundary';

/**
 * The tree that main.tsx renders. The root boundary sits above the gate and App, so a throw in App's
 * own hooks still shows it (P8). The gate renders App only once the fund is ready.
 */
export function Root() {
  return (
    <RootBoundary>
      <Gate>
        <App />
      </Gate>
    </RootBoundary>
  );
}
