import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router';

type LateScrollRestorationProps = {
  // The position React Router saved for the current history entry, or
  // null/false when there is none (a page opened by a link).
  getSavedPosition: () => number | false | null;
};

// What the user does to scroll, or to act on the page.
const USER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

// EN-300: React Router's ScrollRestoration restores the position once, as soon
// as the page renders. Our pages load their data after that, so the page is
// still short and the browser cuts the position to its height. This asks for
// the position again when the page changes size, until the user acts, something
// else scrolls the page, or the page is left. Render it after
// ScrollRestoration, which reads the saved positions on the first load.
export function LateScrollRestoration({ getSavedPosition }: LateScrollRestorationProps) {
  const location = useLocation();

  useLayoutEffect(() => {
    const position = getSavedPosition();
    if (!position || typeof ResizeObserver === 'undefined') {
      return;
    }
    // Where the page was left by ScrollRestoration, by this component or by
    // the browser while the page changed size.
    let expectedY = window.scrollY;
    const observer = new ResizeObserver(() => {
      if (window.scrollY < position) {
        window.scrollTo(0, position);
      }
      expectedY = window.scrollY;
    });
    // Assistive technology and the iOS status bar scroll without any of
    // USER_EVENTS. The browser also reports our own scrolls here.
    function handleScroll() {
      if (Math.abs(window.scrollY - expectedY) > 1) {
        stop();
      }
    }
    function stop() {
      observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      USER_EVENTS.forEach((name) => window.removeEventListener(name, stop, true));
    }
    observer.observe(document.body);
    window.addEventListener('scroll', handleScroll, { passive: true });
    // Capture, so a handler that stops propagation cannot hide the event.
    USER_EVENTS.forEach((name) =>
      window.addEventListener(name, stop, { capture: true, passive: true }),
    );
    return stop;
  }, [location, getSavedPosition]);

  return null;
}
