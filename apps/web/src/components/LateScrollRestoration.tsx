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
// the position again each time the page grows, until the user acts or leaves.
// Render it after ScrollRestoration.
export function LateScrollRestoration({ getSavedPosition }: LateScrollRestorationProps) {
  const location = useLocation();

  useLayoutEffect(() => {
    const position = getSavedPosition();
    if (!position || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (window.scrollY < position) {
        window.scrollTo(0, position);
      }
    });
    function stop() {
      observer.disconnect();
      USER_EVENTS.forEach((name) => window.removeEventListener(name, stop, true));
    }
    observer.observe(document.body);
    // Capture, so a handler that stops propagation cannot hide the event.
    USER_EVENTS.forEach((name) =>
      window.addEventListener(name, stop, { capture: true, passive: true }),
    );
    return stop;
  }, [location, getSavedPosition]);

  return null;
}
