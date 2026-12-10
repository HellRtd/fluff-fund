import { useLayoutEffect } from 'react';
import { gsap, MOTION_OK, ScrollTrigger, SplitText } from './gsap';
import { openingRows } from './useOpeningTimeline';

const RISE_S = 0.8;
/** A row that takes focus before it has risen shows this fast, inside the 700 ms the focus check allows. */
const FOCUS_RISE_S = 0.4;
/** Layout changes (a goal added or deleted, a vault drawer opened) re-measure every trigger after this. */
const REFRESH_DEBOUNCE_MS = 200;

/** Titles rise line by line from masks; the section intro follows 0.1 s later. Plays once. */
function titles() {
  gsap.utils.toArray<HTMLElement>('[data-anim="title"]').forEach((title) => {
    const intro = title.parentElement?.parentElement?.querySelector<HTMLElement>('[data-anim="intro"]');
    const split = SplitText.create(title, { type: 'lines', mask: 'lines', aria: 'auto' });
    // At 0.95 leading a mask cuts descenders. Each mask clips 0.2 em lower (its negative margin keeps
    // the layout), and each line is 0.2 em taller, so yPercent 100 still starts it fully hidden.
    gsap.set(split.lines, { paddingBottom: '0.2em' });
    gsap.set(split.masks, { marginBottom: '-0.2em' });
    const tl = gsap.timeline({
      defaults: { ease: 'fluff', duration: RISE_S },
      // clamp(): a start past the end of the page moves to the end, so it can still be reached.
      scrollTrigger: { trigger: title, start: 'clamp(top 85%)', once: true },
      // Plain text again once risen, so later resizes rewrap natively.
      onComplete: () => split.revert(),
    });
    tl.from(split.lines, { yPercent: 100, stagger: 0.06 });
    // Opacity alone until it plays, so the intro stays in the accessibility tree.
    if (intro) tl.fromTo(intro, { y: 16, opacity: 0 }, { y: 0, autoAlpha: 1 }, 0.1);
  });
}

/**
 * Goal rows and vault boxes rise a row at a time. Rows the opening played are skipped. A row that
 * takes keyboard focus first rises at once: some browsers scroll a Tab target only to the nearest
 * edge, short of the trigger line. Returns the cleanup for its focus listeners.
 */
function rows(): () => void {
  const waiting = gsap.utils.toArray<HTMLElement>('[data-rise]').filter((el) => !openingRows.has(el));
  // Rows still below the trigger line wait offscreen-low and transparent, so none pops on entry.
  const below = waiting.filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.88);
  if (below.length) gsap.set(below, { y: 40, opacity: 0 });
  const risen = new WeakSet<Element>();
  const triggers = ScrollTrigger.batch(waiting, {
    start: 'clamp(top 88%)',
    once: true,
    onEnter: (els) => {
      const fresh = els.filter((el) => !risen.has(el));
      fresh.forEach((el) => risen.add(el));
      if (fresh.length) {
        gsap.fromTo(fresh, { y: 40, opacity: 0 }, { y: 0, autoAlpha: 1, stagger: 0.06, duration: RISE_S, ease: 'fluff' });
      }
    },
  });
  const listeners = waiting.map((el, i) => {
    const onFocus = () => {
      el.removeEventListener('focusin', onFocus);
      triggers[i]?.kill();
      risen.add(el);
      // overwrite: a batch rise already under way on this row hands over to the faster one.
      gsap.to(el, { y: 0, autoAlpha: 1, duration: FOCUS_RISE_S, ease: 'fluff', overwrite: true });
    };
    el.addEventListener('focusin', onFocus);
    return () => el.removeEventListener('focusin', onFocus);
  });
  return () => listeners.forEach((off) => off());
}

/**
 * The pour, scrubbed: income bar grows, the funnel fills downward, the split fills goal by goal.
 * The trigger is the Surplus split card's bar block: at 1440 px the card stretches to the Leak
 * analyzer's height (1,009 px), and its centre reaches 45% only once the bars are under the header.
 */
function pour() {
  const card = document.querySelector<HTMLElement>('[data-pour]');
  if (!card) return;
  const tl = gsap.timeline({
    defaults: { ease: 'fluff' },
    // clamp(): the pour always finishes within the page's scroll range.
    scrollTrigger: { trigger: card, start: 'clamp(top 80%)', end: 'clamp(center 45%)', scrub: 0.6 },
  });
  tl.fromTo(
    card.querySelectorAll('[data-anim="income-seg"]'),
    { scaleX: 0 },
    { scaleX: 1, transformOrigin: 'left center', stagger: 0.15 },
  )
    .fromTo(card.querySelector('[data-anim="funnel"]'), { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)' })
    .fromTo(
      card.querySelectorAll('[data-anim="split-seg"]'),
      { scaleX: 0 },
      { scaleX: 1, transformOrigin: 'left center', stagger: 0.1 },
    );
}

/** Wax seals present at load stamp the first time they appear. */
function seals() {
  gsap.utils.toArray<HTMLElement>('[data-anim="seal"]').forEach((seal) => {
    gsap.fromTo(
      seal,
      { scale: 1.5, rotate: -14, opacity: 0 },
      {
        scale: 1,
        rotate: 0,
        autoAlpha: 1,
        duration: RISE_S,
        ease: 'back.out(2)',
        scrollTrigger: { trigger: seal, start: 'clamp(top 85%)', once: true },
      },
    );
  });
}

/**
 * Lowest word opacity on the way up. Spec §7 says 15%, but 15% gives 1.4:1 against the canvas; 45% is
 * the least that keeps this 36 to 44 px line at WCAG AA large-text contrast (3:1) in both themes.
 */
const FOOTER_DIM = 0.45;

/** The footer line brightens word by word, scrubbed. */
function footer() {
  const line = document.querySelector<HTMLElement>('[data-anim="footer-line"]');
  if (!line) return;
  // The split copy is aria-hidden and its sr-only twin is read, so SplitText adds no ARIA.
  const split = SplitText.create(line, { type: 'words', aria: 'none', tag: 'span' });
  gsap.fromTo(
    split.words,
    { opacity: FOOTER_DIM },
    {
      opacity: 1,
      stagger: 0.1,
      ease: 'fluff',
      scrollTrigger: { trigger: line, start: 'top 85%', end: 'clamp(bottom 60%)', scrub: true },
    },
  );
}

/**
 * Scroll moments (spec §7), built once fonts are ready and `ready` is true (the intro has lifted).
 * Under reduced motion none are created, so everything shows in its final state.
 */
export function useScrollMoments(ready: boolean) {
  useLayoutEffect(() => {
    if (!ready) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, (ctx) => {
      let alive = true;
      let stopRows = () => {};
      let timer = 0;
      // Triggers measure positions once; when the page grows or shrinks they are measured again.
      const resized = new ResizeObserver(() => {
        clearTimeout(timer);
        timer = window.setTimeout(() => ScrollTrigger.refresh(), REFRESH_DEBOUNCE_MS);
      });
      void document.fonts.ready.then(() => {
        if (!alive) return;
        ctx.add(() => {
          titles();
          stopRows = rows();
          pour();
          seals();
          footer();
        });
        ScrollTrigger.refresh();
        const main = document.getElementById('main');
        if (main) resized.observe(main);
      });
      return () => {
        alive = false;
        resized.disconnect();
        clearTimeout(timer);
        stopRows();
      };
    });
    return () => mm.revert();
  }, [ready]);
}
