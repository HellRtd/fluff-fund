export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-5 focus:left-6 focus:z-[90] focus:rounded-full focus:bg-accent-fill focus:px-5 focus:py-3 focus:font-semibold focus:text-on-accent focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
    >
      Skip to content
    </a>
  );
}
