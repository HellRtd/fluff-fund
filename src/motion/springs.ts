export const springs = {
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  soft: { type: 'spring', stiffness: 170, damping: 26 },
  bouncy: { type: 'spring', stiffness: 600, damping: 15 },
} as const;

export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
