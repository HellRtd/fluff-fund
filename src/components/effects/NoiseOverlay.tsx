/** Fixed film grain over the page. Static texture: no animation, no pointer events, hidden from assistive tech. */
export function NoiseOverlay() {
  return (
    <svg data-noise aria-hidden="true" focusable="false" className="pointer-events-none fixed inset-0 z-[100] size-full opacity-[0.03]">
      <filter id="ff-noise" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
      </filter>
      <rect width="100%" height="100%" filter="url(#ff-noise)" />
    </svg>
  );
}
