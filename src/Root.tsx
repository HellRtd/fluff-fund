import App from './App';
import { RootBoundary } from './components/ui/RootBoundary';

/** The tree that main.tsx renders. The root boundary sits above App, so a throw in App's own hooks still shows it (P8). */
export function Root() {
  return (
    <RootBoundary>
      <App />
    </RootBoundary>
  );
}
