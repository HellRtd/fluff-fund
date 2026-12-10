interface SectionHeaderProps {
  id: string;
  title: string;
  intro: string;
}

export function SectionHeader({ id, title, intro }: SectionHeaderProps) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-6 border-b border-fg/8 pt-20 pb-[26px] md:pt-28">
      {/* Negative speed: the title moves slower than the page, so it trails. */}
      <div data-scroll data-scroll-speed="-0.04">
        <h2
          id={`${id}-title`}
          tabIndex={-1}
          data-anim="title"
          className="m-0 font-serif text-[44px] leading-[0.95] font-normal tracking-[-0.02em] outline-none md:text-[72px]"
        >
          {title}
        </h2>
      </div>
      <p data-anim="intro" className="m-0 max-w-[360px] text-left text-sm leading-[1.6] text-muted">
        {intro}
      </p>
    </div>
  );
}
