import { create } from 'zustand';

interface OpeningState {
  revealed: boolean;
  reveal(): void;
}

/** Flips once the opening has played; odometers and first-view fills wait for it. */
export const useOpening = create<OpeningState>()((set) => ({
  revealed: false,
  reveal: () => set({ revealed: true }),
}));
